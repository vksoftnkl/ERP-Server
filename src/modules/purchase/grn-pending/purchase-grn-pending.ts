import { Controller, Get, Injectable, Query, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsUUID } from 'class-validator';
import { Prisma } from '@prisma/client';
import { API_VERSION } from 'src/common/constants/api-version';
import { assertMenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { resolveRoleLedger } from 'src/modules/accountsModule/ledgerRole/ledger-map.helper';
import { countedLegsSql, openingSetSql } from 'src/modules/reports/common/voucher-books.sql';
import { accYearOf } from 'src/modules/sales/posting/sales-doc.utils';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { PgService } from 'src/database/pg/pg.service';
import { PUR, purNotFound, purRefuse, purRefuseWith } from '../common/purchase.errors';
import { unknownSupplierId } from '../common/purchase-unknown-supplier';

/**
 * Pending GRNs (menu 310) — the server half that is not a grid (purchase/mockup-grn-pending-v3-2026-12-02.md §4.3 S-G,
 * PG-09). The desk's lists are the registered grids 232 (lines) / 233 (suppliers) / 234 (item-wise); this file answers
 * the GRNI books button:
 *
 *   GET /purchase/grn-pending/books   the GRNI ledger's balance as on TODAY (as the Ledger Statement: the opening set +
 *                                     the legs of POSTED and CANCELLED vouchers dated ≤ today, at the branch) against the
 *                                     open list's total: grid 232's own rows — every godown, GRN date ≤ today, open now.
 *                                     Review S4: the list cannot be read back to an earlier day, so asOn ≠ today is
 *                                     refused (422 PUR_GRNI_BOOKS_TODAY_ONLY). Grid 232 runs on the read-only pool (N5).
 *
 * ONE formula (plan §4.2): the open value of a line lives in grid 232's SQL only — the bill's `grniOpen`
 * (purchase-invoice.service.ts grnFacts): provisional value − taxable value of posted returns + value of posted Shortage
 * Receipts on its (first) challan-short row. This route runs that stored SQL with bound tokens and sums it; it never
 * restates the formula.
 *
 * Right: View on menu 310 (403 PUR_RIGHT_VIEW). 422 PUR_GRNI_LEDGER_MISSING when no ledger is mapped to GRNI.
 */
export const GRN_PENDING_MENU_ID = 310;
/** MAIN LIST - PENDING GRN LINES — the master of the open-line formula (migration 20261202130000_grn_pending). */
export const GRN_PENDING_LINES_GRID_ID = 232;

export class GrnPendingBooksQueryDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiPropertyOptional({ description: 'Today only (YYYY-MM-DD, the server date): the open list is the lines as they stand now, so another date is refused 422 PUR_GRNI_BOOKS_TODAY_ONLY (params.today). Omit = today.', example: '2026-12-02' })
  @IsOptional() @IsDateString() asOn?: string;
}

export interface GrnPendingTotals { grnCount: number; lineCount: number; openValue: Prisma.Decimal }

/** Grid 232's tokens for the books' list: this branch, every godown, no From, To = asOn, the company's placeholder (lower case, '' = none). */
export function books232Params(a: { companyId: string; branchId: string; asOn: string; placeholderId: string | null }): Record<string, string> {
  return { icompany_id: a.companyId.toLowerCase(), ibranch_id: a.branchId.toLowerCase(), igodown_id: '', ifrom_date: '', ito_date: a.asOn.slice(0, 10),
           iunknown_supplier_id: (a.placeholderId ?? '').toLowerCase() };
}

/** Runs one bound statement and returns its rows — the read-only pool in the service (PgService.queryReadOnly, as the grid runner). */
export type ReadOnlyRunner = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

/** Σ over grid 232's own rows (its SQL, bound): GRNs, lines, open value. `boundSql` / `params` from bindGridParams. */
export async function sumGrid232(run: ReadOnlyRunner, boundSql: string, params: unknown[]): Promise<GrnPendingTotals> {
  const [r] = await run(
    `SELECT count(DISTINCT g232.grn_id)::bigint AS grns, count(*)::bigint AS lines, COALESCE(sum(g232.open_value), 0) AS value FROM (${boundSql}) AS g232`, params);
  return { grnCount: Number(r?.grns ?? 0), lineCount: Number(r?.lines ?? 0), openValue: new Prisma.Decimal((r?.value as Prisma.Decimal.Value | null | undefined) ?? 0) };
}

/** The books vs the list, as the answer carries them: GRNI is a credit balance, so the list compares with the books' CR side. */
export function grniAgreement(signedBooks: Prisma.Decimal.Value, list: Prisma.Decimal) {
  const books = new Prisma.Decimal(signedBooks).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const booksCr = books.negated();
  const difference = booksCr.minus(list.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP));
  return {
    booksAmount: books.abs().toFixed(2),
    booksSide: (books.isNegative() ? 'CR' : 'DR') as 'CR' | 'DR',
    listAmount: list.toFixed(2),
    difference: difference.toFixed(2),
    agrees: difference.isZero(),
  };
}

@Injectable()
export class PurchaseGrnPendingService {
  constructor(private readonly prisma: PrismaService, private readonly grids: ConfiguredGridSqlService, private readonly pg: PgService) {}

  /** Grid 232's stored SQL, checked as /configured-grid-sql/run checks it. Not installed yet → 404 GRID_RUN_GRID_NOT_FOUND. */
  private async grid232Sql(): Promise<string> {
    const [candidate] = await this.grids.loadCandidates({ tableName: '', fixedGridId: BigInt(GRN_PENDING_LINES_GRID_ID), applyTableNameFilter: false });
    if (!candidate?.gridSql) purNotFound(`Grid ${GRN_PENDING_LINES_GRID_ID} (Pending GRN lines) is not installed — run migration 20261202130000_grn_pending.`, 'GRID_RUN_GRID_NOT_FOUND', 'gridId');
    const validation = this.grids.validateBaseSql({ sql: candidate.gridSql, tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '' });
    if (!validation.isValid) purRefuse(`Grid ${GRN_PENDING_LINES_GRID_ID}: ${validation.message}`, 'GRID_RUN_SQL_INVALID', 'gridId');
    return validation.normalizedSql;
  }

  async books(q: GrnPendingBooksQueryDto) {
    const ledger = await resolveRoleLedger(this.prisma, { role: 'GRNI' }, { companyId: q.companyId, branchId: q.branchId, where: 'grn-pending books' });
    if (!ledger) {
      purRefuse('No ledger is set for GRNI (Goods Received Not Invoiced) — set it in Ledger Mapping (menu 250).', PUR.GRNI_LEDGER_MISSING, 'companyId');
    }
    // review S4: the open list is the lines as they stand NOW, so the books are compared as on today only (server date, IST)
    const [t] = await this.prisma.$queryRaw<{ d: string }[]>`SELECT to_char(current_date, 'YYYY-MM-DD') AS d`;
    const asOn = t.d;
    if (q.asOn && q.asOn.slice(0, 10) !== asOn) {
      purRefuseWith(`The GRNI books are compared as on today (${asOn}) only — the open list cannot be read back to ${q.asOn.slice(0, 10)}.`,
                    PUR.GRNI_BOOKS_TODAY_ONLY, 'asOn', { today: asOn });
    }
    // the list = grid 232 itself (one formula: the screen, the print and this button), every godown, GRN date ≤ today,
    // run on the read-only pool as the grid runner runs it (review N5)
    const bound = this.grids.bindGridParams(await this.grid232Sql(), books232Params({ companyId: q.companyId, branchId: q.branchId, asOn,
                                                                                         placeholderId: await unknownSupplierId(this.prisma, q.companyId, q.branchId) }));
    const list = await sumGrid232(async (text, params) => (await this.pg.queryReadOnly(text, params)).rows, bound.sql, bound.params);
    const signed = await this.prisma.$transaction(async (tx) => {
      // a raw report: a generic plan would turn the optional-branch predicates slow after a few runs
      await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
      const scope = { companyId: q.companyId, accYear: accYearOf(asOn), branchId: q.branchId };
      const ledgers = { ledgerId: ledger.ledgerId };
      const [b] = await tx.$queryRaw<{ signed: Prisma.Decimal | null }[]>`
        SELECT COALESCE((SELECT SUM(o.amt) FROM (${openingSetSql(scope, ledgers)}) o), 0)
             + COALESCE((SELECT SUM(l.av_signed_amount) FROM (${countedLegsSql(scope, { upTo: asOn, ledgers })}) l), 0) AS signed`;
      return b?.signed ?? new Prisma.Decimal(0);
    }, { timeout: 30000, maxWait: 10000 });
    const fig = grniAgreement(signed, list.openValue);
    return { asOn, ledgerId: ledger.ledgerId, ledgerName: ledger.ledgerName, ...fig, grnCount: list.grnCount, lineCount: list.lineCount };
  }
}

@ApiTags('Purchase — Pending GRNs')
@ApiBearerAuth()
@Controller('purchase/grn-pending')
export class PurchaseGrnPendingController {
  constructor(private readonly service: PurchaseGrnPendingService, private readonly prisma: PrismaService, private readonly ctx: RequestContextService) {}

  @Get('books') @Version(API_VERSION)
  @ApiOperation({ summary: 'Pending GRNs (menu 310) — the GRNI books figure vs the open list. View on menu 310 (403 PUR_RIGHT_VIEW).',
    description: 'data: { asOn (= today), ledgerId, ledgerName, booksAmount, booksSide (CR / DR), listAmount, difference (books CR − list), agrees, grnCount, lineCount }. '
      + 'Books = the GRNI ledger as the Ledger Statement reads it at the branch (opening set + POSTED / CANCELLED legs dated ≤ today). '
      + 'List = Σ grid 232 (its own SQL, read-only pool) for the branch: every godown, GRN date ≤ today, open as the lines stand now (no posted bill names the line; qty above 0; open value = provisional − posted returns + posted Shortage Receipts). '
      + '422 PUR_GRNI_BOOKS_TODAY_ONLY (field asOn, params.today) for any other asOn. '
      + '404 GRID_RUN_GRID_NOT_FOUND while grid 232 is not installed. '
      + '422 PUR_GRNI_LEDGER_MISSING when no ledger is mapped to GRNI.' })
  async books(@Query() q: GrnPendingBooksQueryDto) {
    await assertMenuRight(this.prisma, { userId: this.ctx.getUserId(), menuId: GRN_PENDING_MENU_ID, right: 'view', codePrefix: 'PUR', action: 'see Pending GRNs' });
    const data = await this.service.books(q);
    return { success: true, message: `GRNI ${data.booksAmount} ${data.booksSide} as on ${data.asOn}`, data };
  }
}
