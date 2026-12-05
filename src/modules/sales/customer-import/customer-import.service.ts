import { BadRequestException, HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { wordingFor } from 'src/common/error-wording/error-wording';
import { matchHeaders, type HeaderMatch, type ImportColumnSpec } from 'src/common/master-import/import-columns';
import { cellShown } from 'src/common/master-import/import-cells';
import { IMPORT_MAX_ROWS, readImportFile } from 'src/common/master-import/import-file.reader';
import type { ImportProblem, ImportSheet, ImportUpload, RawCell } from 'src/common/master-import/import-types';
import { writeImportWorkbook, type WorkbookColumn } from 'src/common/master-import/import-workbook.writer';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import {
  throwBadRequest,
  throwConflict,
  throwForbidden,
  throwUnprocessable,
  isUniqueConstraintError,
} from 'src/common/utils/module-shared.utils';
import { validateDto } from 'src/common/utils/request-payload-validation.util';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuthErrorCode } from 'src/modules/auth/types/auth-error-codes';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import { accYearOf } from 'src/modules/till/till-dates';
import { businessTodayFor, yearHoldingDate } from 'src/modules/txn-date/business-day';
import { CustomerService } from '../customer/customer.service';
import { LoyaltyLedgerService } from '../posting/loyalty-ledger.service';
import type { LoyaltyScheme } from '../posting/types/loyalty.types';
import { SaveCustomerDto } from '../customer/dto/save-customer.dto';
import {
  customerColumns,
  gridColumns,
  isLoyaltyKey,
  LOYALTY_CARD_MAX,
  LOYALTY_CARD_KEY,
  LOYALTY_EXPIRY_KEY,
  LOYALTY_POINTS_KEY,
  isRegionalKey,
} from './customer-import.columns';
import {
  defaultsList,
  resolveDefaults,
  templateBranchId,
  templateHeaderOf,
  templateOf,
  type CustomerImportDefaults,
} from './customer-import.defaults';
import {
  isLiveBranchOf,
  loadCardHolders,
  loadImportHolders,
  loadImportMasters,
  loadLivePrograms,
  type CustomerImportMasters,
  type LiveLoyaltyProgram,
} from './customer-import.lookups';
import {
  applyDtoRefusal,
  candidateNamesOf,
  checkCustomerRow,
  loyaltyInFile,
  newRowMemory,
  noLoyalty,
  wordedProblem,
  type RowCheckOutcome,
  type RowLoyaltyContext,
} from './customer-import.rows';
import { loadCustomerFormFields } from './customer-import.visibility';
import type {
  CustomerImportCheckDto,
  CustomerImportProblemFileDto,
  CustomerImportRunDto,
  CustomerImportTemplateDto,
} from './dto/customer-import.dto';
import type {
  CustomerImportCheckPayload,
  CustomerImportCounts,
  CustomerImportResult,
  CustomerImportRow,
  CustomerImportRunPayload,
  NameTakenChoice,
} from './types/customer-import-api.types';
import { CUSTOMER_IMPORT_RIGHT_PREFIX, CustomerImportErrorCode as Code } from './types/customer-import-error-codes';

/** Customer Import, plan rev 3 decision 20. */
export const CUSTOMER_IMPORT_MENU_ID = 313;
export const CUSTOMER_IMPORT_SHEET = 'Customers';
/** One import call (decision 22): the screen sends 100; more than 200 is refused. */
export const CUSTOMER_IMPORT_MAX_BATCH = 200;
export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Addendum L: the customer id the check resolves a program with (the customer is not made yet). */
const NEW_CUSTOMER_ID = '00000000-0000-0000-0000-000000000000';

export interface ImportFileBytes {
  bytes: Buffer;
  fileName: string;
}

interface ImportContext {
  companyId: string;
  /** The importing branch (the screen's): the program's branch scope, the wallet, the ledger row. */
  branchId: string;
  specs: ImportColumnSpec[];
  masters: CustomerImportMasters;
  defaults: CustomerImportDefaults;
  /** Addendum L: the business day, its fiscal year, and the programs live on it (any branch). */
  loyalty: { day: string; accYear: string; programs: LiveLoyaltyProgram[] };
}

/** A program's expiry rule in words (the How to fill sheet). */
function expiryRuleText(program: LiveLoyaltyProgram): string {
  switch (program.expiryBasis) {
    case 'EARN_DATE':
      return `${program.validDays ?? 0} days after the import day`;
    case 'MONTH_END':
      return 'at the end of the import month';
    case 'YEAR_END':
      return 'on 31/03, the end of the financial year';
    case 'SCHEME_END_DATE':
      return program.endDate ? `on the program's end date, ${dmyText(program.endDate)}` : 'never';
    default:
      return 'never';
  }
}

/** Review N3: which Customer types a program covers, for How to fill. */
function coverageText(program: LiveLoyaltyProgram): string {
  const except = program.typesOut.length > 0 ? ` except ${program.typesOut.join(', ')}` : '';
  if (program.custScope === 'ALL') {
    return `every Customer type${except}`;
  }
  const label = program.typesIn.length === 1 ? 'Customer type' : 'Customer types';
  return `${label} ${program.typesIn.join(', ')}${except}`;
}

/** YYYY-MM-DD → dd/MM/yyyy. */
function dmyText(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** `ux_lmb_card_no` violated (a raw write's 23505 names the columns in its detail). */
function isCardNoClash(error: unknown): boolean {
  if (!isUniqueConstraintError(error)) {
    return false;
  }
  const meta = (error as { meta?: { message?: unknown } }).meta;
  const text = `${error instanceof Error ? error.message : ''} ${typeof meta?.message === 'string' ? meta.message : ''}`;
  return /lmb_card_no/i.test(text);
}

/** Points as the History note says them: "250", "250.5". */
function pointsText(points: string): string {
  return new Prisma.Decimal(points).toString();
}

const LIST = {
  AREAS: 'Areas',
  TYPES: 'Customer types',
  LEVELS: 'Price levels',
  STATES: 'States',
  GST: 'GST types',
  YESNO: 'Yes / No',
} as const;
const GST_TYPE_WORDS = ['Regular', 'Composition', 'SEZ', 'Overseas', 'Unregistered'];

/** "What to type" on the How to fill sheet, by key (else by kind). */
const WHAT_TO_TYPE: Record<string, string> = {
  cusName: 'The customer\'s name. If it is already used, the choice on the import screen decides (Skip, add the area, add the mobile).',
  cusGstNo: 'The 15-character GSTIN. A blank State is taken from it.',
  cusGroupId: 'A customer type from the Lists sheet.',
  cusAreaId: 'An area from the Lists sheet.',
  cusGstType: 'Regular, Composition, SEZ, Overseas or Unregistered. Blank = Regular with a GSTIN, Unregistered without.',
  cusPriceLevelId: 'A price level from the Lists sheet (its name or short name).',
  cusPanNo: '5 letters, 4 digits, 1 letter.',
  cusStateCode: 'The state name or its 2-digit code, e.g. Tamil Nadu or 33.',
  cusPin: 'The 6-digit PIN.',
  cusPhone1: 'Digits only, up to 20. Spaces, + and - are dropped.',
  cusEmail: 'An email address.',
  cusAadharNo: 'The 12 digits.',
  cusBirthDate: 'dd/mm/yyyy, e.g. 15/08/1985.',
  cusMarriageDate: 'dd/mm/yyyy, e.g. 15/08/1985.',
  loyaltyPoints: 'Opening loyalty points: a number more than 0, at most 2 decimals. Blank or 0 = no opening points.',
  loyaltyExpiresOn: 'dd/mm/yyyy, on or after the import day. Read only when the row has opening points.',
  loyaltyCardNo: `The loyalty card no: up to ${LOYALTY_CARD_MAX} letters, digits or -. Not on another customer's card. A card with no points still opens the wallet.`,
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

/** Splits "2, 3,4" into distinct row numbers, in the order sent. */
export function rowList(text: string | null | undefined): number[] {
  const out: number[] = [];
  for (const part of (text ?? '').split(',')) {
    const trimmed = part.trim();
    if (trimmed && /^\d+$/.test(trimmed)) {
      const n = Number.parseInt(trimmed, 10);
      if (!out.includes(n)) {
        out.push(n);
      }
    }
  }
  return out;
}

/** The problems the problem file takes: `[{ rowNo, text }]`, 1–2,000, or null when not that. */
export function parseProblemRows(text: string | null | undefined): { rowNo: number; text: string }[] | null {
  if (!text) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > IMPORT_MAX_ROWS) {
    return null;
  }
  const out: { rowNo: number; text: string }[] = [];
  for (const item of parsed) {
    if (
      !item ||
      typeof item !== 'object' ||
      !Number.isInteger((item as { rowNo?: unknown }).rowNo) ||
      typeof (item as { text?: unknown }).text !== 'string'
    ) {
      return null;
    }
    out.push({ rowNo: (item as { rowNo: number }).rowNo, text: (item as { text: string }).text });
  }
  return out;
}

/** The house body of a refused save, as row problems in the card's codes. */
export function problemsOfRefusal(error: HttpException, specs: readonly ImportColumnSpec[]): ImportProblem[] {
  const body = error.getResponse();
  const errors =
    typeof body === 'object' && body !== null && Array.isArray((body as { errors?: unknown }).errors)
      ? ((body as { errors: Record<string, unknown>[] }).errors)
      : [];
  if (errors.length === 0) {
    return [wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message: error.message })];
  }
  return errors.map((detail) => {
    const code = typeof detail.code === 'string' ? detail.code : Code.ROW_FAILED;
    const field = typeof detail.field === 'string' ? detail.field : null;
    const column = specs.find((spec) => spec.key === field)?.header ?? null;
    const params =
      detail.params && typeof detail.params === 'object'
        ? Object.fromEntries(
            Object.entries(detail.params as Record<string, unknown>)
              .filter(([, value]) => value !== null && value !== undefined)
              .map(([key, value]) => [key, String(value)]),
          )
        : undefined;
    const problem: ImportProblem = {
      severity: 'ERROR',
      code,
      field,
      column,
      ...(params ? { params } : {}),
    };
    // A name taken since the check: the card's "offer=no" words (no names are offered here).
    const words = wordingFor(code === 'CUSTOMER_NAME_EXISTS' ? { ...detail, offer: 'no' } : detail);
    if (words) {
      problem.title = words.title;
      problem.line = words.line;
      problem.todo = words.todo;
    }
    return problem;
  });
}

@Injectable()
export class CustomerImportService {
  private readonly logger = new Logger(CustomerImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly appSettingValues: AppSettingValueService,
    private readonly customerService: CustomerService,
    private readonly loyaltyLedger: LoyaltyLedgerService,
  ) {}

  // ── the four routes ──────────────────────────────────────────────────────────────────────

  /** POST /customer-import/template — the .xlsx for this client (§5.4). Menu 313 View. */
  async template(dto: CustomerImportTemplateDto): Promise<ImportFileBytes> {
    await this.assertAllowed('view', 'open Customer Import', dto);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const bytes = await this.writeWorkbook(ctx, null);
    return { bytes, fileName: 'customer-import-template.xlsx' };
  }

  /** POST /customer-import/check — every row checked, nothing saved (§4.2). Menu 313 View. */
  async check(dto: CustomerImportCheckDto, upload: ImportUpload | undefined): Promise<CustomerImportCheckPayload> {
    await this.assertAllowed('view', 'open Customer Import', dto);
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await readImportFile(upload, {
      codePrefix: CUSTOMER_IMPORT_RIGHT_PREFIX,
      sheet: dto.sheet,
      defaultSheet: CUSTOMER_IMPORT_SHEET,
    });
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    if (read.sheet.rows.length === 0) {
      throwUnprocessable('Import file refused', [
        { field: 'file', code: Code.NO_ROWS, message: 'The sheet has no data row under the header' },
      ]);
    }
    const nameTaken: NameTakenChoice = dto.nameTaken ?? 'SKIP';
    const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, null);
    await this.safetyNet(outcomes, ctx.specs);

    const counts: CustomerImportCounts = {
      all: outcomes.length,
      ready: 0,
      warning: 0,
      duplicate: 0,
      error: 0,
      renamed: 0,
      looksSame: 0,
    };
    let loyaltyPoints = new Prisma.Decimal(0);
    for (const outcome of outcomes) {
      counts[outcome.status.toLowerCase() as 'ready' | 'warning' | 'duplicate' | 'error'] += 1;
      if (outcome.ticked && outcome.loyalty?.points) {
        loyaltyPoints = loyaltyPoints.plus(outcome.loyalty.points);
      }
      if (outcome.filled.cusName === 'RENAMED' && (outcome.status === 'READY' || outcome.status === 'WARNING')) {
        counts.renamed += 1;
      }
      if (outcome.looksSame) {
        counts.looksSame += 1;
      }
    }
    const inFile = new Set([...match.byIndex.values()].map((spec) => spec.key));
    const headers = new Map(ctx.specs.map((spec) => [spec.key, spec.header] as const));
    return {
      fileName: read.fileName,
      fileHash: read.fileHash,
      sheet: read.sheet.sheet,
      sheets: read.sheet.sheets,
      nameTaken,
      columns: gridColumns(ctx.specs, inFile),
      notes: this.fileNotes(match, ctx.defaults),
      defaults: defaultsList(ctx.defaults, headers),
      counts,
      loyaltyPoints: loyaltyPoints.toFixed(2),
      rows: outcomes.map((outcome) => this.rowOf(outcome)),
    };
  }

  /** POST /customer-import/import — one batch, each row its own save (§4.3). Menu 313 Create. */
  async run(dto: CustomerImportRunDto, upload: ImportUpload | undefined): Promise<CustomerImportRunPayload> {
    await this.assertAllowed('create', 'import customers', dto);
    const wanted = rowList(dto.rows);
    if (wanted.length === 0) {
      throwBadRequest('No rows to import', [
        { field: 'rows', code: Code.ROWS_MISSING, message: 'rows lists no row number' },
      ]);
    }
    if (wanted.length > CUSTOMER_IMPORT_MAX_BATCH) {
      throwBadRequest('Too many rows at once', [
        {
          field: 'rows',
          code: Code.BATCH_TOO_BIG,
          message: `rows lists ${wanted.length} rows; one call takes up to ${CUSTOMER_IMPORT_MAX_BATCH}`,
        },
      ]);
    }
    const yes = new Set(rowList(dto.yesRows));
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await readImportFile(upload, {
      codePrefix: CUSTOMER_IMPORT_RIGHT_PREFIX,
      sheet: dto.sheet,
      defaultSheet: CUSTOMER_IMPORT_SHEET,
    });
    this.assertSameFile(read.fileHash, dto.fileHash, read.sheet, wanted);
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    const nameTaken: NameTakenChoice = dto.nameTaken ?? 'SKIP';
    const last = Math.max(...wanted);
    const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, last);
    const wantedSet = new Set(wanted);

    const results: CustomerImportResult[] = [];
    for (const outcome of outcomes) {
      if (!wantedSet.has(outcome.rowNo)) {
        continue;
      }
      results.push(await this.importRow(outcome, yes, ctx, read.fileName, read.fileHash));
    }
    const added = results.filter((result) => result.status === 'ADDED').length;
    return {
      fileName: read.fileName,
      counts: { sent: wanted.length, added, notAdded: results.length - added },
      results,
    };
  }

  /** POST /customer-import/problem-file — the rows not imported, with their problem (§4.1). View. */
  async problemFile(dto: CustomerImportProblemFileDto, upload: ImportUpload | undefined): Promise<ImportFileBytes> {
    await this.assertAllowed('view', 'open Customer Import', dto);
    const problems = parseProblemRows(dto.problems);
    if (!problems) {
      throwBadRequest('Problem rows refused', [
        {
          field: 'problems',
          code: Code.PROBLEMS_INVALID,
          message: `problems must be JSON [{ "rowNo": <int>, "text": "…" }] with 1–${IMPORT_MAX_ROWS} items`,
        },
      ]);
    }
    const ctx = await this.loadContext(dto.companyId, dto.branchId);
    const read = await readImportFile(upload, {
      codePrefix: CUSTOMER_IMPORT_RIGHT_PREFIX,
      sheet: dto.sheet,
      defaultSheet: CUSTOMER_IMPORT_SHEET,
    });
    this.assertSameFile(read.fileHash, dto.fileHash, read.sheet, problems.map((p) => p.rowNo));
    const match = this.matchOrRefuse(read.sheet, ctx.specs);
    const byRow = new Map(read.sheet.rows.map((row) => [row.rowNo, row]));
    const columns = ctx.specs.filter((spec) => !spec.hidden);
    const indexOf = new Map([...match.byIndex].map(([index, spec]) => [spec.key, index]));
    const rows: RawCell[][] = [...problems]
      .sort((a, b) => a.rowNo - b.rowNo)
      .map((problem) => {
        const sheetRow = byRow.get(problem.rowNo);
        return [
          problem.text,
          problem.rowNo,
          ...columns.map((spec) => {
            const index = indexOf.get(spec.key);
            const raw = index === undefined ? null : (sheetRow?.cells.get(index) ?? null);
            return raw === null ? null : raw instanceof Date ? raw : spec.kind === 'DIGITS' ? cellShown(raw) : raw;
          }),
        ];
      });
    const bytes = await this.writeWorkbook(ctx, { lead: ['Problem', 'Row'], rows });
    const stem = read.fileName.replace(/\.[^.]*$/, '') || 'customers';
    return { bytes, fileName: `${stem}-problems.xlsx` };
  }

  // ── rights and scope ─────────────────────────────────────────────────────────────────────

  /**
   * Menu 313's right (no SUPER ADMIN bypass; menu 10's are not read), then the company (the
   * login's working company) and the branch (a live branch of it). Before anything is read.
   */
  private async assertAllowed(right: MenuRight, action: string, scope: { companyId: string; branchId: string }) {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: CUSTOMER_IMPORT_MENU_ID,
      right,
      codePrefix: CUSTOMER_IMPORT_RIGHT_PREFIX,
      action,
    });
    const work = this.requestContext.getCompanyId();
    if (!work || work.toLowerCase() !== scope.companyId.toLowerCase()) {
      throwForbidden('Another company', [
        {
          field: 'companyId',
          code: AuthErrorCode.COMPANY_NOT_ALLOWED,
          message: work
            ? `Company ${scope.companyId} is not the company this login works in (${work})`
            : 'This login works in no company (no home company, and none picked at login)',
        },
      ]);
    }
    if (!(await isLiveBranchOf(this.prisma, scope.companyId, scope.branchId))) {
      throwForbidden("Another company's branch", [
        {
          field: 'branchId',
          code: AuthErrorCode.BRANCH_NOT_ALLOWED,
          message: `Branch ${scope.branchId} is not a live branch of company ${scope.companyId}`,
        },
      ]);
    }
  }

  // ── shared steps ─────────────────────────────────────────────────────────────────────────

  /** The columns (visibility), the masters and the defaults of this company / branch. */
  private async loadContext(companyId: string, branchId: string): Promise<ImportContext> {
    const [formFields, masters, settings, day] = await Promise.all([
      loadCustomerFormFields(this.prisma),
      loadImportMasters(this.prisma, companyId),
      this.appSettingValues.resolveEffective({ companyId, branchId, deviceId: null, userId: null }),
      businessTodayFor(this.prisma, { companyId, branchId }),
    ]);
    const [year, programs] = await Promise.all([
      yearHoldingDate(this.prisma, companyId, day),
      loadLivePrograms(this.prisma, { companyId, branchId, day }),
    ]);
    const template = templateOf(settings);
    const templateBranch = templateBranchId(template.json);
    const branchLive = templateBranch !== null && (await isLiveBranchOf(this.prisma, companyId, templateBranch));
    const defaults = resolveDefaults({
      json: template.json,
      source: template.source,
      masters,
      companyId,
      branchLive,
    });
    return {
      companyId,
      branchId,
      specs: customerColumns(formFields),
      masters,
      defaults,
      loyalty: { day, accYear: year?.fyYearName ?? accYearOf(day), programs },
    };
  }

  /** The header row matched; a header twice, or no name column, refuses the file. */
  private matchOrRefuse(sheet: ImportSheet, specs: readonly ImportColumnSpec[]): HeaderMatch {
    const match = matchHeaders(sheet.headers, specs);
    if (match.twice !== null) {
      throwUnprocessable('Import file refused', [
        {
          field: 'file',
          code: Code.HEADER_TWICE,
          message: `Two columns are both "${match.twice}"`,
          params: { column: match.twice },
        },
      ]);
    }
    if (!match.found.has('cusName')) {
      throwUnprocessable('Import file refused', [
        { field: 'file', code: Code.NO_NAME_COLUMN, message: 'Row 1 has no Customer name column' },
      ]);
    }
    return match;
  }

  /** The fileHash the check answered, and only data rows of that file (409 FILE_CHANGED). */
  private assertSameFile(hash: string, sent: string, sheet: ImportSheet, rowNos: readonly number[]): void {
    const rows = new Set(sheet.rows.map((row) => row.rowNo));
    const stray = rowNos.find((rowNo) => !rows.has(rowNo));
    if (hash.toLowerCase() !== sent.toLowerCase() || stray !== undefined) {
      throwConflict('File changed', [
        {
          field: hash.toLowerCase() !== sent.toLowerCase() ? 'fileHash' : 'rows',
          code: Code.FILE_CHANGED,
          message:
            hash.toLowerCase() !== sent.toLowerCase()
              ? 'The file is not the one that was checked (fileHash differs)'
              : `Row ${stray} is not a data row of the sheet`,
        },
      ]);
    }
  }

  /** The row check over the sheet in file order (up to `lastRow` when set), lookups read once. */
  private async checkRows(
    ctx: ImportContext,
    sheet: ImportSheet,
    match: HeaderMatch,
    nameTaken: NameTakenChoice,
    lastRow: number | null,
  ): Promise<RowCheckOutcome[]> {
    const rows = lastRow === null ? sheet.rows : sheet.rows.filter((row) => row.rowNo <= lastRow);
    const candidates = candidateNamesOf(rows, match.byIndex, ctx.masters, ctx.defaults);
    const holders = await loadImportHolders(this.prisma, { companyId: ctx.companyId, ...candidates });
    const loyalty = await this.loyaltyContext(ctx, sheet, match);
    const memory = newRowMemory();
    const context = {
      specs: ctx.specs,
      byIndex: match.byIndex,
      masters: ctx.masters,
      defaults: ctx.defaults,
      holders,
      nameTaken,
      loyalty,
    };
    return rows.map((row) => checkCustomerRow(row, context, memory));
  }

  /**
   * Addendum L: the Loyalty step's context, read over the WHOLE sheet (a batch agrees with the
   * check): the file's cards and who holds them, and — when the file has points or cards and a
   * program is live — the program a NEW customer of each Customer type would earn under (L1:
   * `resolveScheme`, the importing branch, the business day, bill type ALL).
   */
  private async loyaltyContext(ctx: ImportContext, sheet: ImportSheet, match: HeaderMatch): Promise<RowLoyaltyContext> {
    const inFile = loyaltyInFile(sheet.rows, match.byIndex);
    if (!inFile.wanted) {
      return noLoyalty(ctx.loyalty.day);
    }
    const cardHolders = await loadCardHolders(this.prisma, ctx.companyId, [...inFile.cardRows.keys()]);
    const schemes = new Map<string, LoyaltyScheme | null>();
    if (ctx.loyalty.programs.length > 0) {
      const groupIds = ['', ...ctx.masters.groups.map((group) => group.id)];
      const found = await Promise.all(
        groupIds.map((groupId) =>
          this.loyaltyLedger.resolveScheme(this.prisma, {
            companyId: ctx.companyId,
            branchId: ctx.branchId,
            // A new customer: no CUSTOMER-kind scope can name it yet.
            custId: NEW_CUSTOMER_ID,
            docDate: ctx.loyalty.day,
            billType: 'ALL',
            custGroupId: groupId || null,
          }),
        ),
      );
      groupIds.forEach((groupId, i) => schemes.set(groupId, found[i]));
    }
    return { day: ctx.loyalty.day, schemes, cardHolders, cardRows: inFile.cardRows };
  }

  /** §5.3 step 8: each READY / WARNING row's object through the house pipe. */
  private async safetyNet(outcomes: RowCheckOutcome[], specs: readonly ImportColumnSpec[]): Promise<void> {
    for (const outcome of outcomes) {
      if (!outcome.dto) {
        continue;
      }
      const checked = await this.throughPipe(outcome.dto);
      if ('details' in checked) {
        applyDtoRefusal(outcome, checked.details, specs);
      }
    }
  }

  /** The save's object through the house pipe: the DTO, or the refused fields. */
  private async throughPipe(
    dto: Record<string, unknown>,
  ): Promise<{ dto: SaveCustomerDto } | { details: { field?: string | null }[] }> {
    try {
      return { dto: await validateDto(dto, SaveCustomerDto) };
    } catch (error) {
      if (error instanceof BadRequestException) {
        const body = error.getResponse() as { errors?: { field?: string | null }[] };
        return { details: Array.isArray(body.errors) && body.errors.length > 0 ? body.errors : [{ field: null }] };
      }
      throw error;
    }
  }

  private async importRow(
    outcome: RowCheckOutcome,
    yes: ReadonlySet<number>,
    ctx: ImportContext,
    fileName: string,
    fileHash: string,
  ): Promise<CustomerImportResult> {
    const specs = ctx.specs;
    const notAdded = (problems: ImportProblem[]): CustomerImportResult => ({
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
    const checked = await this.throughPipe(outcome.dto);
    if ('details' in checked) {
      applyDtoRefusal(outcome, checked.details, specs);
      return notAdded(outcome.problems.filter((problem) => problem.code === Code.VALUE_INVALID));
    }
    const dto = checked.dto;
    const loyalty = outcome.loyalty;
    const wantsLoyalty = loyalty !== null && loyalty.schemeId !== null && (loyalty.points !== null || loyalty.cardNo !== null);
    const note =
      `Imported from ${fileName}, row ${outcome.rowNo}` +
      (outcome.nameInFile !== undefined ? ` (name in the file: "${outcome.nameInFile}")` : '') +
      (wantsLoyalty && loyalty.points !== null
        ? ` · Opening points ${pointsText(loyalty.points)}` +
          (loyalty.expiresOn ? ` (expire ${dmyText(loyalty.expiresOn)})` : ' (no expiry)')
        : '') +
      (wantsLoyalty && loyalty.cardNo !== null ? ` · card ${loyalty.cardNo}` : '');
    let wallet: CustomerImportResult['loyalty'];
    try {
      const saved = await this.customerService.save(dto, {
        auditNote: note,
        ...(wantsLoyalty
          ? {
              afterCreate: async (tx: Prisma.TransactionClient, created: { cusId: string }) => {
                wallet = await this.writeLoyalty(tx, ctx, outcome, created.cusId, { fileName, fileHash });
              },
            }
          : {}),
      });
      return {
        rowNo: outcome.rowNo,
        status: 'ADDED',
        cusId: saved.cusId,
        cusName: saved.cusName ?? dto.cusName ?? '',
        ...(outcome.nameInFile !== undefined ? { nameInFile: outcome.nameInFile } : {}),
        ...(wallet ? { loyalty: wallet } : {}),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        return notAdded(problemsOfRefusal(error, specs));
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Customer import row ${outcome.rowNo} failed: ${message}`);
      return notAdded([wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message })]);
    }
  }

  /**
   * Addendum L §4, inside the row's own transaction after the customer row: the wallet (auto
   * enrol, the program, the card), then ONE OPENING row through `LoyaltyLedgerService.opening()`
   * with the source key `CUSTOMER_IMPORT|<file hash>|row N`. That key guards a repeat of the
   * call on the SAME wallet only (the document id includes the wallet): a second import of the
   * row makes no second wallet because the row is then a Duplicate (or a looks-same warning that
   * starts unticked) — that, not the key, is what stops double points across attempts (review
   * N4). A throw fails the whole row. A card taken since the check (the `ux_lmb_card_no` race)
   * is worded as CARD_IN_USE.
   */
  private async writeLoyalty(
    tx: Prisma.TransactionClient,
    ctx: ImportContext,
    outcome: RowCheckOutcome,
    cusId: string,
    file: { fileName: string; fileHash: string },
  ): Promise<NonNullable<CustomerImportResult['loyalty']>> {
    const loyalty = outcome.loyalty!;
    const userId = this.requestContext.getUserId() ?? null;
    const createdBy = await this.actorName(tx, userId);
    let memberId: string;
    try {
      memberId = await this.loyaltyLedger.enrol(tx, {
        companyId: ctx.companyId,
        branchId: ctx.branchId,
        accYear: ctx.loyalty.accYear,
        custId: cusId,
        enrolledOn: ctx.loyalty.day,
        schemeId: loyalty.schemeId!,
        cardNo: loyalty.cardNo,
        createdBy,
      });
    } catch (error) {
      if (loyalty.cardNo && isCardNoClash(error)) {
        // The transaction is aborted; the holder is read on a connection of its own.
        const holders = await loadCardHolders(this.prisma, ctx.companyId, [loyalty.cardNo]);
        const holder = holders.get(loyalty.cardNo.toUpperCase()) ?? '';
        throwConflict('Card already used', [
          {
            field: LOYALTY_CARD_KEY,
            code: Code.CARD_IN_USE,
            message: `Card ${loyalty.cardNo} is already on another wallet of this company`,
            params: { card: loyalty.cardNo, holder },
          },
        ]);
      }
      throw error;
    }
    if (loyalty.points !== null) {
      await this.loyaltyLedger.opening(tx, {
        companyId: ctx.companyId,
        branchId: ctx.branchId,
        accYear: ctx.loyalty.accYear,
        memberId,
        schemeId: loyalty.schemeId!,
        points: Number(loyalty.points),
        txnDate: ctx.loyalty.day,
        expiresOn: outcome.loyaltyExpiryTyped,
        srcKey: `CUSTOMER_IMPORT|${file.fileHash.toLowerCase()}|row ${outcome.rowNo}`,
        srcRefno: `${file.fileName} row ${outcome.rowNo}`,
        remarks: 'Opening points (Customer Import)',
        userId,
        deviceId: this.requestContext.getDeviceId() ?? null,
        createdBy,
      });
    }
    return { memberId, points: loyalty.points, expiresOn: loyalty.expiresOn, cardNo: loyalty.cardNo };
  }

  /** Text audit columns take the login name (sales convention; `lmb_created_by` is varchar 50). */
  private async actorName(tx: Prisma.TransactionClient, userId: string | null): Promise<string> {
    if (!userId) {
      return 'SYSTEM';
    }
    const [user] = await tx.$queryRaw<{ usr_login_name: string | null }[]>`
      SELECT usr_login_name FROM public.user_master WHERE usr_id = ${userId}::uuid`;
    return (user?.usr_login_name ?? 'SYSTEM').slice(0, 50);
  }

  /** The file-level notes: hidden and unknown columns, a template value that is gone. */
  private fileNotes(match: HeaderMatch, defaults: CustomerImportDefaults): ImportProblem[] {
    return [
      ...match.hidden.map((column) =>
        wordedProblem({ severity: 'NOTE', code: Code.COLUMN_HIDDEN, column }),
      ),
      ...match.unknown.map((column) =>
        wordedProblem({ severity: 'NOTE', code: Code.COLUMN_UNKNOWN, column }),
      ),
      ...defaults.gone.map((key) =>
        wordedProblem({ severity: 'NOTE', code: Code.DEFAULT_GONE, field: key, column: templateHeaderOf(key) }),
      ),
    ];
  }

  private rowOf(outcome: RowCheckOutcome): CustomerImportRow {
    const { dto: _dto, looksSame: _looksSame, loyaltyExpiryTyped: _typed, ...row } = outcome;
    return row;
  }

  /** The template (rows null) or the problem file: the data sheet, How to fill, Lists. */
  private async writeWorkbook(
    ctx: ImportContext,
    problemRows: { lead: string[]; rows: RawCell[][] } | null,
  ): Promise<Buffer> {
    // User 05-12: the Loyalty block is always there (Addendum L §3 reversed); Regional before it.
    const visible = ctx.specs.filter((spec) => !spec.hidden);
    const listOf = (spec: ImportColumnSpec): string | null => {
      switch (spec.key) {
        case 'cusAreaId':
          return LIST.AREAS;
        case 'cusGroupId':
          return LIST.TYPES;
        case 'cusPriceLevelId':
          return LIST.LEVELS;
        case 'cusStateCode':
          return LIST.STATES;
        case 'cusGstType':
          return LIST.GST;
        default:
          return spec.kind === 'YESNO' ? LIST.YESNO : null;
      }
    };
    const columns: WorkbookColumn[] = visible.map((spec) => ({
      header: spec.header,
      shaded: spec.required,
      textFormat: spec.kind === 'DIGITS' || spec.kind === 'UPPER' || spec.key === LOYALTY_CARD_KEY,
      listName: listOf(spec),
    }));
    const howToRows = visible.map((spec) => {
      const entry = ctx.defaults.byKey.get(spec.key);
      const mustFill = spec.mustType ? 'Yes' : spec.required ? (entry ? 'Yes*' : 'Yes') : 'No';
      let blank: string;
      if (spec.key === LOYALTY_POINTS_KEY) {
        blank = 'No opening points.';
      } else if (spec.key === LOYALTY_EXPIRY_KEY) {
        blank = "The program's own rule, counted from the import day.";
      } else if (spec.key === LOYALTY_CARD_KEY) {
        blank = 'No card.';
      } else if (spec.key === 'cusName') {
        blank = 'Not allowed: the row is an error.';
      } else if (spec.key === 'cusGstType') {
        blank = 'Regular with a GSTIN, Unregistered without.';
      } else if (spec.key === 'cusStateCode') {
        blank = `From the GSTIN; Overseas = 96; else ${entry ? entry.display : 'an error (no default)'}.`;
      } else if (entry) {
        blank = `Blank = ${entry.display}`;
      } else {
        blank = spec.required ? 'An error: the default template has none.' : 'Left empty.';
      }
      const what =
        WHAT_TO_TYPE[spec.key] ??
        (isRegionalKey(spec.key) ? 'Text in any language, e.g. Tamil.' : (WHAT_BY_KIND[spec.kind] ?? ''));
      const limit = isLoyaltyKey(spec.key)
        ? ''
        : spec.exactLength
        ? ` Exactly ${spec.exactLength}.`
        : spec.maxLength && spec.kind === 'TEXT'
          ? ` Up to ${spec.maxLength} letters.`
          : '';
      return [spec.header, mustFill, `${what}${limit}`, blank];
    });
    // User 05-12: one line for the Regional block, when the card shows any of it.
    const regionalLines: string[][] = visible.some((spec) => isRegionalKey(spec.key))
      ? [
          ['', '', '', ''],
          ['Regional', '', 'The name and address in the regional language, as on the card\'s Regional tab.', ''],
        ]
      : [];
    // Addendum L: the programs the points go to, under the Loyalty lines (always, user 05-12).
    const loyaltyLines: string[][] = [];
    loyaltyLines.push(['', '', '', '']);
    if (ctx.loyalty.programs.length === 0) {
      loyaltyLines.push([
        'Loyalty',
        '',
        'No loyalty program is running at this branch: leave these 3 columns blank, or set one up in Loyalty Programs first.',
        '',
      ]);
    } else {
      loyaltyLines.push([
        'Loyalty',
        '',
        'Opening points go to the loyalty program the customer\'s bills would earn under (by Customer type). Programs running at this branch on ' +
          `${dmyText(ctx.loyalty.day)}:`,
        '',
      ]);
      for (const program of ctx.loyalty.programs) {
        loyaltyLines.push([
          '',
          '',
          `${program.name}: for ${coverageText(program)}; points expire ${expiryRuleText(program)}.`,
          '',
        ]);
      }
    }
    loyaltyLines.push([
      '',
      '',
      'A row with opening points or a loyalty card no gets Allow loyalty = Yes when that cell is blank; a row that says No there is an error.',
      '',
    ]);
    return writeImportWorkbook({
      sheetName: CUSTOMER_IMPORT_SHEET,
      columns,
      howTo: {
        sheetName: 'How to fill',
        headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
        rows: [
          ...howToRows,
          ['', '', 'Yes* = the default template fills a blank cell.', ''],
          ...regionalLines,
          ...loyaltyLines,
        ],
      },
      lists: {
        sheetName: 'Lists',
        lists: [
          { name: LIST.AREAS, values: ctx.masters.areas.map((a) => a.name) },
          { name: LIST.TYPES, values: ctx.masters.groups.map((g) => g.name) },
          { name: LIST.LEVELS, values: ctx.masters.priceLevels.map((p) => p.name) },
          { name: LIST.STATES, values: ctx.masters.states.filter((s) => s.active).map((s) => s.name) },
          { name: LIST.GST, values: GST_TYPE_WORDS },
          { name: LIST.YESNO, values: ['Yes', 'No'] },
        ],
      },
      ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
    });
  }
}
