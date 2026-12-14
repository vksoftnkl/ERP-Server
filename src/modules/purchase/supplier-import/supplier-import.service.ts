import { HttpException, Injectable, Logger } from '@nestjs/common';
import type { HeaderMatch, ImportColumnSpec } from 'src/common/master-import/import-columns';
import { readImportFile } from 'src/common/master-import/import-file.reader';
import { countRows, fileNotes, wordedProblem } from 'src/common/master-import/import-problems';
import {
  assertBatch,
  assertHasRows,
  assertSameFile,
  hasNameColumn,
  matchOrRefuse,
  parseProblemsOrRefuse,
  problemsOfRefusal as refusalProblems,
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
import { SaveSupplierDto } from '../suppliers/dto/save-supplier.dto';
import { SuppliersService } from '../suppliers/suppliers.service';
import { SupplierErrorCode } from '../suppliers/types/supplier-error-codes';
import { BANK_KEYS, gridColumns, isBankKey, isRegionalKey, supplierColumns } from './supplier-import.columns';
import {
  defaultsList,
  MSME_ACTIVITIES,
  MSME_CATEGORIES,
  PURCHASE_TYPES,
  resolveDefaults,
  templateBranchId,
  templateHeaderOf,
  templateOf,
  type SupplierImportDefaults,
} from './supplier-import.defaults';
import {
  loadImportHolders,
  loadImportMasters,
  loadTemplateBranch,
  type SupplierImportMasters,
} from './supplier-import.lookups';
import {
  applyDtoRefusal,
  candidateNamesOf,
  checkSupplierRow,
  newRowMemory,
  type RowCheckOutcome,
} from './supplier-import.rows';
import type {
  SupplierImportCheckDto,
  SupplierImportProblemFileDto,
  SupplierImportRunDto,
  SupplierImportTemplateDto,
} from './dto/supplier-import.dto';
import type {
  SupplierImportCheckPayload,
  SupplierImportResult,
  SupplierImportRow,
  SupplierImportRunPayload,
  SupplierNameTakenChoice,
} from './types/supplier-import-api.types';
import { SUPPLIER_IMPORT_RIGHT_PREFIX, SupplierImportErrorCode as Code } from './types/supplier-import-error-codes';

/** Supplier Import, plan rev 1 decisions 1 / 19. */
export const SUPPLIER_IMPORT_MENU_ID = 314;
/** The Supplier card (its Desktop Visibility Settings drive the template, N1). */
export const SUPPLIER_CARD_MENU_ID = 22;
export const SUPPLIER_IMPORT_SHEET = 'Suppliers';
/** One import call (as Customer Import): the screen sends 100; more than 200 is refused. */
export const SUPPLIER_IMPORT_MAX_BATCH = 200;
export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ImportFileBytes {
  bytes: Buffer;
  fileName: string;
}

interface ImportContext {
  companyId: string;
  branchId: string;
  specs: ImportColumnSpec[];
  masters: SupplierImportMasters;
  defaults: SupplierImportDefaults;
}

const LIST = {
  GROUPS: 'Supplier groups',
  STATES: 'States',
  GST: 'GST types',
  PURCHASE: 'Purchase types',
  MSME_CATEGORY: 'MSME categories',
  MSME_ACTIVITY: 'MSME activities',
  YESNO: 'Yes / No',
};
const GST_TYPE_WORDS = ['Regular', 'Composition', 'SEZ', 'Overseas', 'Unregistered'];

/** "What to type" of the How to fill sheet, by key. */
const WHAT_TO_TYPE: Record<string, string> = {
  supName: 'The supplier name, as it should appear on bills.',
  supGstNo: '15 letters and digits, e.g. 33AAAAA0000A1Z5.',
  supGroupId: 'A Supplier group from the Lists sheet (its name or short name).',
  supGstType: 'Regular, Composition, SEZ, Overseas or Unregistered.',
  supPurchaseType: 'Local or Import.',
  supPanNo: '5 letters, 4 digits, 1 letter.',
  supStateCode: 'The state name or its 2-digit code, e.g. Tamil Nadu or 33.',
  supPincode: '6 digits.',
  supTel: 'Digits only.',
  supPhone: 'Digits only; the last 10 are the mobile.',
  supWhatsappNo: 'Digits only.',
  supMailId: 'An email address.',
  supCreditDays: 'Whole days, 0 to 999.',
  supCashDiscPerc: 'A number from 0 to 100.',
  [BANK_KEYS.bankName]: 'The bank; needs Account no too.',
  [BANK_KEYS.accountNo]: 'The account number; needs Bank name too.',
  [BANK_KEYS.ifsc]: '11 letters and digits, e.g. SBIN0001234.',
  [BANK_KEYS.holder]: 'Blank = the supplier name.',
  supMsmeCategory: 'Micro, Small, Medium or Not MSME.',
  supMsmeActivity: 'Manufacturer, Service or Trader.',
  supMsmeAgreedDays: 'Days agreed in writing, 1 to 45 (0 = none).',
};
const WHAT_BY_KIND: Record<string, string> = {
  TEXT: 'Text.',
  DIGITS: 'Digits only.',
  UPPER: 'Letters and digits.',
  LOOKUP: 'A value from the Lists sheet.',
  YESNO: 'Yes or No.',
  INT: 'A whole number of 0 or more.',
  DECIMAL: 'A number of 0 or more.',
  DATE: 'dd/mm/yyyy.',
};

/** The house body of a refused save, as row problems in the card's codes (the engine's). */
export function problemsOfRefusal(error: HttpException, specs: readonly ImportColumnSpec[]): ImportProblem[] {
  return refusalProblems(error, specs, { rowFailedCode: Code.ROW_FAILED, nameExistsCode: SupplierErrorCode.NAME_EXISTS });
}

@Injectable()
export class SupplierImportService {
  private readonly logger = new Logger(SupplierImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly appSettingValues: AppSettingValueService,
    private readonly suppliersService: SuppliersService,
  ) {}

  // ── the four routes ──────────────────────────────────────────────────────────────────────

  /** POST /supplier-import/template — the .xlsx for this client (§5.4). Menu 314 View. */
  async template(dto: SupplierImportTemplateDto): Promise<ImportFileBytes> {
    await this.assertAllowed('view', 'open Supplier Import', dto);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const bytes = await this.writeWorkbook(ctx, null);
    return { bytes, fileName: 'supplier-import-template.xlsx' };
  }

  /** POST /supplier-import/check — every row checked, nothing saved (§4.2). Menu 314 View. */
  async check(dto: SupplierImportCheckDto, upload: ImportUpload | undefined): Promise<SupplierImportCheckPayload> {
    await this.assertAllowed('view', 'open Supplier Import', dto);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await this.readFile(upload, dto.sheet, ctx.specs);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    assertHasRows(read.sheet, SUPPLIER_IMPORT_RIGHT_PREFIX);
    const nameTaken: SupplierNameTakenChoice = dto.nameTaken ?? 'SKIP';
    const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, null);
    await this.safetyNet(outcomes, ctx.specs);

    const inFile = new Set([...match.byIndex.values()].map((spec) => spec.key));
    const headers = new Map(ctx.specs.map((spec) => [spec.key, spec.header] as const));
    return {
      fileName: read.fileName,
      fileHash: read.fileHash,
      sheet: read.sheet.sheet,
      sheets: read.sheet.sheets,
      nameTaken,
      columns: gridColumns(ctx.specs, inFile),
      notes: fileNotes(match, ctx.defaults.gone, SUPPLIER_IMPORT_RIGHT_PREFIX, templateHeaderOf),
      defaults: defaultsList(ctx.defaults, headers),
      counts: countRows(outcomes, 'supName'),
      rows: outcomes.map((outcome) => this.rowOf(outcome)),
    };
  }

  /** POST /supplier-import/import — one batch, each row its own save (§4.3). Menu 314 Create. */
  async run(dto: SupplierImportRunDto, upload: ImportUpload | undefined): Promise<SupplierImportRunPayload> {
    await this.assertAllowed('create', 'import suppliers', dto);
    const wanted = rowList(dto.rows);
    assertBatch(wanted, SUPPLIER_IMPORT_RIGHT_PREFIX, SUPPLIER_IMPORT_MAX_BATCH);
    const yes = new Set(rowList(dto.yesRows));
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await this.readFile(upload, dto.sheet, ctx.specs);
    assertSameFile(read.fileHash, dto.fileHash, read.sheet, wanted, SUPPLIER_IMPORT_RIGHT_PREFIX);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    const nameTaken: SupplierNameTakenChoice = dto.nameTaken ?? 'SKIP';
    const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, Math.max(...wanted));
    const wantedSet = new Set(wanted);

    const results: SupplierImportResult[] = [];
    for (const outcome of outcomes) {
      if (!wantedSet.has(outcome.rowNo)) {
        continue;
      }
      results.push(await this.importRow(outcome, yes, ctx, read.fileName));
    }
    const added = results.filter((result) => result.status === 'ADDED').length;
    return {
      fileName: read.fileName,
      counts: { sent: wanted.length, added, notAdded: results.length - added },
      results,
    };
  }

  /** POST /supplier-import/problem-file — the rows not imported, with their problem (§4.1). View. */
  async problemFile(dto: SupplierImportProblemFileDto, upload: ImportUpload | undefined): Promise<ImportFileBytes> {
    await this.assertAllowed('view', 'open Supplier Import', dto);
    const problems = parseProblemsOrRefuse(dto.problems, SUPPLIER_IMPORT_RIGHT_PREFIX);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await this.readFile(upload, dto.sheet, ctx.specs);
    assertSameFile(read.fileHash, dto.fileHash, read.sheet, problems.map((p) => p.rowNo), SUPPLIER_IMPORT_RIGHT_PREFIX);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    const columns = ctx.specs.filter((spec) => !spec.hidden);
    const rows: RawCell[][] = problemFileRows(problems, read.sheet, match.byIndex, columns);
    const bytes = await this.writeWorkbook(ctx, { lead: PROBLEM_FILE_LEAD, rows });
    const stem = read.fileName.replace(/\.[^.]*$/, '') || 'suppliers';
    return { bytes, fileName: `${stem}-problems.xlsx` };
  }

  // ── rights and scope ─────────────────────────────────────────────────────────────────────

  /**
   * Menu 314's right (no SUPER ADMIN bypass; menu 22's are not read), then the company (the
   * login's working company) and the branch (a live branch of it). Before anything is read.
   */
  private async assertAllowed(right: MenuRight, action: string, scope: { companyId: string; branchId: string }) {
    await assertImportAllowed(this.prisma, {
      userId: this.requestContext.getUserId(),
      workCompanyId: this.requestContext.getCompanyId(),
      menuId: SUPPLIER_IMPORT_MENU_ID,
      codePrefix: SUPPLIER_IMPORT_RIGHT_PREFIX,
      right,
      action,
      companyId: scope.companyId,
      branchId: scope.branchId,
    });
  }

  // ── shared steps ─────────────────────────────────────────────────────────────────────────

  /** The columns (visibility), the masters and the defaults of this company / branch. */
  private async loadContext(companyId: string, branchId: string): Promise<ImportContext> {
    const [formFields, masters, settings] = await Promise.all([
      loadFormFields(this.prisma, SUPPLIER_CARD_MENU_ID),
      loadImportMasters(this.prisma),
      this.appSettingValues.resolveEffective({ companyId, branchId, deviceId: null, userId: null }),
    ]);
    const template = templateOf(settings);
    const branch = await loadTemplateBranch(this.prisma, companyId, templateBranchId(template.json));
    const defaults = resolveDefaults({ json: template.json, source: template.source, masters, companyId, branch });
    return { companyId, branchId, specs: supplierColumns(formFields), masters, defaults };
  }

  private readFile(upload: ImportUpload | undefined, sheet: string | undefined, specs: readonly ImportColumnSpec[]) {
    return readImportFile(upload, {
      codePrefix: SUPPLIER_IMPORT_RIGHT_PREFIX,
      sheet,
      defaultSheet: SUPPLIER_IMPORT_SHEET,
      isDataSheet: hasNameColumn(specs, 'supName'),
    });
  }

  /** The header row matched; a header twice, or no name column, refuses the file. */
  private matchOrRefuse(sheet: ImportSheet, specs: readonly ImportColumnSpec[]): HeaderMatch {
    return matchOrRefuse(sheet, specs, { codePrefix: SUPPLIER_IMPORT_RIGHT_PREFIX, key: 'supName', header: 'Supplier name' });
  }

  /** The row check over the sheet in file order (up to `lastRow` when set), lookups read once. */
  private async checkRows(
    ctx: ImportContext,
    sheet: ImportSheet,
    match: HeaderMatch,
    nameTaken: SupplierNameTakenChoice,
    lastRow: number | null,
  ): Promise<RowCheckOutcome[]> {
    const rows = lastRow === null ? sheet.rows : sheet.rows.filter((row) => row.rowNo <= lastRow);
    const candidates = candidateNamesOf(rows, match.byIndex, ctx.defaults);
    const holders = await loadImportHolders(this.prisma, { companyId: ctx.companyId, ...candidates });
    const memory = newRowMemory();
    const context = {
      specs: ctx.specs,
      byIndex: match.byIndex,
      masters: ctx.masters,
      defaults: ctx.defaults,
      holders,
      nameTaken,
    };
    return rows.map((row) => checkSupplierRow(row, context, memory));
  }

  /** §5.3 step 8: each READY / WARNING row's object through the house pipe. */
  private async safetyNet(outcomes: RowCheckOutcome[], specs: readonly ImportColumnSpec[]): Promise<void> {
    for (const outcome of outcomes) {
      if (!outcome.dto) {
        continue;
      }
      const checked = await validateImportDto(outcome.dto, SaveSupplierDto);
      if ('details' in checked) {
        applyDtoRefusal(outcome, checked.details, specs);
      }
    }
  }

  private async importRow(
    outcome: RowCheckOutcome,
    yes: ReadonlySet<number>,
    ctx: ImportContext,
    fileName: string,
  ): Promise<SupplierImportResult> {
    const specs = ctx.specs;
    const notAdded = (problems: ImportProblem[]): SupplierImportResult => ({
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
    const checked = await validateImportDto(outcome.dto, SaveSupplierDto);
    if ('details' in checked) {
      applyDtoRefusal(outcome, checked.details, specs);
      return notAdded(outcome.problems.filter((problem) => problem.code === Code.VALUE_INVALID));
    }
    const dto = checked.dto;
    const note =
      `Imported from ${fileName}, row ${outcome.rowNo}` +
      (outcome.nameInFile !== undefined ? ` (name in the file: "${outcome.nameInFile}")` : '');
    try {
      const saved = await this.suppliersService.save(dto, { auditNote: note });
      return {
        rowNo: outcome.rowNo,
        status: 'ADDED',
        supId: saved.supId,
        supName: saved.supName ?? dto.supName ?? '',
        ...(outcome.nameInFile !== undefined ? { nameInFile: outcome.nameInFile } : {}),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        return notAdded(problemsOfRefusal(error, specs));
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Supplier import row ${outcome.rowNo} failed: ${message}`);
      return notAdded([wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message })]);
    }
  }

  private rowOf(outcome: RowCheckOutcome): SupplierImportRow {
    const { dto: _dto, looksSame: _looksSame, ...row } = outcome;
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
        case 'supGroupId':
          return LIST.GROUPS;
        case 'supStateCode':
          return LIST.STATES;
        case 'supGstType':
          return LIST.GST;
        case 'supPurchaseType':
          return LIST.PURCHASE;
        case 'supMsmeCategory':
          return LIST.MSME_CATEGORY;
        case 'supMsmeActivity':
          return LIST.MSME_ACTIVITY;
        default:
          return spec.kind === 'YESNO' ? LIST.YESNO : null;
      }
    };
    const columns: WorkbookColumn[] = visible.map((spec) => ({
      header: spec.header,
      shaded: spec.required,
      // Phone / Telephone / WhatsApp / PIN / GSTIN / PAN / IFSC / Account no keep leading zeros.
      textFormat: spec.kind === 'DIGITS' || spec.kind === 'UPPER' || spec.key === BANK_KEYS.accountNo,
      listName: listOf(spec),
    }));
    const howToRows = visible.map((spec) => {
      const entry = ctx.defaults.byKey.get(spec.key);
      const mustFill = spec.mustType ? 'Yes' : spec.required ? (entry ? 'Yes*' : 'Yes') : 'No';
      let blank: string;
      if (spec.key === 'supName') {
        blank = 'Not allowed: the row is an error.';
      } else if (spec.key === 'supGstType') {
        blank = 'Regular with a GSTIN, Unregistered without.';
      } else if (spec.key === 'supStateCode') {
        blank = `From the GSTIN; Overseas = 96; else ${entry ? entry.display : 'an error (no default)'}.`;
      } else if (spec.key === 'supPurchaseType') {
        blank = `Import for an Overseas supplier; else ${entry ? entry.display : 'Local'}.`;
      } else if (spec.key === 'supIsImport') {
        blank = `Yes for an Overseas supplier; else ${entry ? entry.display : 'No'}.`;
      } else if (spec.key === BANK_KEYS.holder) {
        blank = 'The supplier name as typed in this file.';
      } else if (isBankKey(spec.key)) {
        blank = 'Left empty (no bank account when Bank name and Account no are both blank).';
      } else if (entry) {
        blank = `Blank = ${entry.display}`;
      } else {
        blank = spec.required ? 'An error: the default template has none.' : 'Left empty.';
      }
      const what =
        WHAT_TO_TYPE[spec.key] ??
        (isRegionalKey(spec.key) ? 'Text in any language, e.g. Tamil.' : (WHAT_BY_KIND[spec.kind] ?? ''));
      const limit = spec.exactLength
        ? ` Exactly ${spec.exactLength}.`
        : spec.maxLength && spec.kind === 'TEXT'
          ? ` Up to ${spec.maxLength} letters.`
          : '';
      return [spec.header, mustFill, `${what}${limit}`, blank];
    });
    const regionalLines: string[][] = visible.some((spec) => isRegionalKey(spec.key))
      ? [
          ['', '', '', ''],
          ['Regional', '', "The name and address in the regional language, as on the card's Regional tab.", ''],
        ]
      : [];
    const bankLines: string[][] = visible.some((spec) => isBankKey(spec.key))
      ? [
          ['', '', '', ''],
          ['Bank', '', 'One bank account per row, saved as the default account. Add more accounts on the Supplier card.', ''],
        ]
      : [];
    return writeImportWorkbook({
      sheetName: SUPPLIER_IMPORT_SHEET,
      columns,
      howTo: {
        sheetName: 'How to fill',
        headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
        rows: [
          ...howToRows,
          ['', '', 'Yes* = the default template fills a blank cell.', ''],
          ...bankLines,
          ...regionalLines,
        ],
      },
      lists: {
        sheetName: 'Lists',
        lists: [
          { name: LIST.GROUPS, values: ctx.masters.groups.map((g) => g.name) },
          { name: LIST.STATES, values: ctx.masters.states.filter((s) => s.active).map((s) => s.name) },
          { name: LIST.GST, values: GST_TYPE_WORDS },
          { name: LIST.PURCHASE, values: PURCHASE_TYPES.map((p) => p.word) },
          { name: LIST.MSME_CATEGORY, values: MSME_CATEGORIES.map((m) => m.word) },
          { name: LIST.MSME_ACTIVITY, values: MSME_ACTIVITIES.map((m) => m.word) },
          { name: LIST.YESNO, values: ['Yes', 'No'] },
        ],
      },
      ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
    });
  }
}
