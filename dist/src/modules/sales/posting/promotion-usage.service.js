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
exports.PromotionUsageService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const posting_types_1 = require("./types/posting.types");
let PromotionUsageService = class PromotionUsageService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async record(tx, doc, applied) {
        const rows = applied.filter((a) => a.benefitAmt !== 0 || a.freeQty !== 0);
        if (rows.length === 0) {
            return 0;
        }
        const values = rows.map((a) => client_1.Prisma.sql `(
        ${doc.accYear}::char(9), ${doc.companyId}::uuid, ${doc.branchId ?? null}::uuid,
        ${a.schemeId}::uuid, ${doc.custId ?? null}::uuid,
        ${a.schemeCode ?? null}, ${a.schemeName ?? null}, ${a.benefit ?? null},
        ${doc.srcModule ?? 'SALES'}, ${doc.docType}, ${doc.docId}::uuid,
        ${doc.accYear}::char(9), ${doc.docRefno ?? null}, ${doc.docDate}::date,
        ${money(a.baseAmount)}::numeric, ${money(a.baseQty, 4)}::numeric,
        ${money(Math.abs(a.benefitAmt))}::numeric, ${money(Math.abs(a.freeQty), 4)}::numeric,
        ${a.lineCount}::int, ${a.couponId ?? null}::uuid,
        false, ${doc.userId ?? null}::uuid, ${doc.deviceId ?? null}::uuid,
        ${a.remarks ?? null}, ${doc.createdBy ?? 'SYSTEM'}
      )`);
        await tx.$executeRaw `
      UPDATE sales.promotion_usage
         SET pru_is_deleted = true, pru_modified_on = now(), pru_modified_by = ${doc.createdBy ?? 'SYSTEM'}
       WHERE pru_src_doc_id  = ${doc.docId}::uuid
         AND pru_acc_year    = ${doc.accYear}::char(9)
         AND pru_prm_id      = ANY(${rows.map((a) => a.schemeId)}::uuid[])
         AND pru_is_reversal = true
         AND pru_is_deleted  = false`;
        const written = await tx.$executeRaw `
      INSERT INTO sales.promotion_usage (
        pru_acc_year, pru_comp_id, pru_branch_id,
        pru_prm_id, pru_cust_id,
        pru_scheme_code, pru_scheme_name, pru_benefit,
        pru_src_module, pru_src_doc_type, pru_src_doc_id,
        pru_src_acc_year, pru_src_doc_refno, pru_doc_date,
        pru_base_amount, pru_base_qty,
        pru_benefit_amt, pru_free_qty,
        pru_line_count, pru_coupon_id,
        pru_is_reversal, pru_user_id, pru_device_id,
        pru_remarks, pru_created_by
      )
      VALUES ${client_1.Prisma.join(values)}
      -- A re-push of the same document is the ordinary case offline, and it
      -- must restate the same tally, never add a second one to the campaign.
      ON CONFLICT (pru_src_doc_id, pru_prm_id, pru_is_reversal, pru_acc_year)
            WHERE pru_is_deleted = false
      DO UPDATE SET pru_cust_id     = EXCLUDED.pru_cust_id,
                    pru_doc_date    = EXCLUDED.pru_doc_date,
                    pru_base_amount = EXCLUDED.pru_base_amount,
                    pru_base_qty    = EXCLUDED.pru_base_qty,
                    pru_benefit_amt = EXCLUDED.pru_benefit_amt,
                    pru_free_qty    = EXCLUDED.pru_free_qty,
                    pru_line_count  = EXCLUDED.pru_line_count,
                    pru_modified_on = now(),
                    pru_modified_by = EXCLUDED.pru_created_by`;
        return written;
    }
    async reverse(tx, doc, reason, createdBy = 'SYSTEM') {
        return tx.$executeRaw `
      INSERT INTO sales.promotion_usage (
        pru_acc_year, pru_comp_id, pru_branch_id,
        pru_prm_id, pru_cust_id,
        pru_scheme_code, pru_scheme_name, pru_benefit,
        pru_src_module, pru_src_doc_type, pru_src_doc_id,
        pru_src_acc_year, pru_src_doc_refno, pru_doc_date,
        pru_base_amount, pru_base_qty,
        pru_benefit_amt, pru_free_qty,
        pru_line_count, pru_coupon_id,
        pru_is_reversal, pru_reversal_of_id, pru_reversal_of_acc_year,
        pru_reversal_reason, pru_user_id, pru_device_id, pru_created_by
      )
      SELECT o.pru_acc_year, o.pru_comp_id, o.pru_branch_id,
             o.pru_prm_id, o.pru_cust_id,
             o.pru_scheme_code, o.pru_scheme_name, o.pru_benefit,
             o.pru_src_module, o.pru_src_doc_type, o.pru_src_doc_id,
             o.pru_src_acc_year, o.pru_src_doc_refno, o.pru_doc_date,
             o.pru_base_amount, o.pru_base_qty,
             -o.pru_benefit_amt, -o.pru_free_qty,
             o.pru_line_count, o.pru_coupon_id,
             true, o.pru_id, o.pru_acc_year,
             ${reason}, o.pru_user_id, o.pru_device_id, ${createdBy}
        FROM sales.promotion_usage o
       WHERE o.pru_src_doc_id = ${doc.docId}::uuid
         AND o.pru_acc_year   = ${doc.accYear}::char(9)
         AND o.pru_is_reversal = false
         AND o.pru_is_deleted  = false
      ON CONFLICT DO NOTHING`;
    }
    async check(tx, doc, applied, opts = {}) {
        const ids = [...new Set(applied.map((a) => a.schemeId))].filter(Boolean).sort();
        if (ids.length === 0) {
            return [];
        }
        if (opts.lock) {
            await tx.$queryRaw `
        SELECT prm_id FROM sales.promotion_scheme
         WHERE prm_id = ANY(${ids}::uuid[])
           AND (prm_max_uses_total > 0 OR prm_max_uses_per_cust > 0 OR prm_budget_amount > 0)
         ORDER BY prm_id
           FOR NO KEY UPDATE`;
        }
        const rows = await tx.$queryRaw `
      SELECT s.prm_id, s.prm_name, s.prm_branch_id, s.prm_status, s.prm_is_active, s.prm_is_deleted,
             s.prm_bill_type, s.prm_branch_scope, s.prm_cust_scope, s.prm_valid_weekdays,
             to_char(s.prm_start_date, 'YYYY-MM-DD')                  AS start_date,
             to_char(s.prm_end_date, 'YYYY-MM-DD')                    AS end_date,
             to_char(s.prm_valid_from_time, 'HH24:MI:SS')             AS from_time,
             to_char(s.prm_valid_to_time, 'HH24:MI:SS')               AS to_time,
             to_char(now() AT TIME ZONE 'Asia/Kolkata', 'HH24:MI:SS') AS now_time,
             s.prm_max_uses_total, s.prm_max_uses_per_cust, s.prm_budget_amount,
             b.prb_is_exclude                                         AS branch_exclude,
             p.prp_is_exclude                                         AS party_exclude,
             COALESCE(u.uses, 0)      AS uses,
             COALESCE(u.cust_uses, 0) AS cust_uses,
             COALESCE(u.given, 0)     AS given
        FROM sales.promotion_scheme s
        -- LEFT: an offer for every branch / customer has no row, nor has one never used.
        LEFT JOIN LATERAL (
               SELECT x.prb_is_exclude
                 FROM sales.promotion_scheme_branch x
                WHERE x.prb_prm_id = s.prm_id AND x.prb_branch_id = ${doc.branchId ?? null}::uuid
                  AND x.prb_is_active AND NOT x.prb_is_deleted
                ORDER BY x.prb_is_exclude DESC LIMIT 1) b ON true
        LEFT JOIN sales.customers c ON c.cus_id = ${doc.custId ?? null}::uuid
        LEFT JOIN sales.area_master ar ON ar.arm_id = c.cus_area_id
        LEFT JOIN LATERAL (
               SELECT x.prp_is_exclude
                 FROM sales.promotion_scheme_party x
                WHERE x.prp_prm_id = s.prm_id AND x.prp_is_active AND NOT x.prp_is_deleted
                  AND (   (x.prp_kind = 'CUSTOMER'       AND x.prp_scope_id = c.cus_id)
                       OR (x.prp_kind = 'CUSTOMER_GROUP' AND x.prp_scope_id = c.cus_group_id)
                       OR (x.prp_kind = 'AREA'           AND x.prp_scope_id = c.cus_area_id)
                       OR (x.prp_kind = 'CITY'           AND x.prp_scope_id = ar.arm_city_id))
                ORDER BY x.prp_match_priority DESC, x.prp_is_exclude DESC LIMIT 1) p ON true
        LEFT JOIN LATERAL (
               -- A cancelled bill has both rows, so it counts as no use and no money.
               SELECT SUM(CASE WHEN x.pru_is_reversal THEN -1 ELSE 1 END)::int AS uses,
                      SUM(CASE WHEN x.pru_is_reversal THEN -1 ELSE 1 END)
                        FILTER (WHERE x.pru_cust_id = ${doc.custId ?? null}::uuid)::int AS cust_uses,
                      SUM(x.pru_benefit_amt) AS given
                 FROM sales.promotion_usage x
                WHERE x.pru_prm_id = s.prm_id AND NOT x.pru_is_deleted
                  AND x.pru_src_doc_id <> ${doc.docId}::uuid) u ON true
       WHERE s.prm_id = ANY(${ids}::uuid[])
         AND s.prm_comp_id = ${doc.companyId}::uuid`;
        const by = new Map(rows.map((r) => [r.prm_id, r]));
        const issues = [];
        for (const schemeId of ids) {
            const now = applied.find((a) => a.schemeId === schemeId);
            const had = opts.prior?.applied.find((a) => a.schemeId === schemeId);
            const issue = judge(by.get(schemeId), doc, now, had, {
                sameCustomer: !!opts.prior && (opts.prior.custId ?? null) === (doc.custId ?? null),
                isWalkIn: opts.isWalkIn ?? false,
            });
            if (issue) {
                issues.push({ ...issue, schemeId, name: by.get(schemeId)?.prm_name ?? 'This offer' });
            }
        }
        return issues;
    }
};
exports.PromotionUsageService = PromotionUsageService;
exports.PromotionUsageService = PromotionUsageService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], PromotionUsageService);
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
function judge(s, doc, now, had, who) {
    const notLive = (reason) => ({ code: posting_types_1.SALES_ERROR_CODES.PROMO_NOT_LIVE, reason });
    const limit = (reason) => ({ code: posting_types_1.SALES_ERROR_CODES.PROMO_LIMIT, reason });
    if (!s) {
        return notLive('is not an offer of this company');
    }
    if (!had) {
        if (s.prm_is_deleted || !s.prm_is_active || s.prm_status !== 'APPROVED') {
            return notLive('is stopped');
        }
        if (s.start_date && doc.docDate < s.start_date) {
            return notLive('has not started');
        }
        if (s.end_date && doc.docDate > s.end_date) {
            return notLive('has ended');
        }
        const day = WEEKDAYS[new Date(`${doc.docDate}T00:00:00Z`).getUTCDay()];
        const days = (s.prm_valid_weekdays ?? '').toUpperCase().split(',').map((d) => d.trim()).filter(Boolean);
        if (days.length > 0 && !days.includes(day)) {
            return notLive('is not on today');
        }
        if (s.from_time && s.to_time && !inWindow(s.now_time, s.from_time, s.to_time)) {
            return notLive('is not on at this time');
        }
    }
    if (!had || !who.sameCustomer) {
        if (s.prm_bill_type && s.prm_bill_type !== 'ALL' && s.prm_bill_type !== doc.billType) {
            return notLive('is not for this bill type');
        }
        const wrongOwner = !!s.prm_branch_id && !!doc.branchId && s.prm_branch_id !== doc.branchId;
        if (wrongOwner || (s.prm_branch_scope === 'LIST' && s.branch_exclude !== false)) {
            return notLive('is not for this branch');
        }
        if (s.prm_cust_scope === 'LIST' && s.party_exclude !== false) {
            return notLive('is not for this customer');
        }
        if (!who.isWalkIn && s.prm_max_uses_per_cust > 0 && s.cust_uses >= s.prm_max_uses_per_cust) {
            return limit('is already used by this customer');
        }
    }
    if (!had && s.prm_max_uses_total > 0 && s.uses >= s.prm_max_uses_total) {
        return limit('has reached its number of uses');
    }
    const budget = Number(s.prm_budget_amount);
    const larger = now.benefitAmt > (had?.benefitAmt ?? 0) + 0.001;
    if (budget > 0 && larger && Number(s.given) + now.benefitAmt > budget + 0.001) {
        return limit('has no budget left for this bill');
    }
    return null;
}
function inWindow(at, from, to) {
    return from <= to ? at >= from && at <= to : at >= from || at <= to;
}
function money(value, decimals = 2) {
    const f = Math.pow(10, decimals);
    return (Math.round(value * f) / f).toFixed(decimals);
}
//# sourceMappingURL=promotion-usage.service.js.map