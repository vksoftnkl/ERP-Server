import { HttpException, Injectable, Logger } from '@nestjs/common';
import { matchHeaders, type HeaderMatch, type ImportColumnSpec } from 'src/common/master-import/import-columns';
import { readFormDefaults } from 'src/common/master-import/import-defaults';
import { readImportFile } from 'src/common/master-import/import-file.reader';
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
  FOOD_TYPE_WORDS,
  gridColumns,
  ITC_WORDS,
  itemColumns,
  mrpOffKeys,
  offLevelKeys,
  PRICE_KEYS,
  REORDER_KEYS,
  REORDER_TYPE_WORDS,
  STOCK_POLICY_WORDS,
  UNIT_KEYS,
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
  /** sales.default_price_level's slot when it is switched on, else the first switched-on one. */
  defaultSlot: string | null;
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
  POLICY: 'Stock policy',
};

/** "What to type" of the How to fill sheet, by key. */
const WHAT_TO_TYPE: Record<string, string> = {
  item_name_en: 'The item name, as it should appear on bills.',
  item_default_tax_id: 'A tax from the Lists sheet (its name), or its rate when only one tax has it (e.g. 18).',
  item_hsn_code: 'The HSN / SAC code in digits, up to 8, e.g. 19053100.',
  item_group_id: 'An item group from the Lists sheet.',
  item_brand_id: 'A brand from the Lists sheet.',
  [UNIT_KEYS.unit(1)]: 'The smallest unit: stock is counted in it (e.g. PCS).',
  [UNIT_KEYS.weight(1)]: 'Weight in kg of one base unit, e.g. 0.075.',
  [UNIT_KEYS.unit(2)]: 'A bigger unit, e.g. Packet.',
  [UNIT_KEYS.holds(2)]: 'How many BASE units one Unit 2 holds, more than 1 (e.g. 24).',
  [UNIT_KEYS.weight(2)]: 'Weight in kg of one Unit 2.',
  [UNIT_KEYS.unit(3)]: 'A unit bigger than Unit 2, e.g. BOX.',
  [UNIT_KEYS.holds(3)]: 'How many BASE units one Unit 3 holds, more than Unit 2 holds (e.g. 288, not 12).',
  [UNIT_KEYS.weight(3)]: 'Weight in kg of one Unit 3.',
  default_unit: 'One of this row\'s units: the unit bills start in.',
  big_unit: 'One of this row\'s units: the item\'s big unit.',
  u1_barcode: 'The main barcode (the base unit\'s).',
  [UNIT_KEYS.barcodes(1)]: 'More barcodes of the base unit, commas between them.',
  [UNIT_KEYS.barcodes(2)]: 'Barcodes of Unit 2, commas between them.',
  [UNIT_KEYS.barcodes(3)]: 'Barcodes of Unit 3, commas between them.',
  [REORDER_KEYS.godown]: 'A godown of this branch from the Lists sheet.',
  [REORDER_KEYS.type]: 'Purchase or Production.',
  item_track_preset_id: 'How stock is kept: a Tracked as from the Lists sheet (e.g. Plain stock, Batch + expiry).',
  item_itc_class: 'Eligible, Ineligible or Blocked 17(5).',
  item_food_type: 'Veg, Non-veg or Not food.',
  item_stock_policy: 'Normal (an imported item has no Made from inputs).',
  item_min_shelf_life_pct: 'A number from 0 to 100.',
  item_shortage_pct: 'A number from 0 to 100.',
};
const WHAT_BY_KIND: Record<string, string> = {
  TEXT: 'Text.',
  DIGITS: 'Digits only.',
  LOOKUP: 'A value from the Lists sheet.',
  YESNO: 'Yes or No.',
  INT: 'A whole number of 0 or more.',
  DECIMAL: 'A number of 0 or more.',
};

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
      columns: gridColumns(ctx.specs, inFile, ctx.defaultSlot),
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
    const defaultId = Number.parseInt(settingOf(settings, 'sales.default_price_level') ?? '1', 10);
    const defaultSlot = (levels.find((level) => level.on && level.id === defaultId) ?? levels.find((level) => level.on))?.slot ?? null;
    const template = readFormDefaults(settings, ITEM_TEMPLATE_SETTING_KEY);
    const defaults = resolveItemDefaults({ json: template.json, source: template.source, masters });
    const specs = itemColumns({ formFields, levels, skipMrp });
    return { companyId, branchId, specs, masters, defaults, levels, skipMrp, belowCost, defaultSlot, hsnRule };
  }

  private readFile(upload: ImportUpload | undefined, sheet: string | undefined, specs: readonly ImportColumnSpec[]) {
    return readImportFile(upload, {
      codePrefix: ITEM_IMPORT_RIGHT_PREFIX,
      sheet,
      defaultSheet: ITEM_IMPORT_SHEET,
      maxRows: ITEM_IMPORT_MAX_ROWS,
      isDataSheet: hasNameColumn(specs, 'item_name_en'),
    });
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

  /** The template (rows null) or the problem file: the data sheet, How to fill, Lists. */
  private async writeWorkbook(
    ctx: ImportContext,
    problemRows: { lead: string[]; rows: RawCell[][] } | null,
  ): Promise<Buffer> {
    const visible = ctx.specs.filter((spec) => !spec.hidden);
    const listOf = (spec: ImportColumnSpec): string | null => {
      switch (spec.key) {
        case UNIT_KEYS.unit(1):
        case UNIT_KEYS.unit(2):
        case UNIT_KEYS.unit(3):
        case 'default_unit':
        case 'big_unit':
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
        case 'item_stock_policy':
          return LIST.POLICY;
        default:
          return spec.kind === 'YESNO' ? LIST.YESNO : null;
      }
    };
    const textKeys = new Set(['item_hsn_code', 'item_code', 'item_sku', 'u1_barcode', ...[1, 2, 3].map((n) => `u${n}_barcodes`)]);
    const columns: WorkbookColumn[] = visible.map((spec) => ({
      header: spec.header,
      shaded: spec.required,
      // Codes, barcodes and HSN keep their leading zeros.
      textFormat: textKeys.has(spec.key),
      listName: listOf(spec),
    }));
    const defaults = new Map(defaultsList(ctx.defaults, ctx.specs).map((entry) => [entry.key, entry] as const));
    const howToRows = visible.map((spec) => {
      const entry = defaults.get(spec.key);
      const plain = spec.header.replace(/\s*\*$/, '');
      const mustFill = spec.mustType ? 'Yes' : spec.required ? (entry?.display ? 'Yes*' : 'Yes') : 'No';
      let blank: string;
      if (spec.key === 'item_name_en') {
        blank = 'Not allowed: the row is an error.';
      } else if (spec.key === 'item_default_tax_id' || spec.key === 'item_hsn_code') {
        blank = entry?.display ? `${entry.display}` : "The item group's, else the category's; else an error.";
      } else if (spec.key === UNIT_KEYS.unit(1)) {
        blank = entry?.display ? `${entry.display}` : "The item group's unit, else the category's; else an error.";
      } else if (spec.key === 'item_track_preset_id') {
        blank = entry?.display ? `${entry.display}` : "The item group's, else Plain stock.";
      } else if (spec.key === PRICE_KEYS.cost(2) || spec.key === PRICE_KEYS.cost(3)) {
        blank = 'The base Cost × holds.';
      } else if (/_wot$/.test(spec.key)) {
        blank = 'Worked out from its twin at the item\'s tax.';
      } else if (/^u[123]_price_[a-d]$/.test(spec.key)) {
        blank = 'Worked out from its w/o tax twin; both blank = not priced.';
      } else if (spec.key === REORDER_KEYS.godown) {
        blank =
          ctx.masters.godowns.length === 1
            ? `${ctx.masters.godowns[0].name} (this branch's only godown).`
            : ctx.masters.godowns.length === 0
              ? 'An error when a reorder figure is filled (this branch has no godown).'
              : 'An error when a reorder figure is filled (this branch has more than one godown).';
      } else if (spec.key === 'default_unit') {
        blank = 'The base unit.';
      } else if (entry?.display) {
        blank = entry.display;
      } else {
        blank = spec.required ? 'An error: the default template has none.' : 'Left empty.';
      }
      const what = WHAT_TO_TYPE[spec.key] ?? WHAT_BY_KIND[spec.kind] ?? '';
      const limit = spec.maxLength && spec.kind === 'TEXT' ? ` Up to ${spec.maxLength} letters.` : '';
      return [plain, mustFill, `${what}${limit}`, blank];
    });
    const godownNames = ctx.masters.godowns.map((g) => g.name);
    return writeImportWorkbook({
      sheetName: ITEM_IMPORT_SHEET,
      columns,
      howTo: {
        sheetName: 'How to fill',
        headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
        rows: [
          ...howToRows,
          ['', '', 'Yes* = the default template (or the group) fills a blank cell.', ''],
          ['', '', 'One row per item. Unit 2 / Unit 3 holds = how many BASE units one of it holds.', ''],
          ['', '', 'A price: fill it WITH tax or WITHOUT tax ("w/o tax"); the other is worked out. MRP and Min price are with tax.', ''],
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
          { name: LIST.POLICY, values: STOCK_POLICY_WORDS.map((w) => w.word) },
        ],
      },
      dataRows: ITEM_IMPORT_MAX_ROWS,
      ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
    });
  }
}
