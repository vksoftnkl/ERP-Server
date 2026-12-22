"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerDetailLookup = void 0;
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const lookup_option_utils_1 = require("../utils/lookup-option.utils");
const master_lookup_error_codes_1 = require("../types/master-lookup-error-codes");
const party_billed_1 = require("../../../common/party/party-billed");
class CustomerDetailLookup {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async getCustomerDetail(query) {
        const { cus_id, company_id } = query;
        const regional = query.regional ?? false;
        const customer = await this.prisma.customer.findFirst({
            where: { cusId: cus_id, cusIsDeleted: false },
            include: { area: { select: { armName: true, armDistanceKm: true, armCityId: true } } },
        });
        if (!customer) {
            (0, module_service_utils_1.throwMasterNotFound)('Customer not found', 'cus_id', `No active customer found for id ${cus_id}`, master_lookup_error_codes_1.MasterLookupErrorCode.CUSTOMER_NOT_FOUND);
        }
        const [company, ledger, salesman, billed, lastBill] = await Promise.all([
            this.prisma.company.findFirst({
                where: { compId: company_id, compIsDeleted: false },
                select: { compTcsApplicable: true, compStateCode: true },
            }),
            this.prisma.accLedgerMaster.findFirst({
                where: { ledId: customer.cusId, ledIsDeleted: false },
                select: { ledIsTcsApplicable: true },
            }),
            customer.cusDefaultSalesman
                ? this.prisma.employeeMaster.findFirst({
                    where: { empId: customer.cusDefaultSalesman, empIsDeleted: false },
                    select: { empName: true },
                })
                : Promise.resolve(null),
            (0, party_billed_1.lastBilledOf)(this.prisma, customer.cusId),
            this.lastBillOf(customer.cusId, company_id),
        ]);
        if (!company) {
            (0, module_service_utils_1.throwMasterNotFound)('Company not found', 'company_id', `No active company found for id ${company_id}`, master_lookup_error_codes_1.MasterLookupErrorCode.COMPANY_NOT_FOUND);
        }
        const tcsCustomer = !customer.cusItcollExempted &&
            (ledger
                ? ledger.ledIsTcsApplicable
                : customer.cusTcsApplicable || customer.cusItcollType?.trim().toUpperCase() === 'TCS');
        const custName = regional ? (customer.cusRegionName ?? customer.cusName) : customer.cusName;
        const custAddress = regional
            ? (customer.cusRegionAddr1 ?? customer.cusAddr1)
            : customer.cusAddr1;
        const custPlace = regional ? (customer.cusRegionAddr2 ?? customer.cusAddr2) : customer.cusAddr2;
        return {
            cust_id: customer.cusId,
            cust_name: custName ?? '',
            cust_address: custAddress ?? null,
            cust_place: custPlace ?? null,
            cust_ename: customer.cusName,
            cust_eadd1: customer.cusAddr1,
            cust_eadd2: customer.cusAddr2,
            cust_eadd3: customer.cusAddr3,
            cust_pin: customer.cusPin,
            ecommerce_gstin: customer.cusEcommerceGstin,
            gst_no: customer.cusGstNo,
            gst_type: customer.cusGstType,
            state_code: customer.cusStateCode,
            state_name: customer.cusStateName,
            cust_group_id: customer.cusGroupId,
            area_id: customer.cusAreaId,
            area_name: customer.area?.armName ?? null,
            city_id: customer.area?.armCityId ?? null,
            distance_km: customer.area?.armDistanceKm ?? null,
            cust_phone1: customer.cusPhone1,
            debit_days: customer.cusCreditDays,
            debit_limit: (0, module_service_utils_1.toNumber)(customer.cusCreditAmtLimit),
            debit_allowed: customer.cusCreditAllowed,
            freight_charge: customer.cusFreightCharge,
            cooly: customer.cusLoadingCharge,
            unloading_charge: customer.cusUnloadingCharge,
            allow_promotion: customer.cusAllowPromotion,
            allow_loyalty: customer.cusAllowLoyalty,
            allow_discount: customer.cusAllowDiscount,
            overdue_billing: customer.cusOverdueBilling,
            price_level: customer.cusPriceLevelId,
            cust_disc_perc: (0, module_service_utils_1.toNumber)(customer.cusDiscPerc),
            salesman_id: customer.cusDefaultSalesman,
            salesman_name: salesman?.empName ?? null,
            tcs_company: company.compTcsApplicable,
            tcs_customer: tcsCustomer,
            cust_pan: Boolean(customer.cusPanNo),
            local_sales: customer.cusStateCode === company.compStateCode,
            cust_points: null,
            billed_date: (0, lookup_option_utils_1.formatBilledDate)(billed.date),
            last_bill: lastBill,
        };
    }
    async lastBillOf(customerId, companyId) {
        const [row] = await this.prisma.$queryRaw `
      SELECT b.sb_id::text AS sb_id, b.sb_acc_year::text AS acc_year, b.sb_bill_refno AS refno,
             to_char(b.sb_bill_date, 'YYYY-MM-DD') AS date, b.sb_bill_amt AS amount
        FROM sales.sale_bill b
       WHERE b.sb_company_id = ${companyId}::uuid AND b.sb_cust_id = ${customerId}::uuid
         AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false
       ORDER BY b.sb_bill_date DESC, b.sb_bill_slno DESC NULLS LAST
       LIMIT 1`;
        if (!row) {
            return null;
        }
        return {
            sb_id: row.sb_id,
            acc_year: row.acc_year.trim(),
            refno: row.refno,
            date: row.date,
            amount: (0, module_service_utils_1.toNumber)(row.amount ?? 0),
        };
    }
}
exports.CustomerDetailLookup = CustomerDetailLookup;
//# sourceMappingURL=customer-detail.lookup.js.map