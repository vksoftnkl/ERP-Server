"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LedgerStatementService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const loose_search_1 = require("../../../common/search/loose-search");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const rights_1 = require("../../../common/posting/rights");
const voucher_books_sql_1 = require("../common/voucher-books.sql");
const party_outstanding_ageing_1 = require("../party-outstanding/party-outstanding.ageing");
const party_outstanding_sql_1 = require("../party-outstanding/party-outstanding.sql");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const ledger_statement_items_sql_1 = require("./ledger-statement.items.sql");
const ledger_statement_types_1 = require("./types/ledger-statement.types");
const STATEMENT_MENU_ID = 258;
const MONTHLY_MENU_ID = 144;
const EXPORT_ROW_CAP = 20_000;
const DEFAULT_PAGE_SIZE = 200;
const DEFAULT_PICK_LIMIT = 30;
const ZERO = new client_1.Prisma.Decimal(0);
const INT4_MAX = 2_147_483_647;
const RATES_HIDDEN_NO_PURCHASE_VIEW = 'NO_PURCHASE_VIEW';
const VOUCHER_TYPE_UNKNOWN_MESSAGE = 'One of the voucher types picked is not known. Open More filters (F8) and pick the types again.';
let LedgerStatementService = class LedgerStatementService {
    prisma;
    requestContext;
    constructor(prisma, requestContext) {
        this.prisma = prisma;
        this.requestContext = requestContext;
    }
    async ledgers(q) {
        await this.assertMenuRight();
        if (q.around)
            return { items: [], neighbours: await this.neighboursOf(q) };
        let balanceYear = null;
        if (q.withBalance === true) {
            if (!q.accYear) {
                refuse(ledger_statement_types_1.LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN, 'accYear', 'Balances need the year: send accYear with withBalance=true.');
            }
            const fy = await this.fiscalYear(q.companyId, q.accYear);
            const fyEnd = (0, voucher_books_sql_1.isoDate)(fy.fy_end_date);
            const today = (0, party_outstanding_ageing_1.istToday)();
            balanceYear = { accYear: q.accYear, upTo: today < fyEnd ? today : fyEnd };
        }
        const rows = await this.prisma.$queryRaw `
      SELECT l.led_id, l.led_name, l.led_group_id, g.acc_group_name, l.led_is_bill_by_bill,
             l.led_company_id, l.led_is_deleted, c.cus_code, am.arm_name,
             l.led_phone1, l.led_whatsapp_no
        FROM accounts.acc_ledger_master l
        LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
        LEFT JOIN sales.customers c ON c.cus_id = l.led_id
        LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
       WHERE (l.led_is_deleted = false OR ${q.includeDeleted === true})
         AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)
         AND (${q.groupId ?? null}::uuid IS NULL OR l.led_group_id = ${q.groupId ?? null}::uuid)
         AND ${(0, loose_search_1.looseSearchSql)(['l.led_name', 'l.led_alias', 'l.led_short', 'l.led_gstin_no', 'l.led_phone1', 'c.cus_code'], q.search)}
       ORDER BY l.led_name, l.led_id
       LIMIT ${q.limit ?? DEFAULT_PICK_LIMIT}`;
        const balances = balanceYear && rows.length > 0
            ? await this.balancesOf(q.companyId, balanceYear, rows.map((r) => r.led_id))
            : null;
        return {
            items: rows.map((r) => ({
                ledgerId: r.led_id,
                name: r.led_name,
                groupId: r.led_group_id,
                groupName: r.acc_group_name,
                isBillByBill: r.led_is_bill_by_bill === true,
                isShared: r.led_company_id === null,
                isDeleted: r.led_is_deleted === true,
                code: trimmed(r.cus_code),
                area: trimmed(r.arm_name),
                mobile: trimmed(r.led_phone1) ?? trimmed(r.led_whatsapp_no),
                ...(balances ? { balance: (0, voucher_books_sql_1.sided)(balances.get(r.led_id) ?? ZERO) } : {}),
            })),
        };
    }
    async neighboursOf(q) {
        const include = q.includeDeleted === true;
        const anchor = await this.prisma.$queryRaw `
      SELECT l.led_name, l.led_group_id FROM accounts.acc_ledger_master l
       WHERE l.led_id = ${q.around}::uuid
         AND (l.led_is_deleted = false OR ${include})
         AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)`;
        if (anchor.length === 0)
            return { prev: null, next: null };
        const groupId = q.groupId ?? anchor[0].led_group_id;
        const [prev, next] = await Promise.all([
            this.prisma.$queryRaw `
        SELECT l.led_id, l.led_name FROM accounts.acc_ledger_master l
         WHERE (l.led_is_deleted = false OR ${include})
           AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)
           AND l.led_group_id IS NOT DISTINCT FROM ${groupId}::uuid
           AND (l.led_name, l.led_id) < (${anchor[0].led_name}, ${q.around}::uuid)
         ORDER BY l.led_name DESC, l.led_id DESC LIMIT 1`,
            this.prisma.$queryRaw `
        SELECT l.led_id, l.led_name FROM accounts.acc_ledger_master l
         WHERE (l.led_is_deleted = false OR ${include})
           AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)
           AND l.led_group_id IS NOT DISTINCT FROM ${groupId}::uuid
           AND (l.led_name, l.led_id) > (${anchor[0].led_name}, ${q.around}::uuid)
         ORDER BY l.led_name, l.led_id LIMIT 1`,
        ]);
        const one = (r) => (r[0] ? { ledgerId: r[0].led_id, name: r[0].led_name } : null);
        return { prev: one(prev), next: one(next) };
    }
    async balancesOf(companyId, year, ledgerIds) {
        const books = { companyId, accYear: year.accYear, branchId: null };
        const ledgers = { ledgerIds };
        const rows = await this.prisma.$queryRaw `
      WITH op AS (${(0, voucher_books_sql_1.openingSetSql)(books, ledgers)}),
      lg AS (SELECT x.av_ledger_id AS ledger_id, SUM(x.av_signed_amount) AS amt
               FROM (${(0, voucher_books_sql_1.countedLegsSql)(books, { upTo: year.upTo, ledgers })}) x
              GROUP BY x.av_ledger_id)
      SELECT ids.id AS ledger_id, COALESCE(op.amt, 0) + COALESCE(lg.amt, 0) AS bal
        FROM unnest(${ledgerIds}::uuid[]) AS ids(id)
        LEFT JOIN op ON op.ledger_id = ids.id
        LEFT JOIN lg ON lg.ledger_id = ids.id`;
        return new Map(rows.map((r) => [r.ledger_id, new client_1.Prisma.Decimal(r.bal)]));
    }
    async header(q) {
        await this.assertMenuRight();
        const scope = await this.resolveScope(q);
        this.assertRange(scope, q.fromDate, q.toDate);
        const [card, stats] = await Promise.all([
            this.ledgerCard(scope),
            this.periodStats(scope, q.fromDate, q.toDate),
        ]);
        const { facts } = card;
        const closing = stats.closing;
        const bills = facts.isBillByBill
            ? await this.pendingBills(scope, q.toDate, this.billsSide(card, closing), closing)
            : null;
        return {
            ledger: facts,
            period: stats.summary,
            closingPctOfLimit: pctOfLimit(closing, facts.creditLimit),
            bills,
            typesInPeriod: stats.types,
        };
    }
    async vouchers(q) {
        await this.assertMenuRight();
        const scope = await this.resolveScope(q);
        this.assertRange(scope, q.fromDate, q.toDate);
        const typeIds = await this.voucherTypeFilter(q.voucherTypeIds);
        const page = q.page ?? 1;
        const pageSize = q.pageSize ?? DEFAULT_PAGE_SIZE;
        const includeCancelled = q.includeCancelled ?? true;
        const [totals, core] = await Promise.all([
            this.totals(scope, q.fromDate, q.toDate),
            this.coreRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds, {
                limit: pageSize,
                offset: (page - 1) * pageSize,
            }),
        ]);
        const rows = await this.decorate(scope, core, {
            withBillRefs: q.withBillRefs ?? true,
            withLegs: q.withLegs ?? false,
        });
        const counts = core.length > 0
            ? countsOf(core[0])
            : await this.countRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds);
        const { broughtForward, carriedForward } = this.forwards(core, totals, page > 1);
        return {
            broughtForward,
            rows,
            carriedForward,
            page: { page, pageSize, totalRows: counts.shown },
            hiddenRows: counts.all - counts.shown,
            shownTotals: shownTotalsOf(counts),
        };
    }
    async voucherLegs(q) {
        await this.assertMenuRight();
        const [header] = await this.prisma.$queryRaw `
      SELECT avh_voucher_refno AS refno, avh_voucher_date AS vdate, avh_voucher_status AS status,
             t.vchr_type_name AS type_name, t.vchr_type_short AS type_short, b.br_name AS branch_name,
             avh_created_by AS created_by, u.usr_login_name AS created_by_name,
             to_char(avh_created_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS created_at,
             avh_remarks AS remarks, avh_usr_refno AS usr_refno,
             avh_src_doc_type AS src_doc_type, avh_src_doc_id AS src_doc_id
        FROM accounts.acc_voucher_header
        LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = avh_voucher_type_id
        LEFT JOIN public.branch_master b ON b.br_id = avh_branch_id
        ${(0, voucher_books_sql_1.createdByJoinSql)('avh_created_by', 'u')}
       WHERE avh_voucher_id = ${q.voucherId}::uuid AND avh_acc_year = ${q.accYear}::char(9)
         AND avh_company_id = ${q.companyId}::uuid AND avh_is_deleted = false`;
        if (!header) {
            (0, module_service_utils_1.throwAccountsNotFound)('Voucher not found', 'voucherId', `No voucher ${q.voucherId} in ${q.accYear} for this company`, ledger_statement_types_1.LEDGER_STATEMENT_ERROR.VOUCHER_NOT_FOUND);
        }
        const itemsSql = (0, ledger_statement_items_sql_1.itemLinesSql)(header.src_doc_type ?? null, header.src_doc_id ?? null, q.accYear);
        const purchaseSide = !!header.src_doc_type && ledger_statement_items_sql_1.PURCHASE_SIDE_DOC_TYPES.has(header.src_doc_type);
        const [legs, items, raised, settles, ratesVisible] = await Promise.all([
            this.legsOf([{ vid: q.voucherId, vyr: q.accYear }]),
            itemsSql ? this.prisma.$queryRaw(itemsSql) : Promise.resolve([]),
            this.prisma.$queryRaw((0, ledger_statement_items_sql_1.raisedBillsSql)(q.voucherId, q.accYear, q.ledgerId)),
            this.prisma.$queryRaw((0, ledger_statement_items_sql_1.voucherSettlesSql)(q.voucherId, q.accYear, q.ledgerId)),
            purchaseSide ? this.canViewPurchaseEntry() : Promise.resolve(true),
        ]);
        const ratesHidden = !ratesVisible;
        if (!legs.some((leg) => leg.ledger_id === q.ledgerId)) {
            (0, module_service_utils_1.throwAccountsNotFound)('Voucher not found', 'voucherId', `Voucher ${q.voucherId} has no leg on ledger ${q.ledgerId}`, ledger_statement_types_1.LEDGER_STATEMENT_ERROR.VOUCHER_NOT_FOUND);
        }
        const mine = raised.find((r) => r.is_this_ledger === true) ?? null;
        const settledBy = mine
            ? await this.prisma.$queryRaw((0, ledger_statement_items_sql_1.billSettledBySql)(mine.abl_id, mine.abl_acc_year))
            : [];
        const head = {
            typeName: header.type_name ?? null,
            typeShort: header.type_short ?? null,
            status: header.status,
            branchName: header.branch_name ?? null,
            createdBy: header.created_by_name ?? header.created_by ?? null,
            createdAt: header.created_at ?? null,
            narration: trimmed(header.remarks) ?? trimmed(header.usr_refno),
            dueDate: raised[0]?.due_date ? (0, voucher_books_sql_1.isoDate)(raised[0].due_date) : null,
        };
        return {
            voucherId: q.voucherId,
            accYear: q.accYear,
            voucherNo: header.refno,
            date: (0, voucher_books_sql_1.isoDate)(header.vdate),
            status: header.status,
            legs: legs.map((leg) => toLeg(leg, q.ledgerId)),
            head,
            items: items.map((line) => ({
                lineNo: line.line_no,
                itemName: line.item_name,
                qty: new client_1.Prisma.Decimal(line.qty ?? 0).toFixed(3),
                unit: line.unit,
                rate: ratesHidden ? null : (0, voucher_books_sql_1.money)(line.rate),
                amount: ratesHidden ? null : (0, voucher_books_sql_1.money)(line.amount),
            })),
            ratesHidden,
            ratesHiddenReason: ratesHidden ? RATES_HIDDEN_NO_PURCHASE_VIEW : null,
            bill: mine ? raisedBill(mine, settledBy) : null,
            settles: settles.map((r) => ({
                billNo: r.bill_no,
                billDate: r.bill_date ? (0, voucher_books_sql_1.isoDate)(r.bill_date) : null,
                amount: (0, voucher_books_sql_1.money)(r.amt),
            })),
        };
    }
    async daily(q) {
        await this.assertMenuRight();
        const scope = await this.resolveScope(q);
        this.assertRange(scope, q.fromDate, q.toDate);
        const [totals, days] = await Promise.all([
            this.totals(scope, q.fromDate, q.toDate),
            this.prisma.$queryRaw `
        WITH legs AS (${this.legsSql(scope, q.toDate)}),
        op AS (${this.openingSql(scope)}),
        before AS (SELECT COALESCE(SUM(av_signed_amount), 0) AS amt
                     FROM legs WHERE av_voucher_date < ${q.fromDate}::date),
        d AS (SELECT av_voucher_date AS d,
                     COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
                     COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
                     SUM(av_signed_amount) AS net,
                     COUNT(DISTINCT (av_voucher_id, av_acc_year)) AS n
                FROM legs WHERE av_voucher_date >= ${q.fromDate}::date
               GROUP BY av_voucher_date)
        SELECT d.d, d.dr, d.cr, d.n,
               (SELECT amt FROM op) + (SELECT amt FROM before)
               + SUM(d.net) OVER (ORDER BY d.d ROWS UNBOUNDED PRECEDING) AS closing
          FROM d ORDER BY d.d`,
        ]);
        return {
            opening: (0, voucher_books_sql_1.sided)(totals.openingAtFrom),
            days: days.map((day) => ({
                date: (0, voucher_books_sql_1.isoDate)(day.d),
                debit: (0, voucher_books_sql_1.money)(day.dr),
                credit: (0, voucher_books_sql_1.money)(day.cr),
                vouchers: Number(day.n),
                closing: (0, voucher_books_sql_1.sided)(day.closing),
            })),
            closing: (0, voucher_books_sql_1.sided)(totals.closing),
        };
    }
    async monthly(q) {
        await this.assertMenuRight();
        const scope = await this.resolveScope(q);
        const range = q.fromDate !== undefined && q.toDate !== undefined ? { from: q.fromDate, to: q.toDate } : null;
        if (range) {
            this.assertRange(scope, range.from, range.to);
        }
        const typeIds = await this.voucherTypeFilter(q.voucherTypeIds);
        const ranged = range !== null;
        const from = range?.from ?? scope.fyBegin;
        const to = range?.to ?? scope.fyEnd;
        const includeCancelled = q.includeCancelled ?? true;
        const [opening, months] = await Promise.all([
            this.openingOf(scope),
            ranged
                ? this.prisma.$queryRaw `
            WITH legs AS (${this.legsSql(scope, to)})
            SELECT CASE WHEN av_voucher_date < ${from}::date THEN 'before'
                        ELSE to_char(av_voucher_date, 'YYYY-MM') END AS mon,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
                   COALESCE(SUM(av_signed_amount), 0) AS net
              FROM legs GROUP BY 1`
                : this.prisma.$queryRaw `
            WITH legs AS (${this.legsSql(scope, scope.fyEnd)})
            SELECT to_char(av_voucher_date, 'YYYY-MM') AS mon,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
                   COALESCE(SUM(av_signed_amount), 0) AS net
              FROM legs GROUP BY 1`,
        ]);
        const shown = typeIds !== null || !includeCancelled
            ? await this.prisma.$queryRaw `
            WITH ${this.kindCtes(scope, from, to)}
            SELECT to_char(k.vdate, 'YYYY-MM') AS mon, COALESCE(SUM(k.dr), 0) AS dr,
                   COALESCE(SUM(k.cr), 0) AS cr
              FROM k
             WHERE ${typeMatch('k.ftype_id', typeIds)}
               AND (${includeCancelled}::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside))
             GROUP BY 1`
            : null;
        const shownBy = shown ? new Map(shown.map((s) => [s.mon, s])) : null;
        const byMonth = new Map(months.map((m) => [m.mon, m]));
        const thisMonth = (0, party_outstanding_ageing_1.istToday)().slice(0, 7);
        let running = opening.amount.plus(byMonth.get('before')?.net ?? ZERO);
        const openingAtFrom = running;
        const rows = monthsBetween(from, to).map((mon) => {
            const m = byMonth.get(mon);
            const figures = shownBy ? shownBy.get(mon) : m;
            running = running.plus(m?.net ?? ZERO);
            return {
                month: mon,
                debit: (0, voucher_books_sql_1.money)(figures?.dr ?? ZERO),
                credit: (0, voucher_books_sql_1.money)(figures?.cr ?? ZERO),
                closing: (0, voucher_books_sql_1.sided)(running),
                isFuture: mon > thisMonth,
            };
        });
        return { opening: (0, voucher_books_sql_1.sided)(openingAtFrom), months: rows, closing: (0, voucher_books_sql_1.sided)(running) };
    }
    async export(q) {
        await this.assertMenuRight();
        const scope = await this.resolveScope(q);
        this.assertRange(scope, q.fromDate, q.toDate);
        const typeIds = await this.voucherTypeFilter(q.voucherTypeIds);
        const includeCancelled = q.includeCancelled ?? true;
        const core = await this.coreRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds, {
            limit: EXPORT_ROW_CAP + 1,
            offset: 0,
        });
        if (core.length > EXPORT_ROW_CAP) {
            const count = Number(core[0].total_rows);
            (0, module_service_utils_1.throwUnprocessable)('Range too large', [
                {
                    field: 'fromDate',
                    code: ledger_statement_types_1.LEDGER_STATEMENT_ERROR.RANGE_TOO_LARGE,
                    count,
                    message: `${count} vouchers in this range — the export stops at ${EXPORT_ROW_CAP}. Narrow the dates.`,
                },
            ]);
        }
        const [card, stats, totals, rows, counts] = await Promise.all([
            this.ledgerCard(scope),
            this.periodStats(scope, q.fromDate, q.toDate),
            this.totals(scope, q.fromDate, q.toDate),
            this.decorate(scope, core, {
                withBillRefs: q.withBillRefs ?? true,
                withLegs: q.withLegs ?? false,
            }),
            core.length > 0
                ? Promise.resolve(countsOf(core[0]))
                : this.countRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds),
        ]);
        return {
            ledger: card.facts,
            period: stats.summary,
            ...this.forwards(core, totals, false),
            rows,
            totalRows: core.length,
            hiddenRows: counts.all - counts.shown,
            shownTotals: shownTotalsOf(counts),
        };
    }
    async assertMenuRight() {
        const userId = this.requestContext.getUserId();
        const rows = isUuid(userId)
            ? await this.prisma.$queryRaw `
          SELECT true AS ok FROM public.user_menus
           WHERE um_user_id = ${userId}::uuid
             AND um_menu_id IN (${STATEMENT_MENU_ID}::int, ${MONTHLY_MENU_ID}::int)
             AND um_can_view = true AND um_is_deleted = false
           LIMIT 1`
            : [];
        if (rows.length === 0) {
            (0, module_service_utils_1.throwAccountsForbidden)('No access to the Ledger Statement', [
                {
                    field: 'menu',
                    code: ledger_statement_types_1.LEDGER_STATEMENT_ERROR.NO_MENU_RIGHT,
                    message: `This user may not view menu ${STATEMENT_MENU_ID} (Ledger Statement) or ${MONTHLY_MENU_ID} (Ledger Monthly Summary).`,
                },
            ]);
        }
    }
    async canViewPurchaseEntry() {
        const userId = this.requestContext.getUserId();
        if (!isUuid(userId)) {
            return false;
        }
        const rights = await (0, rights_1.loadRights)(this.prisma, userId, ledger_statement_items_sql_1.PURCHASE_ENTRY_MENU_ID);
        return rights.view;
    }
    async fiscalYear(companyId, accYear) {
        const [fy] = await this.prisma.$queryRaw `
      SELECT fy_begin_date, fy_end_date, fy_books_begin_date
        FROM public.fiscal_years
       WHERE comp_id = ${companyId}::uuid AND fy_year_name = ${accYear}::char(9)
         AND is_deleted = false
       LIMIT 1`;
        if (!fy) {
            refuse(ledger_statement_types_1.LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN, 'accYear', `No fiscal year ${accYear} for this company.`);
        }
        return fy;
    }
    async resolveScope(q) {
        const fy = await this.fiscalYear(q.companyId, q.accYear);
        const [led] = await this.prisma.$queryRaw `
      SELECT led_company_id FROM accounts.acc_ledger_master
       WHERE led_id = ${q.ledgerId}::uuid`;
        if (!led) {
            (0, module_service_utils_1.throwAccountsNotFound)('Ledger not found', 'ledgerId', `No live ledger ${q.ledgerId}`, ledger_statement_types_1.LEDGER_STATEMENT_ERROR.LEDGER_NOT_FOUND);
        }
        if (led.led_company_id !== null && led.led_company_id !== q.companyId) {
            refuse(ledger_statement_types_1.LEDGER_STATEMENT_ERROR.LEDGER_NOT_IN_COMPANY, 'ledgerId', 'This ledger belongs to another company.');
        }
        if (q.branchId) {
            const [br] = await this.prisma.$queryRaw `
        SELECT br_comp_id FROM public.branch_master WHERE br_id = ${q.branchId}::uuid`;
            if (!br || br.br_comp_id !== q.companyId) {
                refuse(ledger_statement_types_1.LEDGER_STATEMENT_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch does not belong to the company.');
            }
        }
        const fyBegin = (0, voucher_books_sql_1.isoDate)(fy.fy_begin_date);
        const books = fy.fy_books_begin_date ? (0, voucher_books_sql_1.isoDate)(fy.fy_books_begin_date) : fyBegin;
        return {
            companyId: q.companyId,
            accYear: q.accYear,
            branchId: q.branchId ?? null,
            ledgerId: q.ledgerId,
            yearBegin: books > fyBegin ? books : fyBegin,
            fyBegin,
            fyEnd: (0, voucher_books_sql_1.isoDate)(fy.fy_end_date),
        };
    }
    async voucherTypeFilter(raw) {
        if (raw === undefined || raw === null || raw.trim() === '') {
            return null;
        }
        const ids = [...new Set(raw.split(',').map((part) => Number(part)))];
        const bindable = ids.every((id) => Number.isSafeInteger(id) && id >= 0 && id <= INT4_MAX);
        const known = bindable
            ? await this.prisma.$queryRaw `
          SELECT vchr_type_id AS id FROM accounts.acc_voucher_types
           WHERE vchr_type_id = ANY(${ids}::int[])`
            : [];
        if (!bindable || known.length !== ids.length) {
            (0, module_service_utils_1.throwUnprocessable)('Voucher type not known', [
                {
                    field: 'voucherTypeIds',
                    code: ledger_statement_types_1.LEDGER_STATEMENT_ERROR.VOUCHER_TYPE_UNKNOWN,
                    message: VOUCHER_TYPE_UNKNOWN_MESSAGE,
                },
            ]);
        }
        return ids;
    }
    assertRange(scope, from, to) {
        if (from > to) {
            refuse(ledger_statement_types_1.LEDGER_STATEMENT_ERROR.RANGE_REVERSED, 'fromDate', `${from} is after ${to}.`);
        }
        if (from < scope.fyBegin || to > scope.fyEnd) {
            refuse(ledger_statement_types_1.LEDGER_STATEMENT_ERROR.RANGE_OUTSIDE_YEAR, from < scope.fyBegin ? 'fromDate' : 'toDate', `${scope.accYear} runs ${scope.fyBegin} to ${scope.fyEnd}; ${from} – ${to} is outside it.`);
        }
    }
    legsSql(scope, upTo) {
        return (0, voucher_books_sql_1.countedLegsSql)(scope, { upTo, ledgers: { ledgerId: scope.ledgerId } });
    }
    openingSql(scope) {
        return client_1.Prisma.sql `
      SELECT COALESCE(SUM(x.amt), 0) AS amt
        FROM (${(0, voucher_books_sql_1.openingSetSql)(scope, { ledgerId: scope.ledgerId })}) x`;
    }
    async openingOf(scope) {
        const [row] = await this.prisma.$queryRaw `
      SELECT COALESCE(SUM(CASE o.op_dr_cr WHEN 'D' THEN o.op_amount ELSE -o.op_amount END)
                        FILTER (WHERE ${scope.branchId}::uuid IS NULL
                                   OR o.op_branch_id = ${scope.branchId}::uuid), 0) AS amt,
             COUNT(*) FILTER (WHERE o.op_branch_id = ${scope.branchId}::uuid) AS branch_rows,
             COUNT(*) FILTER (WHERE o.op_branch_id IS NULL AND o.op_amount <> 0) AS company_rows
        FROM accounts.acc_opening_balance o
       WHERE o.op_company_id = ${scope.companyId}::uuid
         AND o.op_ledger_id  = ${scope.ledgerId}::uuid
         AND o.op_acc_year   = ${scope.accYear}::char(9)
         AND o.op_is_deleted = false`;
        const note = scope.branchId && Number(row.branch_rows) === 0 && Number(row.company_rows) > 0
            ? 'COMPANY_LEVEL_ONLY'
            : null;
        return { amount: new client_1.Prisma.Decimal(row.amt), note };
    }
    async totals(scope, from, to) {
        const [row] = await this.prisma.$queryRaw `
      WITH legs AS (${this.legsSql(scope, to)}),
      op AS (${this.openingSql(scope)})
      SELECT (SELECT amt FROM op) AS op,
             COALESCE(SUM(av_signed_amount) FILTER (WHERE av_voucher_date < ${from}::date), 0) AS before,
             COALESCE(SUM(av_amount) FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'DR'), 0) AS dr,
             COALESCE(SUM(av_amount) FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'CR'), 0) AS cr,
             COUNT(DISTINCT (av_voucher_id, av_acc_year))
               FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'DR') AS dr_n,
             COUNT(DISTINCT (av_voucher_id, av_acc_year))
               FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'CR') AS cr_n
        FROM legs`;
        const openingAtFrom = new client_1.Prisma.Decimal(row.op).plus(row.before);
        const dr = new client_1.Prisma.Decimal(row.dr);
        const cr = new client_1.Prisma.Decimal(row.cr);
        return {
            openingAtFrom,
            closing: openingAtFrom.plus(dr).minus(cr),
            dr,
            cr,
            drVouchers: Number(row.dr_n),
            crVouchers: Number(row.cr_n),
        };
    }
    async periodStats(scope, from, to) {
        const [totals, opening, byType] = await Promise.all([
            this.totals(scope, from, to),
            this.openingOf(scope),
            this.prisma.$queryRaw `
        WITH ${this.kindCtes(scope, from, to)}
        SELECT k.ftype_id AS vtype_id, t.vchr_type_name AS name, t.vchr_type_short AS short, COUNT(*) AS n,
               COUNT(*) FILTER (WHERE k.kind = 'CANCELLED' AND k.pair_inside) AS pairs
          FROM k LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = k.ftype_id
         GROUP BY k.ftype_id, t.vchr_type_name, t.vchr_type_short
         ORDER BY COUNT(*) DESC, t.vchr_type_name, k.ftype_id`,
        ]);
        const pairs = byType.reduce((sum, row) => sum + Number(row.pairs ?? 0), 0);
        return {
            summary: {
                fromDate: from,
                toDate: to,
                opening: (0, voucher_books_sql_1.sided)(totals.openingAtFrom),
                debit: { amount: (0, voucher_books_sql_1.money)(totals.dr), vouchers: totals.drVouchers },
                credit: { amount: (0, voucher_books_sql_1.money)(totals.cr), vouchers: totals.crVouchers },
                closing: (0, voucher_books_sql_1.sided)(totals.closing),
                cancelledPairs: pairs,
                openingNote: opening.note,
            },
            closing: totals.closing,
            types: byType.map((row) => ({
                voucherTypeId: Number(row.vtype_id),
                name: row.name,
                short: row.short,
                count: Number(row.n),
            })),
        };
    }
    kindCtes(scope, from, to) {
        return client_1.Prisma.sql `
      legs AS (${this.legsSql(scope, to)}),
      pv AS (
        SELECT av_voucher_id AS vid, av_acc_year AS vyr, MIN(av_voucher_date) AS vdate,
               COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
               COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
               SUM(av_signed_amount) AS net
          FROM legs WHERE av_voucher_date >= ${from}::date
         GROUP BY av_voucher_id, av_acc_year),
      hk AS MATERIALIZED (
        SELECT pv.*, h.avh_voucher_slno AS slno, h.avh_voucher_status AS status,
               h.avh_voucher_type_id AS vtype_id,
               o.avh_voucher_id AS orig_id, o.avh_acc_year AS orig_yr,
               o.avh_voucher_type_id AS orig_type_id,
               h.avh_reversal_voucher_id AS mirror_id, h.avh_reversal_acc_year AS mirror_yr
          FROM pv
          JOIN accounts.acc_voucher_header h
            ON h.avh_voucher_id = pv.vid AND h.avh_acc_year = pv.vyr
          LEFT JOIN LATERAL (
            SELECT o.avh_voucher_id, o.avh_acc_year, o.avh_voucher_type_id
              FROM accounts.acc_voucher_header o
             WHERE o.avh_reversal_voucher_id = pv.vid AND o.avh_reversal_acc_year = pv.vyr
               AND o.avh_is_deleted = false
             LIMIT 1) o ON true),
      k AS (
        SELECT hk.*,
               CASE WHEN hk.status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN hk.orig_id IS NOT NULL THEN 'REVERSAL'
                    ELSE 'NORMAL' END AS kind,
               CASE WHEN hk.status = 'CANCELLED' THEN pm.vid IS NOT NULL
                    WHEN hk.orig_id IS NOT NULL THEN po.vid IS NOT NULL
                    ELSE false END AS pair_inside,
               -- 2026-12-16 SF-1 (owner, option a): the type the F8 filter, the counts and
               -- typesInPeriod file a row under. A REVERSAL row files under the type of the
               -- voucher it reverses, so a cancelled pair shows or hides together.
               CASE WHEN hk.status <> 'CANCELLED' AND hk.orig_id IS NOT NULL
                    THEN COALESCE(hk.orig_type_id, hk.vtype_id)
                    ELSE hk.vtype_id END AS ftype_id
          FROM hk
          -- pv holds one row per voucher, so these joins never multiply a row.
          -- (2026-12-15: they replace two correlated EXISTS whose per-row cost
          -- estimate pushed the plan over jit_optimize_above_cost — 2 s of JIT.
          -- hk is MATERIALIZED so its LATERAL stays out of these joins: inlined,
          -- the planner rescanned pv once per row — 1 694² rows, 200 ms.)
          LEFT JOIN pv pm ON pm.vid = hk.mirror_id AND pm.vyr = hk.mirror_yr
          LEFT JOIN pv po ON po.vid = hk.orig_id AND po.vyr = hk.orig_yr)`;
    }
    async coreRows(scope, from, to, includeCancelled, typeIds, paging) {
        return this.prisma.$queryRaw `
      WITH ${this.kindCtes(scope, from, to)},
      op AS (${this.openingSql(scope)}),
      before AS (SELECT COALESCE(SUM(av_signed_amount), 0) AS amt
                   FROM legs WHERE av_voucher_date < ${from}::date),
      f AS (SELECT * FROM k WHERE ${includeCancelled}::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside)),
      w0 AS (
        SELECT f.*,
               (SELECT amt FROM op) + (SELECT amt FROM before)
               + SUM(f.net) OVER (ORDER BY f.vdate, f.slno NULLS LAST, f.vid
                                  ROWS UNBOUNDED PRECEDING) AS running,
               COUNT(*) OVER () AS all_rows
          FROM f),
      w AS (
        SELECT w0.*,
               COUNT(*) OVER () AS total_rows,
               SUM(w0.dr) OVER () AS shown_dr,
               SUM(w0.cr) OVER () AS shown_cr
          FROM w0
         WHERE ${typeMatch('w0.ftype_id', typeIds)}
         ORDER BY w0.vdate, w0.slno NULLS LAST, w0.vid
         LIMIT ${paging.limit} OFFSET ${paging.offset})
      SELECT w.vid, w.vyr, w.vdate, w.dr, w.cr, w.net, w.status, w.kind, w.pair_inside,
             w.running, w.total_rows, w.all_rows, w.shown_dr, w.shown_cr, w.ftype_id,
             w.orig_id, w.orig_yr, oh.avh_branch_id AS orig_branch_id,
             oh.avh_voucher_type_id AS orig_vtype_id, oh.avh_src_module AS orig_src_module,
             oh.avh_src_doc_type AS orig_src_doc_type, oh.avh_src_doc_id AS orig_src_doc_id,
             h.avh_branch_id AS branch_id, b.br_name AS branch_name,
             h.avh_voucher_type_id AS vtype_id, t.vchr_type_name AS vtype_name,
             t.vchr_type_short AS vtype_short, h.avh_voucher_refno AS refno,
             h.avh_remarks AS remarks, h.avh_usr_refno AS usr_refno,
             h.avh_created_by AS created_by, u.usr_login_name AS created_by_name,
             h.avh_src_module AS src_module, h.avh_src_doc_type AS src_doc_type,
             h.avh_src_doc_id AS src_doc_id
        FROM w
        JOIN accounts.acc_voucher_header h
          ON h.avh_voucher_id = w.vid AND h.avh_acc_year = w.vyr
        LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
        LEFT JOIN public.branch_master b ON b.br_id = h.avh_branch_id
        ${(0, voucher_books_sql_1.createdByJoinSql)('h.avh_created_by', 'u')}
        LEFT JOIN accounts.acc_voucher_header oh
          ON w.kind = 'REVERSAL' AND oh.avh_voucher_id = w.orig_id AND oh.avh_acc_year = w.orig_yr
       ORDER BY w.vdate, w.slno NULLS LAST, w.vid`;
    }
    async countRows(scope, from, to, includeCancelled, typeIds) {
        const [row] = await this.prisma.$queryRaw `
      WITH ${this.kindCtes(scope, from, to)}
      SELECT COUNT(*) FILTER (WHERE ${typeMatch('k.ftype_id', typeIds)}) AS n,
             COUNT(*) AS all_rows,
             COALESCE(SUM(k.dr) FILTER (WHERE ${typeMatch('k.ftype_id', typeIds)}), 0) AS dr,
             COALESCE(SUM(k.cr) FILTER (WHERE ${typeMatch('k.ftype_id', typeIds)}), 0) AS cr
        FROM k
       WHERE ${includeCancelled}::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside)`;
        return {
            shown: Number(row?.n ?? 0),
            all: Number(row?.all_rows ?? 0),
            dr: new client_1.Prisma.Decimal(row?.dr ?? 0),
            cr: new client_1.Prisma.Decimal(row?.cr ?? 0),
        };
    }
    forwards(core, totals, pastFirstPage) {
        if (core.length === 0) {
            const at = pastFirstPage ? totals.closing : totals.openingAtFrom;
            return { broughtForward: (0, voucher_books_sql_1.sided)(at), carriedForward: (0, voucher_books_sql_1.sided)(at) };
        }
        const first = core[0];
        return {
            broughtForward: (0, voucher_books_sql_1.sided)(new client_1.Prisma.Decimal(first.running).minus(first.net)),
            carriedForward: (0, voucher_books_sql_1.sided)(core[core.length - 1].running),
        };
    }
    async decorate(scope, core, opts) {
        if (core.length === 0) {
            return [];
        }
        const keys = core.map((r) => ({ vid: r.vid, vyr: r.vyr }));
        const [legs, refs, roots] = await Promise.all([
            this.legsOf(keys),
            opts.withBillRefs
                ? this.billRefsOf(scope, keys)
                : Promise.resolve(new Map()),
            this.typeRoots(core.map((r) => openTypeOf(r))),
        ]);
        const legsByVoucher = new Map();
        for (const leg of legs) {
            const k = key(leg.vid, leg.vyr);
            legsByVoucher.set(k, [...(legsByVoucher.get(k) ?? []), leg]);
        }
        return core.map((r) => {
            const vLegs = legsByVoucher.get(key(r.vid, r.vyr)) ?? [];
            const particulars = particularsOf(vLegs, scope.ledgerId);
            return {
                voucherId: r.vid,
                accYear: r.vyr,
                branchId: r.branch_id,
                branchName: r.branch_name,
                date: (0, voucher_books_sql_1.isoDate)(r.vdate),
                voucherTypeId: r.vtype_id,
                voucherTypeName: r.vtype_name,
                voucherTypeShort: r.vtype_short,
                voucherNo: r.refno,
                status: r.status,
                rowKind: r.kind,
                pairOutsideRange: r.kind !== 'NORMAL' && !r.pair_inside,
                particulars,
                asPerDetails: particulars === null,
                legCount: vLegs.length,
                narration: r.remarks?.trim() || r.usr_refno?.trim() || null,
                billRefs: refs.get(key(r.vid, r.vyr)) ?? [],
                debit: (0, voucher_books_sql_1.money)(r.dr),
                credit: (0, voucher_books_sql_1.money)(r.cr),
                balance: (0, voucher_books_sql_1.sided)(r.running),
                createdBy: r.created_by_name ?? r.created_by,
                src: { module: r.src_module, docType: r.src_doc_type, docId: r.src_doc_id },
                ...(opts.withLegs ? { legs: vLegs.map((leg) => toLeg(leg, scope.ledgerId)) } : {}),
                ...mainLedgerOf(vLegs, scope.ledgerId),
                open: openTargetOf(r, roots),
                filterTypeId: r.ftype_id === null || r.ftype_id === undefined ? Number(r.vtype_id) : Number(r.ftype_id),
            };
        });
    }
    async typeRoots(typeIds) {
        const ids = [...new Set(typeIds.filter((id) => Number.isInteger(id)))];
        if (ids.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      WITH RECURSIVE chain AS (
        SELECT t.vchr_type_id AS id, t.vchr_type_id AS cur, t.vchr_parent_id AS parent, 0 AS depth
          FROM accounts.acc_voucher_types t
         WHERE t.vchr_type_id = ANY(${ids}::int[])
        UNION ALL
        SELECT c.id, p.vchr_type_id, p.vchr_parent_id, c.depth + 1
          FROM chain c JOIN accounts.acc_voucher_types p ON p.vchr_type_id = c.parent
         WHERE c.depth < 10)
      SELECT DISTINCT ON (c.id) c.id, t.vchr_type_code AS code, t.vchr_menu_id AS menu_id,
             t.vchr_in_register AS in_register
        FROM chain c JOIN accounts.acc_voucher_types t ON t.vchr_type_id = c.cur
       ORDER BY c.id, c.depth DESC`;
        return new Map(rows.map((r) => [
            Number(r.id),
            { code: r.code, menuId: r.menu_id ?? null, inRegister: r.in_register === true },
        ]));
    }
    async legsOf(keys) {
        if (keys.length === 0) {
            return [];
        }
        return this.prisma.$queryRaw `
      SELECT v.av_voucher_id AS vid, v.av_acc_year AS vyr, v.av_row_no AS row_no,
             v.av_dr_cr AS dr_cr, v.av_ledger_id AS ledger_id, l.led_name AS ledger_name,
             v.av_amount AS amount, v.av_role AS role, v.av_remarks AS remarks,
             v.av_opp_ledger_id AS opp_ledger_id, ol.led_name AS opp_ledger_name
        FROM accounts.acc_vouchers v
        LEFT JOIN accounts.acc_ledger_master l ON l.led_id = v.av_ledger_id
        LEFT JOIN accounts.acc_ledger_master ol ON ol.led_id = v.av_opp_ledger_id
       WHERE (v.av_voucher_id, v.av_acc_year) IN (${client_1.Prisma.join(keys.map((k) => client_1.Prisma.sql `(${k.vid}::uuid, ${k.vyr}::char(9))`))})
         AND v.av_is_deleted = false
       ORDER BY v.av_voucher_id, v.av_row_no`;
    }
    async billRefsOf(scope, keys) {
        const inList = client_1.Prisma.join(keys.map((k) => client_1.Prisma.sql `(${k.vid}::uuid, ${k.vyr}::char(9))`));
        const rows = await this.prisma.$queryRaw `
      SELECT a.abj_voucher_id AS vid, a.abj_voucher_acc_year AS vyr,
             COALESCE(b.abl_voucher_refno, b.abl_doc_refno) AS ref, NULL::date AS due,
             false AS raised
        FROM accounts.acc_bill_adjustment a
        JOIN accounts.acc_bill_balance b
          ON b.abl_id = a.abj_bill_id AND b.abl_acc_year = a.abj_bill_acc_year
       WHERE (a.abj_voucher_id, a.abj_voucher_acc_year) IN (${inList})
         AND a.abj_party_id = ${scope.ledgerId}::uuid
         AND a.abj_is_deleted = false
       GROUP BY a.abj_voucher_id, a.abj_voucher_acc_year, a.abj_bill_id, a.abj_bill_acc_year,
                b.abl_voucher_refno, b.abl_doc_refno
      HAVING SUM(a.abj_amount) <> 0
      UNION ALL
      SELECT b.abl_voucher_id, b.abl_acc_year, COALESCE(b.abl_voucher_refno, b.abl_doc_refno),
             b.abl_due_date, true
        FROM accounts.acc_bill_balance b
       WHERE (b.abl_voucher_id, b.abl_acc_year) IN (${inList})
         AND b.abl_party_id = ${scope.ledgerId}::uuid
         AND b.abl_is_deleted = false`;
        const out = new Map();
        for (const r of rows) {
            if (!r.ref) {
                continue;
            }
            const text = r.raised && r.due ? `${r.ref} due ${ddmm(r.due)}` : r.ref;
            const k = key(r.vid, r.vyr);
            const list = out.get(k) ?? [];
            if (!list.includes(text)) {
                list.push(text);
            }
            out.set(k, list);
        }
        return out;
    }
    async ledgerCard(scope) {
        const [r] = await this.prisma.$queryRaw `
      SELECT l.led_id, l.led_name, g.acc_group_name, g.acc_group_nature, l.led_is_bill_by_bill,
             l.led_gstin_no, l.led_phone1, l.led_whatsapp_no, l.led_is_deleted,
             c.cus_credit_days, c.cus_credit_amt_limit, s.sup_credit_days,
             (c.cus_id IS NOT NULL) AS is_customer, (s.sup_id IS NOT NULL) AS is_supplier,
             c.cus_code, am.arm_name, pg.acc_group_name AS parent_name,
             NULLIF(btrim(l.led_wa_lang), '') AS led_wa_lang,
             (l.led_wa_all_off_on IS NOT NULL) AS wa_off,
             (SELECT NULLIF(btrim(e.out_effective_value), '')
                FROM public.fn_app_settings_effective(${scope.companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid) e
               WHERE e.out_asd_key = 'whatsapp.default_language') AS default_lang
        FROM accounts.acc_ledger_master l
        LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
        LEFT JOIN accounts.acc_group_master pg ON pg.acc_group_id = g.acc_group_parent_id
        LEFT JOIN sales.customers c ON c.cus_id = l.led_id
        LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
        LEFT JOIN purchase.suppliers s ON s.sup_id = l.led_id
       WHERE l.led_id = ${scope.ledgerId}::uuid`;
        const isCustomer = r.is_customer === true || r.cus_credit_days !== null || r.cus_credit_amt_limit !== null;
        const lang = (r.led_wa_lang ?? r.default_lang ?? 'en').trim().toLowerCase();
        return {
            isCustomer,
            isSupplier: r.is_supplier === true || r.sup_credit_days !== null,
            facts: {
                ledgerId: r.led_id,
                name: r.led_name,
                isDeleted: r.led_is_deleted === true,
                groupName: r.acc_group_name,
                nature: r.acc_group_nature,
                isBillByBill: r.led_is_bill_by_bill === true,
                gstin: r.led_gstin_no?.trim() || null,
                mobile: r.led_phone1?.trim() || r.led_whatsapp_no?.trim() || null,
                creditDays: r.cus_credit_days ?? r.sup_credit_days ?? null,
                creditLimit: isCustomer && r.cus_credit_amt_limit !== null ? (0, voucher_books_sql_1.money)(r.cus_credit_amt_limit) : null,
                code: trimmed(r.cus_code),
                area: trimmed(r.arm_name),
                groupParentName: trimmed(r.parent_name),
                whatsappNo: trimmed(r.led_whatsapp_no) ?? trimmed(r.led_phone1),
                waLang: lang === 'ta' ? 'ta' : 'en',
                waOff: r.wa_off === true,
            },
        };
    }
    billsSide(card, closing) {
        const byClosing = closing.isNegative() ? 'PAYABLE' : 'RECEIVABLE';
        if (card.isCustomer && !card.isSupplier) {
            return 'RECEIVABLE';
        }
        if (card.isSupplier && !card.isCustomer) {
            return 'PAYABLE';
        }
        if (card.isCustomer && card.isSupplier) {
            return byClosing;
        }
        const nature = (card.facts.nature ?? '').trim().toLowerCase();
        if (nature === 'assets' || nature === 'expenses') {
            return 'RECEIVABLE';
        }
        if (nature === 'liabilities' || nature === 'income') {
            return 'PAYABLE';
        }
        return byClosing;
    }
    async pendingBills(scope, asOn, side, closing) {
        const receivable = side === 'RECEIVABLE';
        const owedSide = receivable ? 'DR' : 'CR';
        const s = {
            companyId: scope.companyId,
            asOn,
            today: (0, party_outstanding_ageing_1.istToday)(),
            fyName: scope.accYear,
            branchId: scope.branchId,
            side,
            owedSide,
            traType: receivable ? 'R' : 'P',
            group: null,
            areaId: null,
            salesmanId: null,
            collectionDay: null,
            partyId: scope.ledgerId,
            ageBy: 'DUE_DATE',
            edges: (0, party_outstanding_ageing_1.parseBuckets)(undefined) ?? [],
            includeOnAccount: true,
            onlyOverdue: false,
            minDueDays: null,
            maxDueDays: null,
            deductPdc: false,
            hideZero: false,
        };
        const [row] = await this.prisma.$queryRaw `
      ${(0, party_outstanding_sql_1.billsWith)(s, true)}
      SELECT COUNT(*) FILTER (WHERE o.is_owed) AS n,
             COALESCE(SUM(o.pending) FILTER (WHERE o.is_owed), 0) AS amt,
             COUNT(*) FILTER (WHERE o.is_owed AND o.overdue_days > 0) AS od_n,
             COALESCE(SUM(o.pending) FILTER (WHERE o.is_owed AND o.overdue_days > 0), 0) AS od_amt,
             MAX(o.overdue_days) FILTER (WHERE o.is_owed) AS oldest
        FROM o`;
        const pending = new client_1.Prisma.Decimal(row?.amt ?? 0);
        const oldest = row?.oldest === null || row?.oldest === undefined ? 0 : Number(row.oldest);
        const owedClosing = receivable ? closing : closing.negated();
        return {
            asOn,
            side,
            pendingCount: Number(row?.n ?? 0),
            pendingAmount: (0, voucher_books_sql_1.money)(pending),
            overdueCount: Number(row?.od_n ?? 0),
            overdueAmount: (0, voucher_books_sql_1.money)(row?.od_amt ?? 0),
            oldestOverdueDays: oldest > 0 ? oldest : null,
            differenceFromClosing: (0, voucher_books_sql_1.money)(owedClosing.minus(pending)),
        };
    }
};
exports.LedgerStatementService = LedgerStatementService;
exports.LedgerStatementService = LedgerStatementService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], LedgerStatementService);
function trimmed(value) {
    const t = value?.trim();
    return t ? t : null;
}
function typeMatch(column, typeIds) {
    return typeIds === null
        ? client_1.Prisma.sql `true`
        : client_1.Prisma.sql `${client_1.Prisma.raw(column)} = ANY(${typeIds}::int[])`;
}
function countsOf(row) {
    return {
        shown: Number(row.total_rows),
        all: Number(row.all_rows ?? row.total_rows),
        dr: new client_1.Prisma.Decimal(row.shown_dr ?? 0),
        cr: new client_1.Prisma.Decimal(row.shown_cr ?? 0),
    };
}
function shownTotalsOf(counts) {
    return { debit: (0, voucher_books_sql_1.money)(counts.dr), credit: (0, voucher_books_sql_1.money)(counts.cr) };
}
function pctOfLimit(closing, creditLimit) {
    if (creditLimit === null) {
        return null;
    }
    const limit = new client_1.Prisma.Decimal(creditLimit);
    if (!limit.greaterThan(0) || closing.isNegative()) {
        return null;
    }
    return closing
        .times(100)
        .dividedBy(limit)
        .toDecimalPlaces(0, client_1.Prisma.Decimal.ROUND_HALF_UP)
        .toFixed(0);
}
function openTypeOf(r) {
    return r.kind === 'REVERSAL' && r.orig_id && r.orig_vtype_id !== null && r.orig_vtype_id !== undefined
        ? Number(r.orig_vtype_id)
        : Number(r.vtype_id);
}
function openTargetOf(r, roots) {
    const reversed = r.kind === 'REVERSAL' && !!r.orig_id && !!r.orig_yr;
    const root = roots.get(openTypeOf(r));
    return {
        voucherId: reversed ? r.orig_id : r.vid,
        accYear: reversed ? r.orig_yr : r.vyr,
        branchId: reversed ? (r.orig_branch_id ?? null) : r.branch_id,
        baseTypeCode: root?.code ?? null,
        baseMenuId: root?.menuId ?? null,
        baseInRegister: root?.inRegister ?? false,
        src: reversed
            ? {
                module: r.orig_src_module ?? null,
                docType: r.orig_src_doc_type ?? null,
                docId: r.orig_src_doc_id ?? null,
            }
            : { module: r.src_module, docType: r.src_doc_type, docId: r.src_doc_id },
    };
}
function mainLedgerOf(legs, ledgerId) {
    let net = ZERO;
    for (const leg of legs) {
        if (leg.ledger_id === ledgerId) {
            net = leg.dr_cr.trim() === 'CR' ? net.minus(leg.amount) : net.plus(leg.amount);
        }
    }
    const opposite = net.isZero() ? null : net.isNegative() ? 'DR' : 'CR';
    const others = new Map();
    for (const leg of legs) {
        if (leg.ledger_id === ledgerId) {
            continue;
        }
        const side = leg.dr_cr.trim() === 'CR' ? 'CR' : 'DR';
        const on = opposite === null || side === opposite;
        const seen = others.get(leg.ledger_id) ?? {
            name: leg.ledger_name,
            total: ZERO,
            firstRow: leg.row_no,
            onOpposite: false,
        };
        others.set(leg.ledger_id, {
            name: seen.name,
            total: on ? seen.total.plus(leg.amount) : seen.total,
            firstRow: Math.min(seen.firstRow, leg.row_no),
            onOpposite: seen.onOpposite || on,
        });
    }
    if (others.size === 0) {
        return { mainLedger: null, moreLedgers: 0 };
    }
    const pool = [...others.entries()].filter(([, o]) => o.onOpposite);
    const candidates = pool.length > 0 ? pool : [...others.entries()];
    candidates.sort(([, a], [, b]) => {
        const byTotal = b.total.comparedTo(a.total);
        return byTotal !== 0 ? byTotal : a.firstRow - b.firstRow;
    });
    const [id, main] = candidates[0];
    return { mainLedger: { ledgerId: id, name: main.name }, moreLedgers: Math.max(others.size - 1, 0) };
}
function raisedBill(row, settledBy) {
    const pending = new client_1.Prisma.Decimal(row.pending ?? 0);
    const entries = settledBy.map((s) => ({
        date: (0, voucher_books_sql_1.isoDate)(s.adj_date),
        voucherNo: s.voucher_no,
        typeShort: s.type_short,
        amount: (0, voucher_books_sql_1.money)(s.amt),
    }));
    const lastDate = entries.reduce((last, e) => (last === null || e.date > last ? e.date : last), null);
    return {
        billNo: row.bill_no,
        billAmount: (0, voucher_books_sql_1.money)(row.bill_amount),
        pending: (0, voucher_books_sql_1.money)(pending),
        dueDate: row.due_date ? (0, voucher_books_sql_1.isoDate)(row.due_date) : null,
        settledOn: pending.isZero()
            ? (lastDate ?? (row.settled_on ? (0, voucher_books_sql_1.isoDate)(row.settled_on) : null))
            : null,
        settledBy: entries,
    };
}
function refuse(code, field, message) {
    (0, module_service_utils_1.throwAccountsBadRequest)('Ledger statement request refused', [
        { field, message, code },
    ]);
}
function ddmm(value) {
    const iso = (0, voucher_books_sql_1.isoDate)(value);
    return `${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
}
function key(vid, vyr) {
    return `${vid}|${vyr.trim()}`;
}
function monthsBetween(from, to) {
    const out = [];
    let y = Number(from.slice(0, 4));
    let m = Number(from.slice(5, 7));
    const endY = Number(to.slice(0, 4));
    const endM = Number(to.slice(5, 7));
    while (y < endY || (y === endY && m <= endM)) {
        out.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
    }
    return out;
}
function particularsOf(legs, ledgerId) {
    const mine = legs.filter((leg) => leg.ledger_id === ledgerId);
    const opp = new Set(mine.map((leg) => leg.opp_ledger_id));
    if (mine.length > 0 && opp.size === 1 && !opp.has(null)) {
        return mine[0].opp_ledger_name;
    }
    const sides = new Set(mine.map((leg) => leg.dr_cr.trim()));
    if (sides.size !== 1) {
        return null;
    }
    const mySide = [...sides][0];
    const others = new Map(legs
        .filter((leg) => leg.ledger_id !== ledgerId && leg.dr_cr.trim() !== mySide)
        .map((leg) => [leg.ledger_id, leg.ledger_name]));
    return others.size === 1 ? ([...others.values()][0] ?? null) : null;
}
function toLeg(leg, ledgerId) {
    return {
        rowNo: leg.row_no,
        side: leg.dr_cr.trim() === 'CR' ? 'CR' : 'DR',
        ledgerId: leg.ledger_id,
        ledgerName: leg.ledger_name,
        amount: (0, voucher_books_sql_1.money)(leg.amount),
        role: leg.role,
        isThisLedger: leg.ledger_id === ledgerId,
        remarks: leg.remarks,
    };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v) {
    return !!v && UUID.test(v);
}
//# sourceMappingURL=ledger-statement.service.js.map