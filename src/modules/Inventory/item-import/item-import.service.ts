import { HttpException, Injectable, Logger } from '@nestjs/common';
import { matchHeaders, type HeaderMatch, type ImportColumnSpec } from 'src/common/master-import/import-columns';
import { readFormDefaults } from 'src/common/master-import/import-defaults';
import { readImportFile } from 'src/common/master-import/import-file.reader';
import { throwUnprocessable } from 'src/common/utils/module-shared.utils';
import { countRows, wordedProblem } from 'src/common/master-import/import-problems';
import {
  assertBatch,
  assertHasRows,
  assertSameFile,
  hasNameColumn,
  matchOrRefuse,
  parseProblemsOrRefuse,
  rowList,
  validateImportDto,
} from 'src/common/master-import/import-request';
import { assertImportAllowed } from 'src/common/master-import/import-scope';
import type { ImportProblem, ImportSheet, ImportUpload, RawCell } from 'src/common/master-import/import-types';
import { loadFormFields } from 'src/common/master-import/import-visibility';
import {
  PROBLEM_FILE_LEAD,
  problemFileRows,
  writeImportWorkbook,
  type WorkbookBand,
  type WorkbookColumn,
} from 'src/common/master-import/import-workbook.writer';
import type { MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import type { AppSettingEffectiveItem } from 'src/modules/settings/appSettings/types/app-settings-api.types';
import { SaveItemCompositeDto } from '../items-master/dto/save-item-composite.dto';
import { ItemHsnCheckService, type HsnCheckRule } from '../items-master/item-hsn-check.service';
import { ItemsMasterService } from '../items-master/items-master.service';
import {
  BIG_UNIT_KEY,
  DEFAULT_UNIT_KEY,
  FOOD_TYPE_WORDS,
  gridColumns,
  ITC_WORDS,
  itemColumnBlocks,
  itemColumns,
  mrpOffKeys,
  offLevelKeys,
  oldTemplateMarker,
  PRICE_KEYS,
  REORDER_KEYS,
  REORDER_TYPE_WORDS,
  SWITCH_KEYS,
  UNIT_KEYS,
  type ItemColumnBlock,
} from './item-import.columns';
import {
  defaultsList,
  ITEM_TEMPLATE_SETTING_KEY,
  resolveItemDefaults,
  templateHeaderOf,
  type ItemImportDefaults,
} from './item-import.defaults';
import {
  loadItemHolders,
  loadItemImportMasters,
  loadPriceLevels,
  type ItemImportMasters,
} from './item-import.lookups';
import { belowCostActionOf, type BelowCostAction } from './item-import.prices';
import { refusalProblems } from './item-import.refusals';
import {
  applyDtoRefusal,
  checkItemRow,
  holderInputsOf,
  hsnCandidatesOf,
  newRowMemory,
  type ItemRowOutcome,
} from './item-import.rows';
import type {
  ItemImportCheckDto,
  ItemImportProblemFileDto,
  ItemImportRunDto,
  ItemImportTemplateDto,
} from './dto/item-import.dto';
import type {
  ItemImportCheckPayload,
  ItemImportPriceLevel,
  ItemImportResult,
  ItemImportRunPayload,
} from './types/item-import-api.types';
import { ITEM_IMPORT_RIGHT_PREFIX, ItemImportErrorCode as Code } from './types/item-import-error-codes';

/** Item Import, plan rev 2 decisions 1 / 2. */
export const ITEM_IMPORT_MENU_ID = 316;
/** The Item card (its Desktop Visibility Settings drive the template). */
export const ITEM_CARD_MENU_ID = 29;
export const ITEM_IMPORT_SHEET = 'Items';
/** Decision 20: 5,000 item rows a file. */
export const ITEM_IMPORT_MAX_ROWS = 5000;
/** One import call: the screen sends 50; more than 200 is refused. */
export const ITEM_IMPORT_MAX_BATCH = 200;
export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ImportFileBytes {
  bytes: Buffer;
  fileName: string;
}

interface ImportContext {
  companyId: string;
  branchId: string;
  specs: ImportColumnSpec[];
  masters: ItemImportMasters;
  defaults: ItemImportDefaults;
  /** Levels 1–4, each with its switch. */
  levels: (ItemImportPriceLevel & { on: boolean })[];
  skipMrp: boolean;
  belowCost: BelowCostAction;
  hsnRule: HsnCheckRule;
}

const SLOTS = ['a', 'b', 'c', 'd'] as const;

const LIST = {
  UNITS: 'Units',
  GROUPS: 'Item groups',
  BRANDS: 'Brands',
  CATEGORIES: 'Categories',
  SECTIONS: 'Sections',
  TAXES: 'Taxes',
  PRESETS: 'Tracked as',
  SUPPLIERS: 'Suppliers',
  GODOWNS: 'Godowns',
  YESNO: 'Yes / No',
  REORDER_TYPES: 'Reorder types',
  FOOD: 'Food types',
  ITC: 'ITC',
};

/** How to fill (R3-15): the 8 short steps above the column table. */
const HOW_TO_STEPS: readonly string[] = [
  '1  One row per item. Fill the columns you need; everything under MORE (optional), behind the [+] above the columns, may stay empty.',
  '2  Units BIGGEST first: Unit 1 = the unit you buy in. The LAST unit you fill is the base: stock is counted in it.',
  '3  Unit 2 in one Unit 1 = how many Unit 2 make one Unit 1 (10 DZ in a BOX). Unit 3 in one Unit 2 the same (12 PCS in a DZ).',
  '4  Weight: type it once, on Unit 1. The other units get their share (BOX 50 kg -> DZ 5 kg -> PCS 0.416667 kg).',
  '5  Cost: type it on one unit; a unit you name with a blank cost gets its share (BOX 60 -> DZ 6.00 -> PCS 0.50). Selling prices and MRP: type them on each unit you sell in; a blank one stays blank.',
  '6  Prices with tax? Yes or blank = your Cost and prices include GST; No = without GST. MRP is always with GST.',
  '7  Barcode: the code of that unit\'s pack; two or more: commas between them.',
  '8  Do not change rows 1 and 2. Lists come from the Lists sheet: create a missing unit, group or brand first.',
];

/** Fix batch C (owner 17-12): the unit of the reorder figures (How to fill). */
const REORDER_UNIT_WORDS = 'A number in Unit 1 (the biggest unit), e.g. boxes.';

/** "What to type" of the How to fill sheet, by key. */
const WHAT_TO_TYPE: Record<string, string> = {
  item_name_en: 'As it should read on bills. A name already an item: skipped.',
  item_default_tax_id: 'A tax from the list, or its rate when only one tax has it (e.g. 18).',
  item_hsn_code: 'The HSN / SAC code in digits, up to 8, e.g. 19053100.',
  item_group_id: 'An item group from the list.',
  item_brand_id: 'A brand from the list.',
  [SWITCH_KEYS.prices]: 'Yes or No: are the Cost and prices of this row typed with GST?',
  [UNIT_KEYS.unit(1)]: 'The biggest unit (BOX), or the only one (PCS).',
  [UNIT_KEYS.weight(1)]: 'Weight of one Unit 1 in kg, e.g. 50. The other units get their share.',
  [UNIT_KEYS.unit(2)]: 'A smaller unit inside Unit 1 (DZ).',
  [UNIT_KEYS.count(2)]: 'How many Unit 2 make one Unit 1: a count above 1 (10).',
  [UNIT_KEYS.unit(3)]: 'A smaller unit inside Unit 2 (PCS).',
  [UNIT_KEYS.count(3)]: 'How many Unit 3 make one Unit 2: a count above 1 (12).',
  // Fix batch 4 (17-12): the unit's NAME, never the words "Unit 2".
  [DEFAULT_UNIT_KEY]: 'The unit bills start in. Type the name of one of this row\'s units, e.g. DZ, or leave it blank.',
  [BIG_UNIT_KEY]: 'The item\'s big unit. Type the name of one of this row\'s units, e.g. BOX, or leave it blank.',
  [UNIT_KEYS.weight(2)]: 'Weight of one Unit 2 in kg, when it is not its share of Unit 1 (packing).',
  [UNIT_KEYS.weight(3)]: 'Weight of one Unit 3 in kg, when it is not its share.',
  [SWITCH_KEYS.cost]: 'Yes or No: is the Cost typed with GST (e.g. No for costs from bills without GST)?',
  [REORDER_KEYS.godown]: 'A godown of this branch from the list.',
  // Fix batch C (owner 17-12): reorder figures are in Unit 1.
  [REORDER_KEYS.min]: `${REORDER_UNIT_WORDS} The least stock to keep: 5 = 5 boxes.`,
  [REORDER_KEYS.max]: `${REORDER_UNIT_WORDS} The most stock to keep.`,
  [REORDER_KEYS.level]: `${REORDER_UNIT_WORDS} Order again when stock falls to this.`,
  [REORDER_KEYS.qty]: `${REORDER_UNIT_WORDS} How much to order each time.`,
  [REORDER_KEYS.type]: 'Purchase or Production.',
  item_track_preset_id: 'How stock is kept: a Tracked as from the list (e.g. Plain stock, Batch + expiry).',
  item_itc_class: 'Eligible, Ineligible or Blocked 17(5).',
  item_food_type: 'Veg, Non-veg or Not food.',
  item_min_shelf_life_pct: 'A number from 0 to 100.',
  item_shortage_pct: 'A number from 0 to 100.',
};
/** "What to type" of a unit's barcode, cost, level price, MRP and Min price columns (R3-5 / R3-6). */
function unitWhatToType(key: string): string | null {
  const m = /^u([123])_(barcode|cost|price_[a-d]|mrp|min)$/.exec(key);
  if (!m) return null;
  const unit = `one Unit ${m[1]}`;
  switch (m[2]) {
    case 'barcode':
      return `The barcode on ${unit}; two or more: commas between them.`;
    case 'cost':
      return `The cost of ${unit}, with or without GST as "Cost with tax?" says.`;
    case 'mrp':
      return `The MRP of ${unit}, with GST.`;
    case 'min':
      return `The lowest price ${unit} may be sold at, with GST.`;
    default:
      return `This price of ${unit}, with or without GST as "Prices with tax?" says.`;
  }
}
const WHAT_BY_KIND: Record<string, string> = {
  TEXT: 'Text.',
  DIGITS: 'Digits only.',
  LOOKUP: 'A value from the list.',
  YESNO: 'Yes or No.',
  INT: 'A whole number of 0 or more.',
  DECIMAL: 'A number of 0 or more.',
};

/** The band row (R3-9) and the header tint of each block (mockup v3 colours). */
const BLOCK_LOOK: Record<ItemColumnBlock, { title: string; band: string; tint: string; ink: string }> = {
  ITEM: { title: 'ITEM', band: 'FFD9DEE6', tint: 'FFEEF1F5', ink: 'FF334155' },
  U1: { title: 'UNIT 1 · the BIGGEST unit (a one-unit item: its only unit)', band: 'FFBFE3CB', tint: 'FFE7F5EC', ink: 'FF166534' },
  U2: { title: 'UNIT 2 · inside Unit 1 (optional)', band: 'FFC9D6F5', tint: 'FFE8EEFC', ink: 'FF1E40AF' },
  U3: { title: 'UNIT 3 · inside Unit 2 (optional)', band: 'FFF3D7A6', tint: 'FFFDF3E3', ink: 'FF92400E' },
  MORE: { title: 'MORE (optional)', band: 'FFE2E4E8', tint: 'FFF3F4F6', ink: 'FF4B5563' },
};
const REQUIRED_TINT = 'FFFCE7E7';

/** Column widths of the blocks in view (headers wrap on 2–3 lines, R3-9). */
function widthOf(key: string, header: string, block: ItemColumnBlock): number {
  if (key === 'item_name_en') return 30;
  if (key === 'item_group_id') return 18;
  if (key === 'item_brand_id') return 14;
  if (/_barcode$/.test(key)) return 18;
  if (block === 'MORE') return Math.min(24, Math.max(12, header.length + 2));
  return 11;
}

/**
 * R3-10 — a file made from the 14-12 template (base unit first, counts in base units, "w/o tax"
 * twins), or a problem file saved from an old check, is refused before any row is read: 422
 * ITEM_IMPORT_OLD_TEMPLATE {column, sheet}. Its numbers would be read the other way round.
 */
export function assertNotOldTemplate(sheet: ImportSheet): void {
  const marker = oldTemplateMarker(sheet.headers);
  if (marker === null) {
    return;
  }
  throwUnprocessable('Import file refused', [
    {
      field: 'file',
      code: Code.OLD_TEMPLATE,
      message: `The file was made from the 14-12 template (it has "${marker}"); units now go biggest first`,
      // Fix batch 5 (17-12): no `sheets` — another sheet cannot mend an old file, and a sheets list
      // makes the screen offer its Sheet box (master_import_dialog.cpp offerSheets).
      params: { column: marker, sheet: sheet.sheet },
    },
  ]);
}

/** Item Import's own reading of a setting: the effective value, else the definition's default. */
function settingOf(items: readonly AppSettingEffectiveItem[], key: string): string | null {
  const item = items.find((entry) => entry.asdKey === key);
  return item?.value ?? item?.asdDefaultValue ?? null;
}

@Injectable()
export class ItemImportService {
  private readonly logger = new Logger(ItemImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly appSettingValues: AppSettingValueService,
    private readonly itemsMasterService: ItemsMasterService,
    private readonly itemHsnCheck: ItemHsnCheckService,
  ) {}

  // ── the four routes ──────────────────────────────────────────────────────────────────────

  /** POST /item-import/template — the .xlsx for this client (rev 1 §5.4). Menu 316 View. */
  async template(dto: ItemImportTemplateDto): Promise<ImportFileBytes> {
    await this.assertAllowed('view', 'open Item Import', dto);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const bytes = await this.writeWorkbook(ctx, null);
    return { bytes, fileName: 'item-import-template.xlsx' };
  }

  /** POST /item-import/check — every row checked, nothing saved (rev 1 §4.2). Menu 316 View. */
  async check(dto: ItemImportCheckDto, upload: ImportUpload | undefined): Promise<ItemImportCheckPayload> {
    await this.assertAllowed('view', 'open Item Import', dto);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await this.readFile(upload, dto.sheet, ctx.specs);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    assertHasRows(read.sheet, ITEM_IMPORT_RIGHT_PREFIX);
    const outcomes = await this.checkRows(ctx, read.sheet, match, null);
    await this.safetyNet(outcomes, ctx.specs);

    const inFile = new Set([...match.byIndex.values()].map((spec) => spec.key));
    return {
      fileName: read.fileName,
      fileHash: read.fileHash,
      sheet: read.sheet.sheet,
      sheets: read.sheet.sheets,
      columns: gridColumns(ctx.specs, inFile, ctx.levels.filter((level) => level.on).map((level) => level.slot)),
      notes: this.notesOf(match, ctx),
      defaults: defaultsList(ctx.defaults, ctx.specs),
      priceLevels: ctx.levels.filter((level) => level.on).map(({ on: _on, ...level }) => level),
      counts: countRows(outcomes, 'item_name_en'),
      rows: outcomes.map((outcome) => this.rowOf(outcome)),
    };
  }

  /** POST /item-import/import — one batch, each row its own composite save (rev 1 §4.3). Create. */
  async run(dto: ItemImportRunDto, upload: ImportUpload | undefined): Promise<ItemImportRunPayload> {
    await this.assertAllowed('create', 'import items', dto);
    const wanted = rowList(dto.rows);
    assertBatch(wanted, ITEM_IMPORT_RIGHT_PREFIX, ITEM_IMPORT_MAX_BATCH);
    const yes = new Set(rowList(dto.yesRows));
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await this.readFile(upload, dto.sheet, ctx.specs);
    assertSameFile(read.fileHash, dto.fileHash, read.sheet, wanted, ITEM_IMPORT_RIGHT_PREFIX);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    // Every row is checked again: the masters, names and barcodes may have changed since.
    const outcomes = await this.checkRows(ctx, read.sheet, match, Math.max(...wanted));
    const wantedSet = new Set(wanted);

    const results: ItemImportResult[] = [];
    for (const outcome of outcomes) {
      if (wantedSet.has(outcome.rowNo)) {
        results.push(await this.importRow(outcome, yes, ctx, read.fileName));
      }
    }
    const added = results.filter((result) => result.status === 'ADDED').length;
    return {
      fileName: read.fileName,
      counts: { sent: wanted.length, added, notAdded: results.length - added },
      results,
    };
  }

  /** POST /item-import/problem-file — the rows not imported, with their problem. Menu 316 View. */
  async problemFile(dto: ItemImportProblemFileDto, upload: ImportUpload | undefined): Promise<ImportFileBytes> {
    await this.assertAllowed('view', 'open Item Import', dto);
    const problems = parseProblemsOrRefuse(dto.problems, ITEM_IMPORT_RIGHT_PREFIX, ITEM_IMPORT_MAX_ROWS);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await this.readFile(upload, dto.sheet, ctx.specs);
    assertSameFile(read.fileHash, dto.fileHash, read.sheet, problems.map((p) => p.rowNo), ITEM_IMPORT_RIGHT_PREFIX);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    const columns = ctx.specs.filter((spec) => !spec.hidden);
    const rows: RawCell[][] = problemFileRows(problems, read.sheet, match.byIndex, columns);
    const bytes = await this.writeWorkbook(ctx, { lead: PROBLEM_FILE_LEAD, rows });
    const stem = read.fileName.replace(/\.[^.]*$/, '') || 'items';
    return { bytes, fileName: `${stem}-problems.xlsx` };
  }

  // ── rights and scope ─────────────────────────────────────────────────────────────────────

  /**
   * Menu 316's right (no SUPER ADMIN bypass; menu 29's are not read), then the company (the
   * login's working company) and the branch (a live branch of it). Before anything is read.
   */
  private async assertAllowed(right: MenuRight, action: string, scope: { companyId: string; branchId: string }) {
    await assertImportAllowed(this.prisma, {
      userId: this.requestContext.getUserId(),
      workCompanyId: this.requestContext.getCompanyId(),
      menuId: ITEM_IMPORT_MENU_ID,
      codePrefix: ITEM_IMPORT_RIGHT_PREFIX,
      right,
      action,
      companyId: scope.companyId,
      branchId: scope.branchId,
    });
  }

  // ── shared steps ─────────────────────────────────────────────────────────────────────────

  /** The columns (levels, MRP, visibility), the masters, the settings and the template of this client. */
  private async loadContext(companyId: string, branchId: string): Promise<ImportContext> {
    const [formFields, masters, settings, levelRows, hsnRule] = await Promise.all([
      loadFormFields(this.prisma, ITEM_CARD_MENU_ID),
      loadItemImportMasters(this.prisma, { companyId, branchId }),
      this.appSettingValues.resolveEffective({ companyId, branchId, deviceId: null, userId: null }),
      loadPriceLevels(this.prisma),
      this.itemHsnCheck.ruleFor({ companyId, branchId }),
    ]);
    const count = Math.min(4, Math.max(1, Number.parseInt(settingOf(settings, 'inventory.price_level_count') ?? '4', 10) || 4));
    const levels = SLOTS.map((slot, index) => {
      const row = levelRows.find((level) => level.id === index + 1);
      return {
        slot,
        id: index + 1,
        name: row?.name?.trim() || `Price ${slot.toUpperCase()}`,
        short: row?.short ?? null,
        on: row?.active === true && index + 1 <= count,
      };
    });
    const skipMrp = (settingOf(settings, 'inventory.skip_mrp') ?? '').trim().toLowerCase() === 'true';
    const belowCost = belowCostActionOf(settingOf(settings, 'inventory.below_cost_price'));
    const template = readFormDefaults(settings, ITEM_TEMPLATE_SETTING_KEY);
    const defaults = resolveItemDefaults({ json: template.json, source: template.source, masters });
    const specs = itemColumns({ formFields, levels, skipMrp });
    return { companyId, branchId, specs, masters, defaults, levels, skipMrp, belowCost, hsnRule };
  }

  /**
   * The file read with two header rows (R3-9: the names in row 2 under the band, else in row 1),
   * then refused when it was made from the 14-12 template (R3-10), before any column or row is read.
   */
  private async readFile(upload: ImportUpload | undefined, sheet: string | undefined, specs: readonly ImportColumnSpec[]) {
    const read = await readImportFile(upload, {
      codePrefix: ITEM_IMPORT_RIGHT_PREFIX,
      sheet,
      defaultSheet: ITEM_IMPORT_SHEET,
      maxRows: ITEM_IMPORT_MAX_ROWS,
      isDataSheet: hasNameColumn(specs, 'item_name_en'),
      headerRows: 2,
    });
    assertNotOldTemplate(read.sheet);
    return read;
  }

  /** The header row matched; a header twice, or no Item name column, refuses the file. */
  private matchOrRefuse(sheet: ImportSheet, specs: readonly ImportColumnSpec[]): HeaderMatch {
    return matchOrRefuse(sheet, specs, { codePrefix: ITEM_IMPORT_RIGHT_PREFIX, key: 'item_name_en', header: 'Item name' });
  }

  /**
   * The file-level notes: a column of a switched-off level (LEVEL_OFF), an MRP column under
   * inventory.skip_mrp (MRP_OFF), a column hidden on the card (COLUMN_HIDDEN), a column that is no
   * item field (COLUMN_UNKNOWN), a template value gone.
   */
  private notesOf(match: HeaderMatch, ctx: ImportContext): ImportProblem[] {
    const off = offLevelKeys(ctx.levels);
    const mrpOff = mrpOffKeys(ctx.skipMrp);
    const header = templateHeaderOf(ctx.specs);
    const notes: ImportProblem[] = [];
    for (const column of match.hidden) {
      const key = [...matchHeaders([column], ctx.specs).found][0];
      notes.push(
        wordedProblem({
          severity: 'NOTE',
          code: off.has(key) ? Code.LEVEL_OFF : mrpOff.has(key) ? Code.MRP_OFF : Code.COLUMN_HIDDEN,
          column,
        }),
      );
    }
    for (const column of match.unknown) {
      notes.push(wordedProblem({ severity: 'NOTE', code: Code.COLUMN_UNKNOWN, column }));
    }
    for (const key of ctx.defaults.gone) {
      notes.push(wordedProblem({ severity: 'NOTE', code: Code.DEFAULT_GONE, field: key, column: header(key) }));
    }
    return notes;
  }

  /** The row check over the sheet in file order (up to `lastRow` when set); lookups read once. */
  private async checkRows(
    ctx: ImportContext,
    sheet: ImportSheet,
    match: HeaderMatch,
    lastRow: number | null,
  ): Promise<ItemRowOutcome[]> {
    const rows = lastRow === null ? sheet.rows : sheet.rows.filter((row) => row.rowNo <= lastRow);
    const cellIndex = new Map<string, number>();
    for (const [index, spec] of match.byIndex) {
      cellIndex.set(spec.key, index);
    }
    const inputs = holderInputsOf(rows, cellIndex);
    const [holders, inList] = await Promise.all([
      loadItemHolders(this.prisma, { companyId: ctx.companyId, ...inputs }),
      ctx.hsnRule.mode === 'OFF'
        ? Promise.resolve(new Set<string>())
        : this.itemHsnCheck.codesInList(hsnCandidatesOf(rows, cellIndex, ctx.masters, ctx.defaults)),
    ]);
    const memory = newRowMemory();
    const context = {
      companyId: ctx.companyId,
      branchId: ctx.branchId,
      specs: ctx.specs,
      cellIndex,
      masters: ctx.masters,
      defaults: ctx.defaults,
      holders,
      levels: ctx.levels.filter((level) => level.on),
      skipMrp: ctx.skipMrp,
      belowCost: ctx.belowCost,
      hsn: { mode: ctx.hsnRule.mode, minDigits: ctx.hsnRule.minDigits, inList },
    };
    return rows.map((row) => checkItemRow(row, context, memory));
  }

  /** Rev 1 §5.3 last step: each READY / WARNING row's object through the house pipe. */
  private async safetyNet(outcomes: ItemRowOutcome[], specs: readonly ImportColumnSpec[]): Promise<void> {
    for (const outcome of outcomes) {
      if (!outcome.dto) {
        continue;
      }
      const checked = await validateImportDto(outcome.dto, SaveItemCompositeDto);
      if ('details' in checked) {
        applyDtoRefusal(outcome, checked.details, specs);
      }
    }
  }

  private async importRow(
    outcome: ItemRowOutcome,
    yes: ReadonlySet<number>,
    ctx: ImportContext,
    fileName: string,
  ): Promise<ItemImportResult> {
    const notAdded = (problems: ImportProblem[]): ItemImportResult => ({
      rowNo: outcome.rowNo,
      status: 'NOT_ADDED',
      problems,
    });
    if (!outcome.dto || outcome.status === 'DUPLICATE' || outcome.status === 'ERROR') {
      return notAdded(outcome.problems.filter((problem) => problem.severity !== 'NOTE'));
    }
    if (outcome.status === 'WARNING' && !yes.has(outcome.rowNo)) {
      return notAdded([wordedProblem({ severity: 'ERROR', code: Code.NOT_CONFIRMED })]);
    }
    // The user said Yes to the row's warnings: an HSN warning is confirmed as the card's Yes is.
    const body = outcome.hsnWarning ? { ...outcome.dto, item_hsn_confirmed: true } : outcome.dto;
    const checked = await validateImportDto(body, SaveItemCompositeDto);
    if ('details' in checked) {
      applyDtoRefusal(outcome, checked.details, ctx.specs);
      return notAdded(outcome.problems.filter((problem) => problem.code === Code.VALUE_INVALID));
    }
    try {
      const saved = await this.itemsMasterService.saveComposite(checked.dto, {
        auditNote: `Imported from ${fileName}, row ${outcome.rowNo}`,
      });
      return {
        rowNo: outcome.rowNo,
        status: 'ADDED',
        itemId: saved.item.item_id,
        itemName: saved.item.item_name_en,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        // Review fix 5: the refusal read in its own try (refusalProblems never throws).
        const problems = await refusalProblems(
          error,
          { dto: checked.dto, values: outcome.values },
          {
            specs: ctx.specs,
            taxes: ctx.masters.taxes,
            loadHolders: (input) => loadItemHolders(this.prisma, { companyId: ctx.companyId, ...input }),
          },
          (failure) => {
            const why = failure instanceof Error ? failure.message : String(failure);
            this.logger.error(`Item import row ${outcome.rowNo}: its refusal could not be read: ${why}`);
          },
        );
        return notAdded(problems);
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Item import row ${outcome.rowNo} failed: ${message}`);
      return notAdded([wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message })]);
    }
  }

  private rowOf(outcome: ItemRowOutcome) {
    const { dto: _dto, looksSame: _looksSame, hsnWarning: _hsnWarning, ...row } = outcome;
    return row;
  }

  /**
   * The template (rows null) or the problem file: the Items sheet (rev 3: a band row 1 naming each
   * block, the names in row 2, MORE (optional) grouped and collapsed, rows 1–2 and Item name
   * frozen), How to fill (8 steps, then one line per column), Lists. The problem file has the
   * same bands, shifted right by its Problem and Row columns.
   */
  private async writeWorkbook(
    ctx: ImportContext,
    problemRows: { lead: string[]; rows: RawCell[][] } | null,
  ): Promise<Buffer> {
    const visible = ctx.specs.filter((spec) => !spec.hidden);
    const blocks = itemColumnBlocks(ctx.levels);
    const blockOf = (spec: ImportColumnSpec): ItemColumnBlock => blocks.get(spec.key) ?? 'MORE';
    const listOf = (spec: ImportColumnSpec): string | null => {
      switch (spec.key) {
        case UNIT_KEYS.unit(1):
        case UNIT_KEYS.unit(2):
        case UNIT_KEYS.unit(3):
        case DEFAULT_UNIT_KEY:
        case BIG_UNIT_KEY:
          return LIST.UNITS;
        case 'item_group_id':
          return LIST.GROUPS;
        case 'item_brand_id':
          return LIST.BRANDS;
        case 'item_category_id':
          return LIST.CATEGORIES;
        case 'item_section_id':
          return LIST.SECTIONS;
        case 'item_default_tax_id':
          return LIST.TAXES;
        case 'item_track_preset_id':
          return LIST.PRESETS;
        case 'item_supplier_id':
          return LIST.SUPPLIERS;
        case REORDER_KEYS.godown:
          return LIST.GODOWNS;
        case REORDER_KEYS.type:
          return LIST.REORDER_TYPES;
        case 'item_food_type':
          return LIST.FOOD;
        case 'item_itc_class':
          return LIST.ITC;
        default:
          return spec.kind === 'YESNO' ? LIST.YESNO : null;
      }
    };
    const textKeys = new Set(['item_hsn_code', 'item_code', 'item_sku', ...([1, 2, 3] as const).map((n) => UNIT_KEYS.barcode(n))]);
    const columns: WorkbookColumn[] = visible.map((spec) => ({
      header: spec.header,
      shaded: spec.required,
      fill: spec.required ? REQUIRED_TINT : BLOCK_LOOK[blockOf(spec)].tint,
      width: widthOf(spec.key, spec.header, blockOf(spec)),
      // Codes, barcodes and HSN keep their leading zeros.
      textFormat: textKeys.has(spec.key),
      listName: listOf(spec),
    }));
    // R3-9: one band per run of columns of a block (the blocks are contiguous, in file order).
    const bands: WorkbookBand[] = [];
    let current: ItemColumnBlock | null = null;
    visible.forEach((spec, index) => {
      const block = blockOf(spec);
      if (block === current) {
        bands[bands.length - 1].to = index;
        return;
      }
      current = block;
      const look = BLOCK_LOOK[block];
      bands.push({ title: look.title, from: index, to: index, fill: look.band, color: look.ink });
    });
    const more = bands.find((band) => band.title === BLOCK_LOOK.MORE.title) ?? null;

    const defaults = new Map(defaultsList(ctx.defaults, ctx.specs).map((entry) => [entry.key, entry] as const));
    const howToRow = (spec: ImportColumnSpec): string[] => {
      const entry = defaults.get(spec.key);
      const plain = spec.header.replace(/\s*\*$/, '');
      const mustFill = spec.mustType
        ? 'Yes'
        : spec.required
          ? entry?.display
            ? 'Yes*'
            : 'Yes'
          : spec.key === UNIT_KEYS.count(2) || spec.key === UNIT_KEYS.count(3)
            ? 'If its unit'
            : 'No';
      const what = WHAT_TO_TYPE[spec.key] ?? unitWhatToType(spec.key) ?? WHAT_BY_KIND[spec.kind] ?? '';
      const limit = spec.maxLength && spec.kind === 'TEXT' ? ` Up to ${spec.maxLength} letters.` : '';
      return [plain, mustFill, `${what}${limit}`, this.blankTakes(spec, entry?.display ?? '', ctx)];
    };
    const inView = visible.filter((spec) => blockOf(spec) !== 'MORE');
    const inMore = visible.filter((spec) => blockOf(spec) === 'MORE');
    const godownNames = ctx.masters.godowns.map((g) => g.name);
    return writeImportWorkbook({
      sheetName: ITEM_IMPORT_SHEET,
      columns,
      bands,
      ...(more ? { collapsed: { from: more.from, to: more.to, note: `[+] above: MORE (optional), ${more.to - more.from + 1} columns` } } : {}),
      freezeColumns: 1,
      howTo: {
        sheetName: 'How to fill',
        intro: [...HOW_TO_STEPS],
        headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
        rows: [
          ...inView.map(howToRow),
          ...(inMore.length > 0
            ? [
                [
                  'MORE (optional)',
                  '',
                  'Behind the [+] above the Items columns. Blank = the default template, else the card\'s start. One line each:',
                  '',
                ],
                ...inMore.map(howToRow),
              ]
            : []),
          ['', '', 'Yes* = needed, but a blank cell is filled for you (the default template, then the group).', ''],
        ],
      },
      lists: {
        sheetName: 'Lists',
        lists: [
          { name: LIST.UNITS, values: ctx.masters.units.map((u) => u.name) },
          { name: LIST.GROUPS, values: ctx.masters.groups.map((g) => g.name) },
          { name: LIST.BRANDS, values: ctx.masters.brands.map((b) => b.name) },
          { name: LIST.CATEGORIES, values: ctx.masters.categories.map((c) => c.name) },
          { name: LIST.SECTIONS, values: ctx.masters.sections.map((s) => s.name) },
          { name: LIST.TAXES, values: ctx.masters.taxes.map((t) => t.name) },
          { name: LIST.PRESETS, values: ctx.masters.presets.map((p) => p.name) },
          { name: LIST.SUPPLIERS, values: ctx.masters.suppliers.map((s) => s.name) },
          { name: LIST.GODOWNS, values: godownNames },
          { name: LIST.YESNO, values: ['Yes', 'No'] },
          { name: LIST.REORDER_TYPES, values: [...REORDER_TYPE_WORDS] },
          { name: LIST.FOOD, values: FOOD_TYPE_WORDS.map((w) => w.word) },
          { name: LIST.ITC, values: ITC_WORDS.map((w) => w.word) },
        ],
      },
      dataRows: ITEM_IMPORT_MAX_ROWS,
      ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
    });
  }

  /** How to fill's "A blank cell takes" of one column: this branch's real defaults (R3-15). */
  private blankTakes(spec: ImportColumnSpec, display: string, ctx: ImportContext): string {
    const key = spec.key;
    const n = /^u([123])_/.exec(key)?.[1];
    if (key === 'item_name_en') return 'Not allowed: the row is an error.';
    if (key === 'item_default_tax_id' || key === 'item_hsn_code') {
      return display || "The item group's, else the category's; else an error.";
    }
    if (key === 'item_group_id' || key === 'item_brand_id') {
      return display ? `${display} (template)` : 'An error: the default template has none.';
    }
    if (key === SWITCH_KEYS.prices) return 'Yes.';
    if (key === SWITCH_KEYS.cost) return 'The same as Prices with tax?.';
    if (key === UNIT_KEYS.unit(1)) {
      if (ctx.defaults.units && ctx.defaults.units.length > 1) {
        return `The template's units: ${display}; the Unit 1 columns and the reorder figures go on ${ctx.defaults.units[0].name}.`;
      }
      return display || "The item group's unit, else the category's; else an error.";
    }
    if (key === UNIT_KEYS.unit(2) || key === UNIT_KEYS.unit(3)) return 'None: the item has no such unit.';
    if (key === UNIT_KEYS.count(2) || key === UNIT_KEYS.count(3)) return 'An error when its unit is filled.';
    if (key === UNIT_KEYS.weight(1)) return 'None (0 kg).';
    if (key === UNIT_KEYS.weight(2) || key === UNIT_KEYS.weight(3)) return 'Its share of the weight typed (Unit 1 kg).';
    if (/^u[123]_barcode$/.test(key)) return 'None.';
    if (n && key === PRICE_KEYS.cost(Number(n))) {
      return 'When its unit is filled: its share of the nearest unit\'s cost (by the counts); else none.';
    }
    if (n && /^u[123]_price_[a-d]$/.test(key)) return 'None: this unit has no such price (nothing is worked out).';
    if (n && (key === PRICE_KEYS.mrp(Number(n)) || key === PRICE_KEYS.min(Number(n)))) return 'None.';
    if (key === DEFAULT_UNIT_KEY) return 'The base unit (the last unit filled).';
    if (key === BIG_UNIT_KEY) return 'None.';
    if (key === 'item_track_preset_id') return display || "The item group's, else Plain stock.";
    if (key === REORDER_KEYS.godown) {
      return ctx.masters.godowns.length === 1
        ? `${ctx.masters.godowns[0].name} (this branch's only godown).`
        : ctx.masters.godowns.length === 0
          ? 'An error when a reorder figure is filled (this branch has no godown).'
          : 'An error when a reorder figure is filled (this branch has more than one godown).';
    }
    if (display) return display;
    return spec.required ? 'An error: the default template has none.' : 'Left empty.';
  }
}
