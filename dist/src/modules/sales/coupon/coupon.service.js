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
exports.CouponService = void 0;
const common_1 = require("@nestjs/common");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const business_day_1 = require("../../txn-date/business-day");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const sales_doc_utils_1 = require("../posting/sales-doc.utils");
const promotion_scheme_service_1 = require("../promotion-scheme/promotion-scheme.service");
const promotion_scheme_utils_1 = require("../promotion-scheme/utils/promotion-scheme.utils");
const coupon_error_codes_1 = require("./types/coupon-error-codes");
const coupon_utils_1 = require("./utils/coupon.utils");
const CLEARABLE_RULES = ['prm_price_level_id', 'prm_valid_from_time', 'prm_valid_to_time'];
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
const dateOf = (iso) => iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`) : null;
let CouponService = class CouponService {
    prisma;
    schemes;
    auditLog;
    ctx;
    constructor(prisma, schemes, auditLog, ctx) {
        this.prisma = prisma;
        this.schemes = schemes;
        this.auditLog = auditLog;
        this.ctx = ctx;
    }
    async get(lcbId) {
        return this.payload(this.prisma, await this.require(this.prisma, lcbId));
    }
    async seasons() {
        const rows = await this.prisma.loyaltyCouponBatch.groupBy({
            by: ['lcbSeason'],
            where: { lcbCompId: this.companyId(), lcbIsDeleted: false, lcbSeason: { not: null } },
            _max: { lcbCreatedOn: true },
            orderBy: { _max: { lcbCreatedOn: 'desc' } },
            take: 50,
        });
        return rows.flatMap((r) => (r.lcbSeason ? [r.lcbSeason] : []));
    }
    async save(dto) {
        const compId = this.companyId();
        return this.prisma
            .$transaction(async (tx) => {
            const old = dto.lcb_id ? await this.lock(tx, dto.lcb_id) : null;
            const before = old ? await this.payload(tx, old) : null;
            this.assertNotChanged(dto, before);
            const status = this.statusOf(dto, before);
            const effective = this.effective(dto, before);
            const errors = (0, coupon_utils_1.collectCouponErrors)(effective);
            if (errors.length > 0)
                this.badRequest('Validation failed', errors);
            const prefix = (0, module_service_utils_1.isPresentField)(dto, 'lcb_prefix')
                ? (dto.lcb_prefix?.toUpperCase() ?? null)
                : (before?.lcb_prefix ?? null);
            if (before &&
                before.numbers.made > 0 &&
                (effective.code !== before.lcb_code || prefix !== before.lcb_prefix)) {
                this.conflict('lcb_code', 'numbers are already made with this code and prefix', coupon_error_codes_1.CouponErrorCode.LOCKED_BY_NUMBERS);
            }
            await this.assertCodeFree(tx, compId, effective.code, dto.lcb_id ?? null);
            const data = this.batchData(dto, effective, prefix, status);
            const actor = this.actor();
            const row = old
                ? await tx.loyaltyCouponBatch.update({
                    where: { lcbId: old.lcbId },
                    data: { ...data, lcbModifiedOn: new Date(), lcbModifiedBy: actor },
                })
                : await tx.loyaltyCouponBatch.create({
                    data: {
                        ...data,
                        lcbCompId: compId,
                        lcbCode: effective.code,
                        lcbName: dto.lcb_name,
                        lcbSource: 'CAMPAIGN',
                        lcbValueType: 'SCHEME',
                        lcbCreatedBy: actor,
                    },
                });
            if (old && (0, sales_doc_utils_1.isoDate)(old.lcbValidUpto) !== (0, sales_doc_utils_1.isoDate)(row.lcbValidUpto)) {
                await tx.loyaltyCoupon.updateMany({
                    where: { lcpLcbId: row.lcbId, lcpStatus: 'MADE', lcpIsDeleted: false },
                    data: {
                        lcpValidUpto: row.lcbValidUpto,
                        lcpModifiedOn: new Date(),
                        lcpModifiedBy: actor,
                    },
                });
            }
            await this.schemes.saveScheme(this.schemeDto(dto, row, effective, status, before), tx);
            const after = await this.payload(tx, row);
            await this.audit(tx, before ? 'update' : 'insert', after, before, after, 'Coupon saved');
            return after;
        }, TX_OPTIONS)
            .catch((error) => {
            if ((0, module_service_utils_1.isUniqueConstraintError)(error))
                this.codeExists(dto.lcb_code ?? '');
            throw error;
        });
    }
    async remove(lcbId) {
        return this.prisma.$transaction(async (tx) => {
            const row = await this.lock(tx, lcbId);
            const before = await this.payload(tx, row);
            if (before.numbers.given > 0) {
                this.conflict('lcb_id', `${before.numbers.given} coupons are given already`, coupon_error_codes_1.CouponErrorCode.DELETE_HAS_GIVEN);
            }
            const stamp = { on: new Date(), by: this.actor() };
            await tx.loyaltyCoupon.updateMany({
                where: { lcpLcbId: lcbId, lcpIsDeleted: false },
                data: {
                    lcpIsDeleted: true,
                    lcpIsActive: false,
                    lcpModifiedOn: stamp.on,
                    lcpModifiedBy: stamp.by,
                },
            });
            await tx.loyaltyCouponBatch.update({
                where: { lcbId },
                data: {
                    lcbIsDeleted: true,
                    lcbIsActive: false,
                    lcbModifiedOn: stamp.on,
                    lcbModifiedBy: stamp.by,
                },
            });
            await this.schemes.softDeleteScheme(before.rules.prm_id, undefined, tx);
            await this.audit(tx, 'cancel', before, before, null, 'Coupon deleted');
            return { lcb_id: lcbId, deleted: true };
        }, TX_OPTIONS);
    }
    async makeNumbers(dto) {
        this.assertRange(dto);
        return this.prisma.$transaction(async (tx) => {
            const c = await this.lock(tx, dto.lcb_id);
            const there = await tx.loyaltyCoupon.findMany({
                where: this.rangeWhere(dto),
                select: { lcpSerialNo: true },
                orderBy: { lcpSerialNo: 'asc' },
                take: 1,
            });
            if (there.length > 0) {
                this.conflict('from_no', `number ${there[0].lcpSerialNo} is already made`, coupon_error_codes_1.CouponErrorCode.NUMBERS_EXIST);
            }
            const before = await this.totals(tx, c.lcbId);
            const today = await this.today(tx, c.lcbCompId);
            const common = {
                lcpCompId: c.lcbCompId,
                lcpBranchId: this.ctx.getWorkBranchId(),
                lcpAccYear: (0, sales_doc_utils_1.accYearOf)(today),
                lcpLcbId: c.lcbId,
                lcpIssuedOn: dateOf(today),
                lcpValidUpto: c.lcbValidUpto,
                lcpFaceValue: 0,
                lcpStatus: 'MADE',
                lcpCreatedBy: this.actor(),
            };
            const rows = [];
            for (let no = dto.from_no; no <= dto.to_no; no += 1) {
                rows.push({ ...common, lcpSerialNo: no, lcpCode: (0, coupon_utils_1.couponCodeOf)(c.lcbPrefix, no) });
            }
            for (let round = 0; round < 5; round += 1) {
                const taken = await this.takenCodes(tx, c.lcbCompId, rows);
                if (taken.size === 0)
                    break;
                for (const row of rows) {
                    if (taken.has(row.lcpCode))
                        row.lcpCode = (0, coupon_utils_1.couponCodeOf)(c.lcbPrefix, row.lcpSerialNo);
                }
            }
            for (let i = 0; i < rows.length; i += 1000) {
                await tx.loyaltyCoupon.createMany({ data: rows.slice(i, i + 1000) });
            }
            return this.numbersDone(tx, c, dto, before, rows.length, 'Coupon numbers made');
        }, TX_OPTIONS);
    }
    async giveNumbers(dto) {
        this.assertRange(dto);
        return this.prisma.$transaction(async (tx) => {
            const c = await this.lock(tx, dto.lcb_id);
            const scheme = await this.schemeOf(tx, c.lcbId);
            if ((0, coupon_utils_1.couponStatusOf)(scheme.prmStatus) !== 'ACTIVE') {
                this.conflict('lcb_id', 'only an active coupon can be given', coupon_error_codes_1.CouponErrorCode.NOT_ACTIVE);
            }
            const today = await this.today(tx, c.lcbCompId);
            const giveFrom = (0, sales_doc_utils_1.isoDate)(c.lcbGiveFrom);
            const giveUpto = (0, sales_doc_utils_1.isoDate)(c.lcbGiveUpto);
            if ((giveFrom && today < giveFrom) || (giveUpto && today > giveUpto)) {
                this.conflict('lcb_give_from', 'today is outside the giving dates', coupon_error_codes_1.CouponErrorCode.GIVE_DATE_CLOSED);
            }
            const days = (0, coupon_utils_1.workingDays)(today, {
                from: (0, sales_doc_utils_1.isoDate)(c.lcbValidFrom) ?? today,
                upto: (0, sales_doc_utils_1.isoDate)(c.lcbValidUpto) ?? today,
                days: c.lcbValidityDays ?? 0,
                startsAfter: c.lcbStartsAfterDays,
            });
            if (!days)
                this.conflict('lcb_valid_upto', 'a coupon given today has no day left', coupon_error_codes_1.CouponErrorCode.NO_DAY_LEFT);
            const custId = dto.cust_id ?? null;
            if (!custId && c.lcbGiveNeedCust) {
                this.badRequest('Validation failed', [
                    {
                        field: 'cust_id',
                        message: 'this coupon needs a customer',
                        code: coupon_error_codes_1.CouponErrorCode.CUSTOMER_NEEDED,
                    },
                ]);
            }
            const before = await this.totals(tx, c.lcbId);
            const rows = this.oneBranch(await this.rowsOf(tx, dto));
            this.assertAll(rows, ['MADE'], coupon_error_codes_1.CouponErrorCode.NUMBERS_NOT_FREE);
            if (custId)
                await this.assertCustomer(tx, c, custId, rows.length);
            const done = await tx.loyaltyCoupon.updateMany({
                where: { lcpId: { in: rows.map((r) => r.lcpId) }, lcpStatus: 'MADE' },
                data: {
                    lcpStatus: 'ISSUED',
                    lcpCustId: custId,
                    lcpGivenOn: dateOf(today),
                    lcpGivenBy: this.actor(),
                    lcpIssuedOn: dateOf(today),
                    lcpAccYear: (0, sales_doc_utils_1.accYearOf)(today),
                    lcpValidFrom: dateOf(days.from),
                    lcpValidUpto: dateOf(days.upto),
                    lcpModifiedOn: new Date(),
                    lcpModifiedBy: this.actor(),
                },
            });
            this.assertDone(done.count, rows.length, coupon_error_codes_1.CouponErrorCode.NUMBERS_NOT_FREE);
            return this.numbersDone(tx, c, dto, before, rows.length, custId ? `Coupons given to ${custId}` : 'Coupons given by hand');
        }, TX_OPTIONS);
    }
    async blockNumbers(dto) {
        this.assertRange(dto);
        return this.prisma.$transaction(async (tx) => {
            const c = await this.lock(tx, dto.lcb_id);
            const before = await this.totals(tx, c.lcbId);
            const rows = await this.rowsOf(tx, dto);
            this.assertAll(rows, ['MADE', 'ISSUED'], coupon_error_codes_1.CouponErrorCode.NUMBERS_NOT_BLOCKABLE);
            const today = await this.today(tx, c.lcbCompId);
            const done = await tx.loyaltyCoupon.updateMany({
                where: { lcpId: { in: rows.map((r) => r.lcpId) }, lcpStatus: { in: ['MADE', 'ISSUED'] } },
                data: {
                    lcpStatus: 'BLOCKED',
                    lcpCancelledOn: dateOf(today),
                    lcpCancelledBy: (0, promotion_scheme_utils_1.resolveActorUuid)(this.ctx.getUserId()),
                    lcpCancelReason: dto.reason,
                    lcpModifiedOn: new Date(),
                    lcpModifiedBy: this.actor(),
                },
            });
            this.assertDone(done.count, rows.length, coupon_error_codes_1.CouponErrorCode.NUMBERS_NOT_BLOCKABLE);
            return this.numbersDone(tx, c, dto, before, rows.length, `Coupons blocked: ${dto.reason}`);
        }, TX_OPTIONS);
    }
    statusOf(dto, before) {
        const status = dto.lcb_status?.toUpperCase() ?? before?.lcb_status ?? 'DRAFT';
        if (!coupon_utils_1.LCB_STATUSES.includes(status)) {
            this.badRequest('Validation failed', [
                {
                    field: 'lcb_status',
                    message: `lcb_status must be one of ${coupon_utils_1.LCB_STATUSES.join(', ')}`,
                    code: coupon_error_codes_1.CouponErrorCode.VALUE_NOT_ALLOWED,
                },
            ]);
        }
        return status;
    }
    effective(dto, before) {
        const pick = (key, fallback) => (dto[key] !== undefined ? dto[key] : (before?.[key] ?? fallback));
        const slabs = dto.rules?.slabs ?? before?.rules.slabs ?? [];
        return {
            code: pick('lcb_code', '').toUpperCase(),
            name: (pick('lcb_name', '') ?? '').trim(),
            measureOn: pick('lcb_measure_on', 'BILL').toUpperCase(),
            paidBy: pick('lcb_paid_by', 'ANY').toUpperCase(),
            belowCost: pick('lcb_below_cost', 'REFUSE').toUpperCase(),
            giveBy: pick('lcb_give_by', 'HAND').toUpperCase(),
            needCust: pick('lcb_give_need_cust', false),
            billAbove: pick('lcb_give_bill_above', 0),
            every: pick('lcb_give_every', 0),
            maxPercOfBill: pick('lcb_max_perc_of_bill', 0),
            from: (0, sales_doc_utils_1.isoDate)(pick('lcb_valid_from', null)),
            upto: (0, sales_doc_utils_1.isoDate)(pick('lcb_valid_upto', null)),
            days: pick('lcb_validity_days', 0) ?? 0,
            startsAfter: pick('lcb_starts_after_days', 0),
            giveFrom: (0, sales_doc_utils_1.isoDate)(pick('lcb_give_from', null)),
            giveUpto: (0, sales_doc_utils_1.isoDate)(pick('lcb_give_upto', null)),
            benefit: (dto.rules?.prm_benefit ?? before?.rules.prm_benefit ?? 'DISC_AMT').toUpperCase(),
            chosenItems: (dto.rules?.prm_item_scope ?? before?.rules.prm_item_scope ?? 'ALL').toUpperCase() ===
                'LIST',
            rows: slabs.map((s) => ({ min: s.prs_exceeds ?? 0, max: s.prs_upto ?? null })),
        };
    }
    batchData(dto, e, prefix, status) {
        return {
            lcbCode: e.code,
            lcbName: dto.lcb_name,
            lcbIsActive: status !== 'STOPPED',
            lcbSeason: dto.lcb_season,
            lcbPrintingCost: dto.lcb_printing_cost,
            lcbRemarks: dto.lcb_remarks,
            lcbMeasureOn: e.measureOn,
            lcbAmountWithGst: dto.lcb_amount_with_gst,
            lcbMaxPerBill: dto.lcb_max_per_bill,
            lcbMaxPerCustDay: dto.lcb_max_per_cust_day,
            lcbMaxPercOfBill: dto.lcb_max_perc_of_bill,
            lcbPaidBy: e.paidBy,
            lcbBelowCost: e.belowCost,
            lcbValidFrom: dateOf(e.from),
            lcbValidUpto: dateOf(e.upto),
            lcbValidityDays: dto.lcb_validity_days === undefined ? undefined : dto.lcb_validity_days || null,
            lcbStartsAfterDays: dto.lcb_starts_after_days,
            lcbGiveBy: e.giveBy,
            lcbGiveNeedCust: e.needCust,
            lcbGiveBillAbove: dto.lcb_give_bill_above,
            lcbGiveEvery: dto.lcb_give_every,
            lcbGiveMaxPerBill: dto.lcb_give_max_per_bill,
            lcbGiveMaxPerCust: dto.lcb_give_max_per_cust,
            lcbGiveFrom: dateOf(e.giveFrom),
            lcbGiveUpto: dateOf(e.giveUpto),
            lcbPrefix: prefix,
            lcbBranchScope: dto.rules?.prm_branch_scope?.toUpperCase(),
        };
    }
    schemeDto(dto, row, e, status, before) {
        const rules = Object.fromEntries(Object.entries(dto.rules ?? {}).filter(([, value]) => value !== undefined));
        const cleared = Object.fromEntries(CLEARABLE_RULES.filter((key) => dto.rules && (0, module_service_utils_1.hasOwnProperty)(dto.rules, key) && dto.rules[key] === undefined).map((key) => [key, null]));
        const schemeStatus = coupon_utils_1.SCHEME_STATUS_OF[status];
        const newlyActive = status === 'ACTIVE' && before?.lcb_status !== 'ACTIVE';
        return {
            ...rules,
            ...cleared,
            ...(before ? { prm_id: before.rules.prm_id } : { prm_comp_id: row.lcbCompId }),
            prm_code: (0, coupon_utils_1.schemeCodeOf)(row.lcbCode),
            prm_name: row.lcbName,
            prm_status: schemeStatus,
            ...(newlyActive
                ? { prm_approved_by: this.ctx.getUserId(), prm_approved_on: new Date().toISOString() }
                : {}),
            prm_apply_on: e.measureOn === 'ITEMS' ? 'ITEM_AMOUNT' : 'BILL_AMOUNT',
            prm_benefit: e.benefit,
            prm_auto_apply: false,
            prm_calc_on_amount_type: 'NET_AMOUNT',
            prm_include_tax: row.lcbAmountWithGst,
            prm_start_date: e.from,
            prm_end_date: e.upto,
            prm_coupon_batch_id: row.lcbId,
            prm_is_active: true,
        };
    }
    assertNotChanged(dto, before) {
        if (!before || dto.expected_modified_on === undefined)
            return;
        if ((dto.expected_modified_on ?? null) !== (before.rules.prm_modified_on ?? null)) {
            this.conflict('expected_modified_on', 'someone else saved this coupon', coupon_error_codes_1.CouponErrorCode.CHANGED_BY_OTHER);
        }
    }
    async assertCodeFree(tx, compId, code, ownId) {
        const clash = await tx.loyaltyCouponBatch.findFirst({
            where: {
                lcbCompId: compId,
                lcbIsDeleted: false,
                lcbCode: code,
                ...(ownId ? { lcbId: { not: ownId } } : {}),
            },
            select: { lcbId: true },
        });
        if (clash)
            this.codeExists(code);
    }
    assertRange(dto) {
        if (dto.to_no < dto.from_no) {
            this.badRequest('Validation failed', [
                { field: 'to_no', message: 'to_no is below from_no', code: coupon_error_codes_1.CouponErrorCode.RANGE_INVALID },
            ]);
        }
        if (dto.to_no - dto.from_no + 1 > coupon_utils_1.MAX_RANGE) {
            this.badRequest('Validation failed', [
                {
                    field: 'to_no',
                    message: `at most ${coupon_utils_1.MAX_RANGE} numbers in one go`,
                    code: coupon_error_codes_1.CouponErrorCode.RANGE_TOO_BIG,
                },
            ]);
        }
    }
    rangeWhere(dto) {
        return {
            lcpLcbId: dto.lcb_id,
            lcpIsDeleted: false,
            lcpSerialNo: { gte: dto.from_no, lte: dto.to_no },
        };
    }
    async rowsOf(tx, dto) {
        const found = await tx.loyaltyCoupon.findMany({
            where: this.rangeWhere(dto),
            select: { lcpId: true, lcpBranchId: true, lcpSerialNo: true, lcpStatus: true },
            orderBy: { lcpSerialNo: 'asc' },
        });
        const made = new Set(found.map((row) => row.lcpSerialNo));
        for (let no = dto.from_no; no <= dto.to_no; no += 1) {
            if (!made.has(no)) {
                this.conflict('from_no', `number ${no} is not made`, coupon_error_codes_1.CouponErrorCode.NUMBERS_MISSING);
            }
        }
        return found;
    }
    oneBranch(rows) {
        const branchId = this.ctx.getWorkBranchId();
        const byNo = new Map();
        for (const row of rows)
            byNo.set(row.lcpSerialNo, [...(byNo.get(row.lcpSerialNo) ?? []), row]);
        return [...byNo.values()].map((same) => {
            const own = same.length === 1 ? same[0] : same.find((r) => r.lcpBranchId === branchId);
            if (!own) {
                this.conflict('from_no', `number ${same[0].lcpSerialNo} is held by ${same.length} other branches`, coupon_error_codes_1.CouponErrorCode.NUMBERS_TWO_BRANCHES);
            }
            return own;
        });
    }
    assertAll(rows, allowed, code) {
        const bad = rows.filter((r) => !allowed.includes(r.lcpStatus));
        if (bad.length > 0) {
            this.conflict('from_no', `${bad.length} of these numbers, from ${bad[0].lcpSerialNo}, are ${bad[0].lcpStatus}`, code);
        }
    }
    assertDone(count, wanted, code) {
        if (count !== wanted)
            this.conflict('from_no', `${wanted - count} numbers changed meanwhile`, code);
    }
    async assertCustomer(tx, c, custId, adding) {
        const customer = await tx.customer.findFirst({
            where: {
                cusId: custId,
                cusIsDeleted: false,
                OR: [{ cusCompanyId: c.lcbCompId }, { cusCompanyId: null }],
            },
            select: { cusId: true },
        });
        if (!customer) {
            (0, module_service_utils_1.throwSalesNotFound)('Customer not found', 'cust_id', `cust_id ${custId} was not found`, coupon_error_codes_1.CouponErrorCode.CUSTOMER_NOT_FOUND);
        }
        if (c.lcbGiveMaxPerCust === 0)
            return;
        const has = await tx.loyaltyCoupon.count({
            where: {
                lcpLcbId: c.lcbId,
                lcpCustId: custId,
                lcpIsDeleted: false,
                lcpStatus: { notIn: ['BLOCKED', 'CANCELLED'] },
            },
        });
        if (has + adding > c.lcbGiveMaxPerCust) {
            this.conflict('cust_id', `the customer has ${has} of at most ${c.lcbGiveMaxPerCust}`, coupon_error_codes_1.CouponErrorCode.CUSTOMER_LIMIT);
        }
    }
    async takenCodes(tx, compId, rows) {
        const found = await tx.$queryRaw `
      SELECT upper(lcp_code) AS code
        FROM sales.loyalty_coupon
       WHERE lcp_comp_id = ${compId}::uuid
         AND upper(lcp_code) = ANY(${rows.map((r) => r.lcpCode)}::text[])
         AND lcp_is_deleted = false`;
        return new Set(found.map((r) => r.code));
    }
    async numbersDone(tx, c, dto, before, count, notes) {
        const range = { from_no: dto.from_no, to_no: dto.to_no, count };
        const numbers = await this.totals(tx, c.lcbId);
        await this.audit(tx, 'update', { lcb_id: c.lcbId, lcb_name: c.lcbName }, before, numbers, `${notes} (${dto.from_no} - ${dto.to_no})`);
        return { lcb_id: c.lcbId, ...range, numbers };
    }
    async totals(client, lcbId) {
        const rows = await client.$queryRaw `
      SELECT count(*)::int                                                       AS made,
             count(*) FILTER (WHERE lcp_status = 'MADE')::int                    AS not_given,
             count(*) FILTER (WHERE lcp_given_on IS NOT NULL)::int               AS given,
             count(*) FILTER (WHERE lcp_status IN ('REDEEMED', 'PARTIAL'))::int  AS used,
             count(*) FILTER (WHERE lcp_status = 'BLOCKED')::int                 AS blocked,
             count(*) FILTER (WHERE lcp_status = 'ISSUED'
                                AND lcp_valid_upto >= CURRENT_DATE)::int          AS open,
             COALESCE(max(lcp_serial_no), 1000)::int + 1                         AS next_no
        FROM sales.loyalty_coupon
       WHERE lcp_lcb_id = ${lcbId}::uuid
         AND lcp_is_deleted = false`;
        return rows[0];
    }
    companyId() {
        const id = this.ctx.getCompanyId();
        if (!id) {
            this.badRequest('No company', [
                {
                    field: 'company',
                    message: 'pick a company at login',
                    code: coupon_error_codes_1.CouponErrorCode.COMPANY_REQUIRED,
                },
            ]);
        }
        return id;
    }
    today(client, companyId) {
        return (0, business_day_1.businessTodayFor)(client, { companyId, branchId: this.ctx.getWorkBranchId() });
    }
    async require(client, lcbId) {
        const row = await client.loyaltyCouponBatch.findFirst({
            where: { lcbId, lcbCompId: this.companyId(), lcbIsDeleted: false, lcbValueType: 'SCHEME' },
        });
        if (!row)
            this.notFound(lcbId);
        return row;
    }
    async lock(tx, lcbId) {
        await tx.$queryRaw `SELECT 1 FROM sales.loyalty_coupon_batch WHERE lcb_id = ${lcbId}::uuid FOR UPDATE`;
        return this.require(tx, lcbId);
    }
    async schemeOf(client, lcbId) {
        const scheme = await client.promotionScheme.findFirst({
            where: { prmCouponBatchId: lcbId, prmIsDeleted: false },
            select: { prmId: true, prmStatus: true },
        });
        if (!scheme)
            this.notFound(lcbId);
        return scheme;
    }
    async payload(client, c) {
        const { prmId } = await this.schemeOf(client, c.lcbId);
        const rules = await this.schemes.getSchemeById(prmId, client);
        const company = await client.company.findUnique({
            where: { compId: c.lcbCompId },
            select: { compName: true },
        });
        return {
            lcb_id: c.lcbId,
            lcb_comp_id: c.lcbCompId,
            lcb_comp_name: company?.compName ?? null,
            lcb_code: c.lcbCode,
            lcb_name: c.lcbName,
            lcb_status: (0, coupon_utils_1.couponStatusOf)(rules.prm_status),
            lcb_season: c.lcbSeason,
            lcb_printing_cost: (0, module_service_utils_1.toNumber)(c.lcbPrintingCost),
            lcb_remarks: c.lcbRemarks,
            lcb_measure_on: c.lcbMeasureOn,
            lcb_amount_with_gst: c.lcbAmountWithGst,
            lcb_max_per_bill: c.lcbMaxPerBill,
            lcb_max_per_cust_day: c.lcbMaxPerCustDay,
            lcb_max_perc_of_bill: (0, module_service_utils_1.toNumber)(c.lcbMaxPercOfBill),
            lcb_paid_by: c.lcbPaidBy,
            lcb_below_cost: c.lcbBelowCost,
            lcb_valid_from: (0, sales_doc_utils_1.isoDate)(c.lcbValidFrom),
            lcb_valid_upto: (0, sales_doc_utils_1.isoDate)(c.lcbValidUpto),
            lcb_validity_days: c.lcbValidityDays ?? 0,
            lcb_starts_after_days: c.lcbStartsAfterDays,
            lcb_give_by: c.lcbGiveBy,
            lcb_give_bill_above: (0, module_service_utils_1.toNumber)(c.lcbGiveBillAbove),
            lcb_give_every: (0, module_service_utils_1.toNumber)(c.lcbGiveEvery),
            lcb_give_max_per_bill: c.lcbGiveMaxPerBill,
            lcb_give_max_per_cust: c.lcbGiveMaxPerCust,
            lcb_give_need_cust: c.lcbGiveNeedCust,
            lcb_give_from: (0, sales_doc_utils_1.isoDate)(c.lcbGiveFrom),
            lcb_give_upto: (0, sales_doc_utils_1.isoDate)(c.lcbGiveUpto),
            lcb_prefix: c.lcbPrefix,
            lcb_created_on: c.lcbCreatedOn.toISOString(),
            lcb_created_by: c.lcbCreatedBy,
            lcb_modified_on: c.lcbModifiedOn?.toISOString() ?? null,
            lcb_modified_by: c.lcbModifiedBy,
            rules,
            numbers: await this.totals(client, c.lcbId),
        };
    }
    actor() {
        return this.ctx.getUserId() ?? module_service_utils_1.DEFAULT_AUDIT_ACTOR;
    }
    async audit(tx, action, c, originalRecord, modifiedRecord, notes) {
        await this.auditLog.logEntityChange({
            action,
            tableName: 'loyalty coupon batch',
            screenName: 'Coupons',
            screenType: 'master',
            pk: c.lcb_id,
            displayName: c.lcb_name,
            originalRecord,
            modifiedRecord,
            userId: this.actor(),
            notes,
        }, tx);
    }
    badRequest(message, errors) {
        (0, module_service_utils_1.throwSalesBadRequest)(message, errors);
    }
    conflict(field, message, code) {
        (0, module_service_utils_1.throwSalesConflict)(message, [{ field, message, code }]);
    }
    codeExists(code) {
        this.conflict('lcb_code', `coupon code ${code} is already used`, coupon_error_codes_1.CouponErrorCode.CODE_EXISTS);
    }
    notFound(lcbId) {
        (0, module_service_utils_1.throwSalesNotFound)('Coupon not found', 'lcb_id', `lcb_id ${lcbId} was not found`, coupon_error_codes_1.CouponErrorCode.NOT_FOUND);
    }
};
exports.CouponService = CouponService;
exports.CouponService = CouponService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        promotion_scheme_service_1.PromotionSchemeService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService])
], CouponService);
//# sourceMappingURL=coupon.service.js.map