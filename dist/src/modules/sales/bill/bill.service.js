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
exports.BillService = void 0;
exports.lineLevelOf = lineLevelOf;
const common_1 = require("@nestjs/common");
const business_day_1 = require("../../txn-date/business-day");
const bill_delivery_helper_1 = require("./bill-delivery.helper");
const config_1 = require("@nestjs/config");
const client_1 = require("@prisma/client");
const source_lines_1 = require("../posting/source-lines");
const offline_site_1 = require("../../../config/offline-site");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const till_session_id_1 = require("../../till/till-session-id");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const bill_api_types_1 = require("./types/bill-api.types");
const sale_order_service_1 = require("../sale-order/sale-order.service");
const bill_snapshot_1 = require("./bill-snapshot");
const sale_order_api_types_1 = require("../sale-order/types/sale-order-api.types");
const quotation_service_1 = require("../quotation/quotation.service");
const quotation_api_types_1 = require("../quotation/types/quotation-api.types");
const charge_detail_service_1 = require("../../master/charge-detail/charge-detail.service");
const charge_detail_api_types_1 = require("../../master/charge-detail/types/charge-detail-api.types");
const tender_detail_service_1 = require("../../accountsModule/tenderDetail/tender-detail.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const voucher_sequence_helper_1 = require("../../../common/Sequence/voucher-sequence.helper");
const bill_voucher_type_helper_1 = require("./bill-voucher-type.helper");
const sales_context_service_1 = require("../posting/sales-context.service");
const sales_doc_blocks_service_1 = require("../posting/sales-doc-blocks.service");
const transport_band_service_1 = require("../posting/transport-band.service");
const bill_auto_charges_service_1 = require("./bill-auto-charges.service");
const bill_transport_input_1 = require("./bill-transport-input");
const sales_errors_1 = require("../posting/sales.errors");
const bill_line_godown_rule_1 = require("./bill-line-godown.rule");
const bill_line_sale_item_rule_1 = require("./bill-line-sale-item.rule");
const posting_types_1 = require("../posting/types/posting.types");
const sale_bill_error_codes_1 = require("./types/sale-bill-error-codes");
const bill_carried_rows_1 = require("./bill-carried-rows");
const bill_auto_charges_reader_1 = require("./bill-auto-charges.reader");
const charge_carry_service_1 = require("../posting/charge-carry.service");
const bill_duplicate_helper_1 = require("./bill-duplicate.helper");
const sales_doc_utils_1 = require("../posting/sales-doc.utils");
const bill_read_service_1 = require("./bill-read.service");
const bill_rate_discount_lock_1 = require("./bill-rate-discount-lock");
const qty_slab_rules_1 = require("../../Inventory/items-qty-price-master/qty-slab.rules");
const bill_adjustment_helper_1 = require("../../../common/posting/bill-adjustment.helper");
const bill_temp_credit_1 = require("./bill-temp-credit");
const bill_cheque_details_1 = require("./bill-cheque-details");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const BILL_TABLE_NAME = 'sale_bill';
const BILL_ITEM_TABLE_NAME = 'sale_bill_item';
const BILL_AUDIT_SCREEN_NAME = 'Sale Bill';
const BILL_DOC_TYPES = ['TAX_INVOICE', 'BILL_OF_SUPPLY'];
const BILL_TYPES = ['CASH', 'CREDIT'];
const BILL_PAY_STATUSES = ['UNPAID', 'PARTIAL', 'PAID'];
const BILL_RETURN_STATUSES = ['PARTIAL', 'FULL'];
const BILL_ITEM_FREE_TYPES = ['SCHEME', 'SAMPLE', 'REPLACEMENT'];
function lineLevelOf(level, billLevel) {
    return level === undefined || level === null || level === 0 ? billLevel : level;
}
const BILL_ITEM_SRC_DOC_FIELDS = {
    docId: 'sbiSrcDocId',
    accYear: 'sbiSrcDocYear',
    lineNo: 'sbiSrcDocLineNo',
};
const BILL_SRC_DOC_FIELDS = {
    docId: 'sbSrcDocId',
    accYear: 'sbSrcDocYear',
};
const BILL_VALUE_GUARDS = [
    { field: 'sbDocType', allowed: BILL_DOC_TYPES, nullable: false },
    { field: 'sbBillType', allowed: BILL_TYPES, nullable: false },
    { field: 'sbPayStatus', allowed: BILL_PAY_STATUSES, nullable: false },
    { field: 'sbReturnStatus', allowed: BILL_RETURN_STATUSES, nullable: true },
];
const BILL_OPTIONAL_FIELDS = [
    'sbSessionId',
    'sbCounterId',
    'sbDeviceType',
    'sbDeviceId',
    'sbDocType',
    'sbBillType',
    'sbCategoryId',
    'sbUsrRefno',
    'sbBillDate',
    'sbBillDatetime',
    'sbDueDays',
    'sbDueDate',
    'sbSrcDocType',
    'sbSrcDocId',
    'sbSrcDocRefno',
    'sbSrcDocDate',
    'sbSrcDocYear',
    'sbCustId',
    'sbCustName',
    'sbCustAddr',
    'sbCustPlace',
    'sbCustPin',
    'sbCustPhone',
    'sbCustGstin',
    'sbCustGstType',
    'sbCustStcd',
    'sbPosStcd',
    'sbStateName',
    'sbHasLoad',
    'sbHasUnload',
    'sbHasFreight',
    'sbHasPromo',
    'sbHasComm',
    'sbHasLoyalty',
    'sbSalesmanId',
    'sbAgentId',
    'sbAgentCommPerc',
    'sbAgentCommAmt',
    'sbDriverId',
    'sbLoadmanId',
    'sbPackedId',
    'sbSupervisorId',
    'sbVehicleId',
    'sbVehicleNo',
    'sbTotItems',
    'sbTotWeight',
    'sbTotBags',
    'sbGrossAmt',
    'sbItemDisc',
    'sbSplDisc',
    'sbSchDisc',
    'sbBillSchDisc',
    'sbAddlDisc1',
    'sbAddlDisc2',
    'sbCashDisc',
    'sbTaxableAmt',
    'sbCgstAmt',
    'sbSgstAmt',
    'sbIgstAmt',
    'sbCessAmt',
    'sbTaxAmt',
    'sbFreightAmt',
    'sbLoadAmt',
    'sbUnloadAmt',
    'sbOtherAmt1',
    'sbOtherAmt2',
    'sbRoundOff',
    'sbBillAmt',
    'sbTotalCost',
    'sbMarginAmt',
    'sbMarginAmtWot',
    'sbMarginPerc',
    'sbMrpSavings',
    'sbMrpSavingsPerc',
    'sbPayMode',
    'sbCreditAmt',
    'sbSurchargeAmt',
    'sbTenderAmt',
    'sbRefundAmt',
    'sbAdvanceAmt',
    'sbNoteAdjAmt',
    'sbPaidAmt',
    'sbBalanceAmt',
    'sbPayStatus',
    'sbReturnedAmt',
    'sbReturnStatus',
    'sbPaymentTerms',
    'sbDeliveryTerms',
    'sbTermsConditions',
    'sbRemarks',
    'sbDiscAlterBase',
    'sbRoundOffStep',
    'sbBillMode',
    'sbUsrRefdate',
    'sbCustPan',
    'sbForm60Ref',
    'sbLoyaltyMemberId',
    'sbTcsPerc',
    'sbTcsAmt',
    'sbHasDc',
    'sbApprovedOn',
    'sbApprovedBy',
    'sbVersionNo',
    'sbPrintCount',
];
const BILL_ITEM_OPTIONAL_FIELDS = [
    'sbiSrcItemId',
    'sbiBucket',
    'sbiLotId',
    'sbiQtyPriceId',
    'sbiPromoUsageId',
    'sbiSrcDocType',
    'sbiSrcDocId',
    'sbiSrcDocYear',
    'sbiSrcDocRefno',
    'sbiSrcDocLineNo',
    'sbiSrcItemQty',
    'sbiSrcFreeQty',
    'sbiToBaseFactor',
    'sbiHsnCode',
    'sbiEanCode',
    'sbiSize',
    'sbiSizeUom',
    'sbiBatchNo',
    'sbiBatchDate',
    'sbiExpiryDate',
    'sbiSerialNo',
    'sbiIsTaxIncl',
    'sbiIsPromo',
    'sbiIsFree',
    'sbiFreeType',
    'sbiIsService',
    'sbiHasFreight',
    'sbiCaseQty',
    'sbiBillQty',
    'sbiLengthQty',
    'sbiNetQty',
    'sbiWeightQty',
    'sbiAvailableStock',
    'sbiReturnQty',
    'sbiRate',
    'sbiRatePreTax',
    'sbiRateDiff',
    'sbiActPrice',
    'sbiMaxPrice',
    'sbiMinPrice',
    'sbiCostPrice',
    'sbiCostPreTax',
    'sbiItemDiscPerc',
    'sbiItemDiscQty',
    'sbiItemDiscAmt',
    'sbiSplDiscPerc',
    'sbiSplDiscQty',
    'sbiSplDiscAmt',
    'sbiSchDiscPerc',
    'sbiSchDiscQty',
    'sbiSchDiscAmt',
    'sbiBillSchPerc',
    'sbiBillSchQty',
    'sbiBillSchAmt',
    'sbiAddlDisc1Perc',
    'sbiAddlDisc1Amt',
    'sbiAddlDisc2Perc',
    'sbiAddlDisc2Amt',
    'sbiCashDiscPerc',
    'sbiCashDiscAmt',
    'sbiGrossAmt',
    'sbiNetGross',
    'sbiChrgBeforeTax',
    'sbiChrgAfterTax',
    'sbiTaxableAmt',
    'sbiTaxPerc',
    'sbiTaxAmt',
    'sbiCgstPerc',
    'sbiCgstAmt',
    'sbiSgstPerc',
    'sbiSgstAmt',
    'sbiIgstPerc',
    'sbiIgstAmt',
    'sbiCessPerc',
    'sbiCessPerUnit',
    'sbiCessAmt',
    'sbiAcessPerc',
    'sbiAcessPerUnit',
    'sbiAcessAmt',
    'sbiBatchConfig',
    'sbiFreightQty',
    'sbiFreightAmt',
    'sbiLoadQty',
    'sbiLoadAmt',
    'sbiUnloadQty',
    'sbiUnloadAmt',
    'sbiRoundOff',
    'sbiNetAmt',
    'sbiSoldPrice',
    'sbiSoldPreTax',
    'sbiItemProfit',
    'sbiProfitPreTax',
    'sbiMrpSavings',
    'sbiMrpSavingsPerc',
    'sbiSalesmanId',
    'sbiSchemeId',
    'sbiSchemeName',
    'sbiRemarks',
];
const BILL_DATE_FIELDS = [
    'sbUsrRefdate',
    'sbBillDate',
    'sbBillDatetime',
    'sbDueDate',
    'sbSrcDocDate',
    'sbApprovedOn',
];
const BILL_ITEM_DATE_FIELDS = ['sbiBatchDate', 'sbiExpiryDate'];
function toDateOrNull(value, field) {
    if (value === undefined) {
        return undefined;
    }
    if (value === null || value === '') {
        return null;
    }
    const dateValue = new Date(value);
    if (Number.isNaN(dateValue.getTime())) {
        (0, module_service_utils_1.throwSalesBadRequest)('Validation failed', [
            {
                field,
                message: `${field} must be a valid ISO date`,
                code: sale_bill_error_codes_1.SaleBillErrorCode.DATE_INVALID,
            },
        ]);
    }
    return dateValue;
}
function buildDateTransforms(fields) {
    return Object.fromEntries(fields.map((field) => [field, (value) => toDateOrNull(value, field)]));
}
const BILL_DATE_TRANSFORMS = buildDateTransforms(BILL_DATE_FIELDS);
const BILL_ITEM_DATE_TRANSFORMS = buildDateTransforms(BILL_ITEM_DATE_FIELDS);
const EMPTY_LINE_CONTEXT = {
    godownById: new Map(),
    companyAllowsNegStock: null,
};
const DEFAULT_PRICE_LEVEL_SETTING_KEY = 'sales.default_price_level';
let BillService = class BillService {
    prisma;
    auditLogService;
    requestContextService;
    chargeDetailService;
    tenderDetailService;
    saleOrderService;
    quotationService;
    transportBand;
    salesContext;
    docBlocks;
    billRead;
    config;
    autoCharges;
    constructor(prisma, auditLogService, requestContextService, chargeDetailService, tenderDetailService, saleOrderService, quotationService, transportBand, salesContext, docBlocks, billRead, config, autoCharges) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContextService = requestContextService;
        this.chargeDetailService = chargeDetailService;
        this.tenderDetailService = tenderDetailService;
        this.saleOrderService = saleOrderService;
        this.quotationService = quotationService;
        this.transportBand = transportBand;
        this.salesContext = salesContext;
        this.docBlocks = docBlocks;
        this.billRead = billRead;
        this.config = config;
        this.autoCharges = autoCharges;
    }
    async save(saveBillDto) {
        this.prepareSave(saveBillDto);
        const saved = saveBillDto.sbId
            ? await this.updateBill(saveBillDto)
            : await this.createBill(saveBillDto);
        return this.getById(saved.sbId, saved.sbCompanyId, saved.sbBranchId, saved.sbAccYear);
    }
    prepareSave(saveBillDto) {
        this.ensureBillValuesAreAllowed(saveBillDto);
        stripServerOwned(saveBillDto);
        (0, bill_snapshot_1.applyChallanSourceRule)(saveBillDto);
    }
    async throwIfDuplicate(error) {
        if (await (0, bill_duplicate_helper_1.isBillNoClash)(error, this.duplicateLookups)) {
            const refno = (0, bill_duplicate_helper_1.billNoAttemptOf)(error)?.refno ?? '';
            (0, sales_errors_1.throwSalesLocked)(`Bill number ${refno} is already used in this branch this year.`, sale_bill_error_codes_1.SaleBillErrorCode.BILL_NO_TAKEN, 'sbBillRefno', { params: { refno } });
        }
        const duplicate = this.describeDuplicate(error);
        (0, module_service_utils_1.throwOnUniqueConstraintError)(error, duplicate.message, duplicate.errors);
    }
    async getById(sbId, sbCompanyId, sbBranchId, sbAccYear) {
        const record = await this.prisma.saleBill.findFirst({
            where: {
                sbId,
                sbCompanyId,
                sbBranchId,
                sbAccYear,
                sbIsDeleted: false,
            },
            include: {
                items: {
                    where: { sbiIsDeleted: false },
                    orderBy: { sbiLineNo: 'asc' },
                    include: {
                        item: {
                            select: {
                                itemNameEn: true,
                                itemGroupId: true,
                                itemBrandId: true,
                                itemSectionId: true,
                                itemCategoryId: true,
                                itemIsService: true,
                                itemAllowNegStock: true,
                            },
                        },
                        itemUnitConversion: {
                            select: { unit: { select: { unit_name: true, unit_decimal_count: true } } },
                        },
                    },
                },
            },
        });
        if (!record) {
            (0, module_service_utils_1.throwSalesNotFound)('Bill not found', 'sbId', `No active bill found with id ${sbId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        const charges = await this.chargeDetailService.getByDocument(bill_api_types_1.BILL_CHARGE_DOC_TYPE, sbId);
        const tenders = await this.tenderDetailService.getByDocument(bill_api_types_1.BILL_TENDER_SRC_MODULE, bill_api_types_1.BILL_TENDER_SRC_DOC_TYPE, sbId);
        const [godownById, companyAllowsNegStock] = await Promise.all([
            this.resolveGodowns(record.items),
            this.resolveCompanyNegStock(record.sbCompanyId),
        ]);
        const chequeById = await (0, bill_cheque_details_1.chequeDetailsFor)(this.prisma, tenders, record.sbDraftCheques);
        const payload = this.toPayload({ ...record, charges, tenders }, { godownById, companyAllowsNegStock }, chequeById);
        return this.billRead.decorate(record, payload);
    }
    async lockHeader(tx, keys) {
        const rows = await tx.$queryRaw `
      SELECT sb_id FROM sales.sale_bill
       WHERE sb_id = ${keys.sbId}::uuid AND sb_acc_year = ${keys.sbAccYear}::char(9)
         AND sb_company_id = ${keys.sbCompanyId}::uuid AND sb_branch_id = ${keys.sbBranchId}::uuid
         AND sb_is_deleted = false
       FOR UPDATE`;
        if (rows.length === 0) {
            (0, module_service_utils_1.throwSalesNotFound)('Bill not found', 'sbId', `No active bill found with id ${keys.sbId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        const record = await tx.saleBill.findFirst({
            where: { sbId: keys.sbId, sbAccYear: keys.sbAccYear, sbIsDeleted: false },
        });
        return record;
    }
    async loadParts(tx, bill) {
        const [items, charges, tenders] = await Promise.all([
            tx.saleBillItem.findMany({
                where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
                orderBy: [{ sbiLineNo: 'asc' }, { sbiSplitNo: 'asc' }],
            }),
            this.chargeDetailService.getByDocument(bill_api_types_1.BILL_CHARGE_DOC_TYPE, bill.sbId, undefined, tx),
            this.tenderDetailService.getByDocument(bill_api_types_1.BILL_TENDER_SRC_MODULE, bill_api_types_1.BILL_TENDER_SRC_DOC_TYPE, bill.sbId, tx),
        ]);
        return { items, charges, tenders };
    }
    async deleteDraft(dto) {
        const actor = this.salesContext.actor();
        const now = new Date();
        return this.prisma.$transaction(async (tx) => {
            const existing = await this.lockHeader(tx, dto);
            if (existing.sbStatus === bill_api_types_1.BILL_STATUS_POSTED) {
                (0, sales_errors_1.throwSalesLocked)('This bill is POSTED — use /bills/cancel', posting_types_1.SALES_ERROR_CODES.BILL_POSTED, 'sbId');
            }
            if (existing.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED) {
                (0, sales_errors_1.throwSalesLocked)('This bill is CANCELLED and stays on record', posting_types_1.SALES_ERROR_CODES.BILL_CANCELLED, 'sbId');
            }
            const items = await tx.saleBillItem.findMany({
                where: { sbiBillId: existing.sbId, sbiAccYear: existing.sbAccYear, sbiIsDeleted: false },
            });
            await this.softDeleteItems(tx, items, actor, now);
            const scope = this.toScope(existing);
            await this.chargeDetailService.syncDocumentCharges(tx, this.toChargeScope(scope), [], actor, bill_api_types_1.BILL_CHARGE_AUDIT);
            await this.tenderDetailService.syncDocumentTenders(tx, this.toTenderScope(scope, []), [], actor, bill_api_types_1.BILL_TENDER_AUDIT);
            await this.transportBand.remove(tx, { docType: 'SALE_BILL', docId: existing.sbId, accYear: existing.sbAccYear }, actor);
            await tx.saleBill.update({
                where: { sbId_sbAccYear: { sbId: existing.sbId, sbAccYear: existing.sbAccYear } },
                data: {
                    sbIsDeleted: true,
                    sbModifiedOn: now,
                    sbModifiedBy: await this.salesContext.actorName(tx),
                },
            });
            await this.saleOrderService.syncOrderFulfilment(tx, { refs: this.orderRefsOf(existing, items, true) }, actor, now);
            await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
                companyId: existing.sbCompanyId,
                branchId: existing.sbBranchId,
                tenantId: existing.sbTenantId,
                accYear: existing.sbAccYear,
                srcModule: bill_api_types_1.BILL_STATUS_SRC_MODULE,
                srcDocType: bill_api_types_1.BILL_STATUS_SRC_DOC_TYPE,
                srcDocId: existing.sbId,
                srcDocRefno: existing.sbBillRefno,
                event: txn_status_log_helper_1.TxnStatusEvent.DELETED,
                fromStatus: existing.sbStatus,
                toStatus: existing.sbStatus,
                changedOn: now,
                changedBy: actor,
                deviceId: existing.sbDeviceId,
                sessionId: existing.sbSessionId,
            });
            await this.auditLogService.logEntityChange({
                action: 'cancel',
                tableName: BILL_TABLE_NAME,
                screenName: BILL_AUDIT_SCREEN_NAME,
                screenType: 'transaction',
                pk: existing.sbId,
                displayName: existing.sbBillRefno || existing.sbId,
                originalRecord: this.toPayload(existing),
                modifiedRecord: null,
                userId: actor,
                notes: 'Draft bill deleted',
            }, tx);
            return { sbId: existing.sbId, deleted: true };
        });
    }
    async saveDraftCheques(tx, bill, payload, persisted) {
        const next = (0, bill_cheque_details_1.buildDraftCheques)(payload, persisted, (0, bill_cheque_details_1.readDraftCheques)(bill.sbDraftCheques));
        if (next === undefined) {
            return bill.sbDraftCheques;
        }
        const json = (0, bill_cheque_details_1.toDraftChequesJson)(next);
        await tx.saleBill.update({
            where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
            data: { sbDraftCheques: json },
        });
        return json === client_1.Prisma.DbNull ? null : json;
    }
    toScope(bill) {
        return {
            sbId: bill.sbId,
            sbCompanyId: bill.sbCompanyId,
            sbBranchId: bill.sbBranchId,
            sbTenantId: bill.sbTenantId,
            sbAccYear: bill.sbAccYear,
            sbPriceLevel: bill.sbPriceLevel,
            sbBillSlno: bill.sbBillSlno,
            sbBillDate: bill.sbBillDate,
            sbCustId: bill.sbCustId,
            sbUserId: bill.sbUserId,
            sbSessionId: bill.sbSessionId,
            sbDeviceId: bill.sbDeviceId,
        };
    }
    async createBill(saveBillDto) {
        try {
            return await this.prisma.$transaction((tx) => this.createBillInTx(tx, saveBillDto));
        }
        catch (error) {
            await this.throwIfDuplicate(error);
            throw error;
        }
    }
    async createBillInTx(tx, saveBillDto) {
        (0, bill_delivery_helper_1.assertPosDeliveryMode)(saveBillDto.sbBillMode, saveBillDto.sbDeliveryMode);
        saveBillDto.sbSessionId = await (0, till_session_id_1.tillSessionIdOrNull)(tx, saveBillDto.sbSessionId);
        const normalizedCustName = (0, module_service_utils_1.normalizeRequiredText)(saveBillDto.sbCustName ?? '', 'sbCustName');
        const now = new Date();
        const createdBy = (0, module_service_utils_1.resolveActor)(saveBillDto.sbCreatedBy, this.requestContextService.getUserId());
        const billDate = saveBillDto.sbBillDate ? new Date(saveBillDto.sbBillDate) : now;
        await this.ensurePosStateExists(tx, saveBillDto);
        const settings = await this.salesContext.settings(saveBillDto.sbCompanyId, saveBillDto.sbBranchId);
        const vchrTypeId = await (0, bill_voucher_type_helper_1.resolveBillVoucherType)(tx, (companyId, branchId, deviceId, keys) => this.salesContext.values(companyId, branchId, deviceId, keys), saveBillDto, { offlineSite: (0, offline_site_1.isOfflineSite)(this.config) });
        const billNumber = await (0, voucher_sequence_helper_1.allocateVoucherNumber)(tx, {
            vchrTypeId,
            companyId: saveBillDto.sbCompanyId,
            branchId: saveBillDto.sbBranchId,
            accYear: saveBillDto.sbAccYear,
            deviceCode: (0, bill_voucher_type_helper_1.billSeriesDeviceCode)({
                vchrTypeId,
                billMode: saveBillDto.sbBillMode,
                posSeriesPerDevice: settings.posSeriesPerDevice,
                deviceId: saveBillDto.sbDeviceId,
                formatPrintsDevice: await (0, bill_voucher_type_helper_1.billTypePrintsDevice)(tx, vchrTypeId),
            }),
            documentDate: billDate,
        });
        const data = {
            sbCompanyId: saveBillDto.sbCompanyId,
            sbBranchId: saveBillDto.sbBranchId,
            sbTenantId: saveBillDto.sbTenantId,
            sbAccYear: saveBillDto.sbAccYear,
            sbCounterId: saveBillDto.sbCounterId,
            sbDeviceType: saveBillDto.sbDeviceType,
            sbDeviceId: saveBillDto.sbDeviceId,
            sbPriceLevel: saveBillDto.sbPriceLevel,
            sbVchrTypeId: vchrTypeId,
            sbBillSlno: billNumber.lastNo,
            sbBillRefno: billNumber.refno,
            sbBillDate: billDate,
            sbCustId: saveBillDto.sbCustId,
            sbCustName: normalizedCustName,
            sbUserId: saveBillDto.sbUserId,
            sbCreatedOn: now,
            sbCreatedBy: createdBy,
            sbStatus: bill_api_types_1.BILL_STATUS_DRAFT,
            sbRevisionNo: 1,
        };
        await this.resolveLineSources(tx, saveBillDto);
        this.applyOptionalFields(data, saveBillDto);
        Object.assign(data, await this.autoCharges.stampFor(saveBillDto.sbCompanyId, saveBillDto.sbBranchId));
        saveBillDto.charges = (0, bill_auto_charges_service_1.dropZeroCharges)(saveBillDto.charges);
        data.sbCustName = normalizedCustName;
        data.sbBillDate = billDate;
        data.sbDeliveryMode = await (0, bill_delivery_helper_1.resolveBillDeliveryMode)(tx, {
            billMode: saveBillDto.sbBillMode,
            vchrTypeId,
            requested: saveBillDto.sbDeliveryMode,
            srcDocType: saveBillDto.sbSrcDocType,
            srcDocId: saveBillDto.sbSrcDocId,
            items: saveBillDto.items,
        });
        await this.applyCustomerSnapshot(tx, data, saveBillDto, settings.defaultCustomerId);
        const created = await tx.saleBill.create({ data }).catch((error) => {
            (0, bill_duplicate_helper_1.recordBillNoAttempt)(error, {
                companyId: data.sbCompanyId,
                branchId: data.sbBranchId,
                accYear: data.sbAccYear,
                refno: billNumber.refno,
            });
            throw error;
        });
        const scope = this.toScope(created);
        const items = await this.syncItems(tx, scope, saveBillDto.items, createdBy);
        await this.assertLineGodownsInBranch(tx, created.sbBranchId, items);
        await this.assertLineItemsForSale(tx, items, []);
        await this.fillChargeTypes(tx, saveBillDto.charges);
        const charges = await this.chargeDetailService.syncDocumentCharges(tx, this.toChargeScope(scope), saveBillDto.charges, createdBy, bill_api_types_1.BILL_CHARGE_AUDIT);
        await this.assertCarriedRows(tx, created, items, bill_carried_rows_1.NOTHING_HELD);
        await this.assertRateDiscountLock(tx, await this.rateLockUserOf(tx), created, items, null);
        const tenders = await this.tenderDetailService.syncDocumentTenders(tx, this.toTenderScope(scope, saveBillDto.tenders), (0, bill_temp_credit_1.encodeTempCreditTenders)(saveBillDto.tenders), createdBy, bill_api_types_1.BILL_TENDER_AUDIT);
        const draftCheques = await this.saveDraftCheques(tx, created, saveBillDto.tenders, tenders);
        await this.validateDraftAdjustments(tx, created, saveBillDto.adjustments);
        await this.writeTransportBand(tx, created, saveBillDto, createdBy, now);
        const stood = await this.checkCharges(tx, created, items, null, saveBillDto.sbShipAddrId);
        await this.saleOrderService.syncOrderFulfilment(tx, { refs: this.draftOrderRefsOf(created, items) }, createdBy, now);
        await this.quotationService.syncQuotationConversion(tx, { refs: this.toQuotationRefs(created) }, createdBy, now);
        await this.logStatusChange(tx, created, null, createdBy, now, null);
        const payload = this.toPayload({
            ...stood.bill,
            sbDraftCheques: draftCheques,
            items: stood.items,
            charges,
            tenders,
        });
        await this.auditLogService.logEntityChange({
            action: 'New',
            tableName: BILL_TABLE_NAME,
            screenName: BILL_AUDIT_SCREEN_NAME,
            screenType: 'transaction',
            pk: payload.sbId,
            displayName: payload.sbBillRefno || payload.sbId,
            originalRecord: null,
            modifiedRecord: payload,
            userId: createdBy,
            notes: 'Bill created',
        }, tx);
        return stood.bill;
    }
    async updateBill(saveBillDto) {
        try {
            return await this.prisma.$transaction((tx) => this.updateBillInTx(tx, saveBillDto));
        }
        catch (error) {
            await this.throwIfDuplicate(error);
            throw error;
        }
    }
    async updateBillInTx(tx, saveBillDto) {
        saveBillDto.sbSessionId = await (0, till_session_id_1.tillSessionIdOrNull)(tx, saveBillDto.sbSessionId);
        const sbId = saveBillDto.sbId;
        const existing = await tx.saleBill.findFirst({
            where: { sbId, sbIsDeleted: false },
        });
        if (!existing) {
            (0, module_service_utils_1.throwSalesNotFound)('Bill not found', 'sbId', `No active bill found with id ${sbId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        if (existing.sbStatus === bill_api_types_1.BILL_STATUS_POSTED) {
            (0, sales_errors_1.throwSalesLocked)('This bill is POSTED — use /bills/amend', posting_types_1.SALES_ERROR_CODES.BILL_POSTED, 'sbId');
        }
        if (existing.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED) {
            (0, sales_errors_1.throwSalesLocked)('This bill is CANCELLED and cannot be edited', posting_types_1.SALES_ERROR_CODES.BILL_CANCELLED, 'sbId');
        }
        const now = new Date();
        const modifiedBy = (0, module_service_utils_1.resolveActor)(saveBillDto.sbModifiedBy, this.requestContextService.getUserId());
        const { updated } = await this.applySaveInTx(tx, existing, saveBillDto, modifiedBy, now);
        return updated;
    }
    async applySaveInTx(tx, existing, saveBillDto, modifiedBy, now, opts = {}) {
        (0, bill_voucher_type_helper_1.assertBillTypeAtSite)(existing, { offlineSite: (0, offline_site_1.isOfflineSite)(this.config) });
        (0, bill_voucher_type_helper_1.assertBillTypeUnchanged)(existing, saveBillDto.sbVchrTypeId);
        const settings = await this.salesContext.settings(existing.sbCompanyId, existing.sbBranchId);
        const chargesBefore = existing.sbChargesStamped
            ? await this.autoCharges.readBefore(tx, {
                sbId: existing.sbId,
                sbAccYear: existing.sbAccYear,
            })
            : null;
        if (existing.sbChargesStamped) {
            saveBillDto.charges = (0, bill_auto_charges_service_1.dropZeroCharges)(saveBillDto.charges);
        }
        const data = {
            sbModifiedOn: now,
            sbModifiedBy: modifiedBy,
        };
        await this.resolveLineSources(tx, saveBillDto);
        this.applyOptionalFields(data, saveBillDto);
        const billModeNow = saveBillDto.sbBillMode ?? existing.sbBillMode;
        if ((billModeNow ?? '').toUpperCase() === 'POS' ||
            (saveBillDto.sbDeliveryMode !== undefined && saveBillDto.sbDeliveryMode !== null)) {
            data.sbDeliveryMode = await (0, bill_delivery_helper_1.resolveBillDeliveryMode)(tx, {
                billMode: billModeNow,
                vchrTypeId: existing.sbVchrTypeId,
                requested: saveBillDto.sbDeliveryMode,
            });
        }
        await this.ensurePosStateExists(tx, saveBillDto);
        await this.applyCustomerSnapshot(tx, data, saveBillDto, settings.defaultCustomerId);
        const updated = await tx.saleBill.update({
            where: { sbId_sbAccYear: { sbId: existing.sbId, sbAccYear: existing.sbAccYear } },
            data,
        });
        const scope = this.toScope(updated);
        const priorItems = await tx.saleBillItem.findMany({
            where: { sbiBillId: existing.sbId, sbiIsDeleted: false },
        });
        const lockUser = await this.rateLockUserOf(tx);
        const priorCharges = lockUser ? await this.storedCharges(tx, existing.sbId) : [];
        const heldCarry = (0, bill_carried_rows_1.heldBeforeOf)(await (0, bill_carried_rows_1.readBillCarriedRows)(tx, existing.sbId));
        const items = await this.syncItems(tx, scope, saveBillDto.items, modifiedBy);
        await this.assertLineGodownsInBranch(tx, updated.sbBranchId, items);
        await this.assertLineItemsForSale(tx, items, priorItems);
        await this.fillChargeTypes(tx, saveBillDto.charges);
        const charges = await this.chargeDetailService.syncDocumentCharges(tx, this.toChargeScope(scope), saveBillDto.charges, modifiedBy, bill_api_types_1.BILL_CHARGE_AUDIT);
        await this.assertCarriedRows(tx, updated, items, heldCarry);
        await this.assertRateDiscountLock(tx, lockUser, updated, items, {
            items: priorItems,
            charges: priorCharges,
            header: existing,
        });
        const tenders = await this.tenderDetailService.syncDocumentTenders(tx, this.toTenderScope(scope, saveBillDto.tenders), (0, bill_temp_credit_1.encodeTempCreditTenders)(saveBillDto.tenders), modifiedBy, bill_api_types_1.BILL_TENDER_AUDIT);
        const draftCheques = await this.saveDraftCheques(tx, updated, saveBillDto.tenders, tenders);
        await this.validateDraftAdjustments(tx, updated, saveBillDto.adjustments);
        await this.writeTransportBand(tx, updated, saveBillDto, modifiedBy, now);
        const stood = await this.checkCharges(tx, updated, items, chargesBefore, saveBillDto.sbShipAddrId, opts.amend);
        await this.saleOrderService.syncOrderFulfilment(tx, {
            refs: [
                ...this.orderRefsOf(existing, priorItems, true),
                ...this.draftOrderRefsOf(updated, items),
            ],
        }, modifiedBy, now);
        await this.quotationService.syncQuotationConversion(tx, { refs: [...this.toQuotationRefs(existing), ...this.toQuotationRefs(updated)] }, modifiedBy, now);
        const payload = this.toPayload({
            ...stood.bill,
            sbDraftCheques: draftCheques,
            items: stood.items,
            charges,
            tenders,
        });
        await this.auditLogService.logEntityChange({
            action: 'update',
            tableName: BILL_TABLE_NAME,
            screenName: BILL_AUDIT_SCREEN_NAME,
            screenType: 'transaction',
            pk: existing.sbId,
            displayName: payload.sbBillRefno || payload.sbId,
            originalRecord: this.toPayload(existing),
            modifiedRecord: payload,
            userId: modifiedBy,
            notes: opts.notes ?? 'Bill updated',
        }, tx);
        return {
            updated: { ...stood.bill, sbDraftCheques: draftCheques },
            items: stood.items,
        };
    }
    async checkCharges(tx, bill, items, before, sentShipAddrId, amend = false) {
        if (!bill.sbChargesStamped) {
            return { bill, items };
        }
        const kept = await this.autoCharges.checkAndKeep(tx, { sbId: bill.sbId, sbAccYear: bill.sbAccYear }, before, sentShipAddrId, amend);
        if (!kept) {
            return { bill, items };
        }
        const { sbFreightKm, sbFreightRatePerKg, kgByLine } = kept;
        return {
            bill: { ...bill, sbFreightKm, sbFreightRatePerKg },
            items: items.map((i) => ({ ...i, sbiKgPerUnit: kgByLine.get(i.sbiId) ?? null })),
        };
    }
    async rateLockUserOf(tx) {
        const user = await (0, bill_rate_discount_lock_1.readRateLockUser)(tx, this.requestContextService.getUserId());
        return (0, bill_rate_discount_lock_1.isLockExempt)(user) ? null : user;
    }
    storedCharges(tx, sbId) {
        return tx.transactionChargeDetail.findMany({
            where: {
                cdDocType: bill_api_types_1.BILL_CHARGE_DOC_TYPE,
                cdDocId: sbId,
                cdIsDeleted: false,
                cdIsActive: true,
            },
        });
    }
    async assertRateDiscountLock(tx, user, bill, items, prior) {
        if (!user) {
            return;
        }
        const charges = await this.storedCharges(tx, bill.sbId);
        const header = (0, bill_rate_discount_lock_1.lockHeaderOf)(bill);
        const refusals = await (0, bill_rate_discount_lock_1.rateDiscountRefusalsFor)(tx, user, {
            header,
            lines: items.map(bill_rate_discount_lock_1.lockLineOfStored),
            charges: charges.map(bill_rate_discount_lock_1.lockChargeOf),
            priorLines: (prior?.items ?? []).map(bill_rate_discount_lock_1.lockLineOfStored),
            priorCharges: (prior?.charges ?? []).map(bill_rate_discount_lock_1.lockChargeOf),
            priorHeaderDisc: prior ? (0, bill_rate_discount_lock_1.lockHeaderOf)(prior.header).headerDisc : new client_1.Prisma.Decimal(0),
            priorHeaderLevel: prior ? prior.header.sbPriceLevel : null,
        }, this.lockOptions());
        (0, bill_rate_discount_lock_1.throwRateDiscountRefusals)(refusals);
    }
    async assertCarriedRows(tx, bill, items, held) {
        const refusals = await (0, bill_carried_rows_1.billCarriedRowRefusals)(tx, bill.sbId, {
            srcDocType: bill.sbSrcDocType,
            srcDocId: bill.sbSrcDocId,
            lines: items.map((i) => ({
                srcDocType: i.sbiSrcDocType,
                srcDocId: i.sbiSrcDocId,
                srcItemId: i.sbiSrcItemId,
            })),
        }, { held: held.amounts, stood: held.amounts, heldTypes: held.types });
        if (refusals.length > 0) {
            (0, sales_errors_1.throwSalesRefusals)('Bill cannot be saved', refusals);
        }
    }
    async carriedRowsDryRun(tx, dto, chargeTypes = new Map(), overCarried) {
        const existing = dto.sbId
            ? await tx.saleBill.findFirst({ where: { sbId: dto.sbId, sbIsDeleted: false } })
            : null;
        const stored = existing ? await this.storedCharges(tx, existing.sbId) : [];
        const was = new Map(stored.map((c) => [c.cdId, c]));
        const sent = dto.charges === undefined
            ? stored.map((c) => ({
                type: c.cdType,
                role: c.cdRole,
                srcCdId: c.cdSrcCdId,
                chgId: c.cdChgId,
                name: c.cdChgName,
                amount: c.cdAmount,
            }))
            : dto.charges
                .filter((c) => c.cdIsActive !== false)
                .map((c) => {
                const prior = c.cdId ? was.get(c.cdId) : undefined;
                return {
                    type: c.cdType ||
                        (c.cdChgId ? chargeTypes.get(c.cdChgId) : undefined) ||
                        prior?.cdType ||
                        null,
                    role: c.cdRole !== undefined ? c.cdRole : (prior?.cdRole ?? null),
                    srcCdId: c.cdSrcCdId !== undefined ? c.cdSrcCdId : (prior?.cdSrcCdId ?? null),
                    chgId: c.cdChgId ?? prior?.cdChgId ?? null,
                    name: c.cdChgName ?? prior?.cdChgName ?? null,
                    amount: c.cdAmount !== undefined ? c.cdAmount : (prior?.cdAmount ?? 0),
                };
            });
        const rows = sent
            .map((c) => ({ ...c, amount: new client_1.Prisma.Decimal(c.amount ?? 0).abs() }))
            .filter((c) => !!c.srcCdId && !c.amount.isZero());
        if (rows.length === 0) {
            return [];
        }
        const masterRoles = await (0, bill_auto_charges_reader_1.readChargeRoles)(tx, rows.map((r) => r.chgId).filter((id) => !!id));
        const before = (0, bill_carried_rows_1.heldBeforeOf)(stored.map((c) => ({ srcCdId: c.cdSrcCdId, amount: c.cdAmount, type: c.cdType })));
        const stood = before.amounts;
        const posted = existing?.sbStatus === bill_api_types_1.BILL_STATUS_POSTED;
        const lines = dto.items !== undefined
            ? dto.items.map((i) => ({
                srcDocType: i.sbiSrcDocType ?? null,
                srcDocId: i.sbiSrcDocId ?? null,
                srcItemId: i.sbiSrcItemId ?? null,
            }))
            : existing
                ? (await tx.saleBillItem.findMany({
                    where: { sbiBillId: existing.sbId, sbiIsDeleted: false },
                })).map((i) => ({
                    srcDocType: i.sbiSrcDocType,
                    srcDocId: i.sbiSrcDocId,
                    srcItemId: i.sbiSrcItemId,
                }))
                : [];
        const refusals = (0, bill_carried_rows_1.carriedRowRefusals)({
            rows: rows.map((r) => ({
                ...r,
                role: (0, charge_carry_service_1.chargeRoleText)(r.chgId ? masterRoles.get(r.chgId) : null, r.role),
            })),
            sources: await (0, bill_carried_rows_1.readCarriedSources)(tx, rows.map((r) => r.srcCdId)),
            orderIds: await (0, bill_carried_rows_1.readBillOrderIds)(tx, {
                srcDocType: dto.sbSrcDocType !== undefined ? dto.sbSrcDocType : existing?.sbSrcDocType,
                srcDocId: dto.sbSrcDocId !== undefined ? dto.sbSrcDocId : existing?.sbSrcDocId,
                lines,
            }),
            held: posted ? stood : undefined,
            stood,
            heldTypes: posted ? before.types : undefined,
        });
        if (refusals.length > 0 || !overCarried) {
            return refusals;
        }
        const over = await overCarried(tx, rows.map((r) => ({ srcChargeId: r.srcCdId, srcAccYear: null, amount: r.amount.toNumber() })), { held: posted ? stood : undefined, postedBillId: posted ? existing?.sbId : undefined });
        return over.map((o) => {
            const charge = rows.find((r) => r.srcCdId === o.srcChargeId)?.name?.trim() || 'charge';
            return {
                code: posting_types_1.SALES_ERROR_CODES.CHARGE_OVER_CARRY,
                message: `${charge} ${(0, charge_carry_service_1.overCarriedText)(o)}`,
                field: 'charges',
                params: { charge },
            };
        });
    }
    async rateDiscountDryRun(tx, dto, chargeTypes) {
        const user = await this.rateLockUserOf(tx);
        if (!user) {
            return [];
        }
        const existing = dto.sbId
            ? await tx.saleBill.findFirst({ where: { sbId: dto.sbId, sbIsDeleted: false } })
            : null;
        const priorItems = existing
            ? await tx.saleBillItem.findMany({ where: { sbiBillId: existing.sbId, sbiIsDeleted: false } })
            : [];
        const priorCharges = existing ? await this.storedCharges(tx, existing.sbId) : [];
        const headerLevel = dto.sbPriceLevel ?? existing?.sbPriceLevel ?? 1;
        const header = (0, bill_rate_discount_lock_1.lockHeaderOf)({
            sbCompanyId: dto.sbCompanyId,
            sbBranchId: dto.sbBranchId,
            sbDeviceId: dto.sbDeviceId ?? existing?.sbDeviceId ?? null,
            sbPriceLevel: headerLevel,
            sbCustId: dto.sbCustId !== undefined ? dto.sbCustId : (existing?.sbCustId ?? null),
            sbBillDate: dto.sbBillDate ??
                existing?.sbBillDate ??
                (await (0, business_day_1.businessTodayFor)(tx, { companyId: dto.sbCompanyId, branchId: dto.sbBranchId })),
            sbDiscAlterBase: dto.sbDiscAlterBase !== undefined
                ? dto.sbDiscAlterBase
                : (existing?.sbDiscAlterBase ?? null),
            sbAddlDisc1: dto.sbAddlDisc1 !== undefined ? dto.sbAddlDisc1 : existing?.sbAddlDisc1,
            sbAddlDisc2: dto.sbAddlDisc2 !== undefined ? dto.sbAddlDisc2 : existing?.sbAddlDisc2,
            sbCashDisc: dto.sbCashDisc !== undefined ? dto.sbCashDisc : existing?.sbCashDisc,
        });
        const refusals = await (0, bill_rate_discount_lock_1.rateDiscountRefusalsFor)(tx, user, {
            header,
            lines: dto.items !== undefined
                ? dto.items.map((line, index) => (0, bill_rate_discount_lock_1.lockLineOfDto)(line, index, headerLevel))
                : priorItems.map(bill_rate_discount_lock_1.lockLineOfStored),
            charges: dto.charges !== undefined
                ? dto.charges.map((c) => (0, bill_rate_discount_lock_1.lockChargeOf)({
                    ...c,
                    cdType: c.cdType ?? (c.cdChgId ? chargeTypes.get(c.cdChgId) : undefined) ?? 'ADD',
                }))
                : priorCharges.map(bill_rate_discount_lock_1.lockChargeOf),
            priorLines: priorItems.map(bill_rate_discount_lock_1.lockLineOfStored),
            priorCharges: priorCharges.map(bill_rate_discount_lock_1.lockChargeOf),
            priorHeaderDisc: existing ? (0, bill_rate_discount_lock_1.lockHeaderOf)(existing).headerDisc : new client_1.Prisma.Decimal(0),
            priorHeaderLevel: existing ? existing.sbPriceLevel : null,
        }, this.lockOptions());
        return (0, bill_rate_discount_lock_1.asSalesRefusals)(refusals);
    }
    lockOptions() {
        return {
            qtyPriceSetting: this.qtyPriceSetting(),
            defaultPriceLevel: async (header) => {
                const values = await this.salesContext.values(header.companyId, header.branchId, header.deviceId, [DEFAULT_PRICE_LEVEL_SETTING_KEY]);
                const level = Number(values[DEFAULT_PRICE_LEVEL_SETTING_KEY]);
                return Number.isInteger(level) && level > 0 ? level : null;
            },
        };
    }
    qtyPriceSetting() {
        return {
            resolveEffective: async (scope) => scope.companyId && scope.branchId
                ? [
                    {
                        asdKey: qty_slab_rules_1.APPLY_QTY_PRICES_SETTING_KEY,
                        value: await this.salesContext.setting(scope.companyId, scope.branchId, qty_slab_rules_1.APPLY_QTY_PRICES_SETTING_KEY),
                    },
                ]
                : [],
        };
    }
    async applyCustomerSnapshot(tx, data, dto, walkInCustomerId) {
        const custId = dto.sbCustId;
        if (!custId || dto.custOverride || custId === walkInCustomerId) {
            return;
        }
        const cus = await tx.customer.findFirst({
            where: { cusId: custId },
            select: {
                cusName: true,
                cusAddr1: true,
                cusAddr2: true,
                cusAddr3: true,
                cusCity: true,
                cusPin: true,
                cusPhone1: true,
                cusGstNo: true,
                cusGstType: true,
                cusStateCode: true,
                cusStateName: true,
                cusPanNo: true,
            },
        });
        if (!cus) {
            (0, module_service_utils_1.throwSalesBadRequest)('Customer does not exist', [
                {
                    field: 'sbCustId',
                    message: `No customer found with id ${custId}`,
                    code: sale_bill_error_codes_1.SaleBillErrorCode.CUSTOMER_NOT_FOUND,
                },
            ]);
        }
        const addr = [cus.cusAddr1, cus.cusAddr2, cus.cusAddr3].filter((a) => a?.trim()).join(', ');
        const d = data;
        d.sbCustName = cus.cusName ?? d.sbCustName;
        d.sbCustAddr = addr || null;
        d.sbCustPlace = cus.cusCity ?? null;
        d.sbCustPin = cus.cusPin ?? null;
        d.sbCustPhone = cus.cusPhone1 ?? null;
        d.sbCustGstin = cus.cusGstNo ?? null;
        d.sbCustGstType = cus.cusGstType ?? null;
        d.sbCustStcd = cus.cusStateCode ?? null;
        d.sbStateName = cus.cusStateName ?? null;
        if (dto.sbCustPan === undefined && cus.cusPanNo) {
            d.sbCustPan = cus.cusPanNo;
        }
    }
    async writeTransportBand(tx, bill, dto, actor, now) {
        const input = (0, bill_transport_input_1.flatTransportOf)(dto);
        if (!transport_band_service_1.TransportBandService.hasContent(input)) {
            return;
        }
        await this.transportBand.write(tx, {
            docType: 'SALE_BILL',
            docId: bill.sbId,
            accYear: bill.sbAccYear,
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            tenantId: bill.sbTenantId,
            docRefno: bill.sbBillRefno,
        }, input, actor, { gdrId: bill.sbDocRegisterId, now });
    }
    async validateDraftAdjustments(tx, bill, adjustments) {
        if (adjustments === undefined || adjustments.length === 0) {
            return;
        }
        const partyId = this.requireCustomerLedgerId(bill.sbCustId, 'adjustments');
        for (const [index, adj] of adjustments.entries()) {
            const [credit] = await tx.$queryRaw `
        SELECT abl_party_id, abl_dr_cr, abl_pending_amount
          FROM accounts.acc_bill_balance
         WHERE abl_id = ${adj.againstBillId}::uuid AND abl_acc_year = ${adj.againstBillAccYear}::bpchar
           AND abl_company_id = ${bill.sbCompanyId}::uuid AND abl_is_deleted = false AND abl_is_active = true`;
            if (!credit || credit.abl_party_id !== partyId || credit.abl_dr_cr.trim() !== 'CR') {
                (0, module_service_utils_1.throwSalesBadRequest)('Bill cannot be saved', [
                    {
                        field: `adjustments[${index}].againstBillId`,
                        message: `No open credit ${adj.againstBillId} belongs to this customer`,
                        code: sale_bill_error_codes_1.SaleBillErrorCode.ADJUSTMENT_CREDIT_NOT_FOUND,
                    },
                ]);
            }
            if ((0, sales_doc_utils_1.num)(credit.abl_pending_amount) + 0.005 < (0, sales_doc_utils_1.num)(adj.amount)) {
                (0, module_service_utils_1.throwSalesBadRequest)('Bill cannot be saved', [
                    {
                        field: `adjustments[${index}].amount`,
                        message: `Credit has only ${(0, sales_doc_utils_1.num)(credit.abl_pending_amount)} pending`,
                        code: sale_bill_error_codes_1.SaleBillErrorCode.ADJUSTMENT_OVER_PENDING,
                    },
                ]);
            }
        }
        const split = (0, bill_adjustment_helper_1.splitSetOffs)(adjustments, await (0, bill_adjustment_helper_1.loadSetOffCredits)(tx, adjustments));
        const errors = [];
        for (const [field, total, declared, kind] of [
            ['sbAdvanceAmt', split.advance, (0, sales_doc_utils_1.num)(bill.sbAdvanceAmt), 'advance'],
            ['sbNoteAdjAmt', split.note, (0, sales_doc_utils_1.num)(bill.sbNoteAdjAmt), 'credit-note'],
        ]) {
            if (Math.abs(declared - total) > 0.01) {
                errors.push({
                    field,
                    message: `${kind} adjustments total ${total.toFixed(2)} but ${field} says ${declared.toFixed(2)}`,
                    code: sale_bill_error_codes_1.SaleBillErrorCode.ADJUSTMENT_TOTAL_MISMATCH,
                });
            }
        }
        if (errors.length > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Bill cannot be saved', errors);
        }
    }
    async syncItems(tx, scope, inputItems, actorId) {
        const existing = await tx.saleBillItem.findMany({
            where: { sbiBillId: scope.sbId, sbiIsDeleted: false },
            orderBy: { sbiLineNo: 'asc' },
        });
        if (inputItems === undefined) {
            return existing;
        }
        await (0, source_lines_1.resolveSourceLines)(tx, inputItems, source_lines_1.BILL_SOURCE_KEYS, ['SALES_ORDER', 'DELIVERY_CHALLAN']);
        const existingMap = new Map(existing.map((item) => [item.sbiId, item]));
        const now = new Date();
        const resolvedItems = inputItems.map((inputItem, index) => ({
            inputItem,
            lineNo: inputItem.sbiLineNo ?? index + 1,
        }));
        const seenLineNos = new Set();
        const keptIds = new Set();
        for (const { inputItem, lineNo } of resolvedItems) {
            if (seenLineNos.has(lineNo)) {
                (0, module_service_utils_1.throwSalesConflict)('Duplicate bill line number is not allowed', [
                    {
                        field: 'sbiLineNo',
                        message: `A bill line already exists with line number ${lineNo}`,
                        code: posting_types_1.SALES_ERROR_CODES.LINE_NO_DUPLICATE,
                    },
                ]);
            }
            seenLineNos.add(lineNo);
            if (inputItem.sbiId) {
                if (!existingMap.has(inputItem.sbiId)) {
                    (0, module_service_utils_1.throwSalesNotFound)('Bill item not found', 'sbiId', `No active bill line found with id ${inputItem.sbiId} on this bill`, posting_types_1.SALES_ERROR_CODES.LINE_NOT_FOUND);
                }
                if (keptIds.has(inputItem.sbiId)) {
                    (0, module_service_utils_1.throwSalesConflict)('The same bill line is sent twice', [
                        {
                            field: 'sbiId',
                            message: `Two rows of this save name the same bill line ${inputItem.sbiId}`,
                            code: posting_types_1.SALES_ERROR_CODES.LINE_NO_DUPLICATE,
                        },
                    ]);
                }
                keptIds.add(inputItem.sbiId);
            }
        }
        await this.softDeleteItems(tx, existing.filter((item) => !keptIds.has(item.sbiId)), actorId, now);
        const reordersItems = resolvedItems.some(({ inputItem, lineNo }) => inputItem.sbiId !== undefined && existingMap.get(inputItem.sbiId)?.sbiLineNo !== lineNo);
        if (reordersItems && keptIds.size > 0) {
            await tx.saleBillItem.updateMany({
                where: { sbiId: { in: [...keptIds] } },
                data: { sbiLineNo: { increment: Math.max(...seenLineNos) + 1 } },
            });
        }
        const itemTaxIds = await this.loadItemTaxIds(tx, resolvedItems.map(({ inputItem }) => inputItem.sbiItemId));
        const persisted = [];
        for (const { inputItem, lineNo } of resolvedItems) {
            if (inputItem.sbiId) {
                const existingItem = existingMap.get(inputItem.sbiId);
                this.ensureBillItemValuesAreAllowed(inputItem, existingItem);
                const updateData = {
                    sbiLineNo: lineNo,
                    sbiSplitNo: inputItem.sbiSplitNo ?? existingItem.sbiSplitNo,
                    sbiItemId: inputItem.sbiItemId ?? existingItem.sbiItemId,
                    sbiItemUnitId: inputItem.sbiItemUnitId ?? existingItem.sbiItemUnitId,
                    sbiGodownId: inputItem.sbiGodownId ?? existingItem.sbiGodownId,
                    sbiStockId: inputItem.sbiStockId ?? existingItem.sbiStockId,
                    sbiPriceLevel: lineLevelOf(inputItem.sbiPriceLevel, scope.sbPriceLevel),
                    sbiTaxId: itemTaxIds.get(inputItem.sbiItemId ?? existingItem.sbiItemId) ?? existingItem.sbiTaxId,
                    sbiModifiedOn: now,
                    sbiModifiedBy: (0, module_service_utils_1.resolveActor)(inputItem.sbiModifiedBy, actorId),
                };
                (0, module_service_utils_1.applyPresentFields)(updateData, inputItem, BILL_ITEM_OPTIONAL_FIELDS, BILL_ITEM_DATE_TRANSFORMS);
                const updated = await tx.saleBillItem.update({
                    where: {
                        sbiId_sbiAccYear: { sbiId: inputItem.sbiId, sbiAccYear: existingItem.sbiAccYear },
                    },
                    data: updateData,
                });
                await this.auditLogService.logEntityChange({
                    action: 'update',
                    tableName: BILL_ITEM_TABLE_NAME,
                    screenName: BILL_AUDIT_SCREEN_NAME,
                    screenType: 'transaction',
                    pk: updated.sbiId,
                    displayName: `Line ${updated.sbiLineNo}`,
                    originalRecord: this.toItemPayload(existingItem),
                    modifiedRecord: this.toItemPayload(updated),
                    userId: (0, module_service_utils_1.resolveActor)(inputItem.sbiModifiedBy, actorId),
                    notes: 'Bill item updated',
                }, tx);
                persisted.push(updated);
                continue;
            }
            this.ensureBillItemValuesAreAllowed(inputItem, undefined);
            const createData = {
                sbiBillId: scope.sbId,
                sbiCompanyId: inputItem.sbiCompanyId ?? scope.sbCompanyId,
                sbiBranchId: inputItem.sbiBranchId ?? scope.sbBranchId,
                sbiTenantId: inputItem.sbiTenantId ?? scope.sbTenantId,
                sbiAccYear: inputItem.sbiAccYear ?? scope.sbAccYear,
                sbiLineNo: lineNo,
                sbiSplitNo: inputItem.sbiSplitNo ?? 1,
                sbiItemId: this.requireItemField(inputItem.sbiItemId, 'sbiItemId'),
                sbiItemUnitId: this.requireItemField(inputItem.sbiItemUnitId, 'sbiItemUnitId'),
                sbiGodownId: this.requireItemField(inputItem.sbiGodownId, 'sbiGodownId'),
                sbiStockId: inputItem.sbiStockId ?? null,
                sbiPriceLevel: lineLevelOf(inputItem.sbiPriceLevel, scope.sbPriceLevel),
                sbiTaxId: itemTaxIds.get(inputItem.sbiItemId ?? '') ?? null,
                sbiCreatedOn: now,
                sbiCreatedBy: (0, module_service_utils_1.resolveActor)(inputItem.sbiCreatedBy, actorId),
            };
            (0, module_service_utils_1.applyPresentFields)(createData, inputItem, BILL_ITEM_OPTIONAL_FIELDS, BILL_ITEM_DATE_TRANSFORMS);
            const created = await tx.saleBillItem.create({ data: createData });
            await this.auditLogService.logEntityChange({
                action: 'New',
                tableName: BILL_ITEM_TABLE_NAME,
                screenName: BILL_AUDIT_SCREEN_NAME,
                screenType: 'transaction',
                pk: created.sbiId,
                displayName: `Line ${created.sbiLineNo}`,
                originalRecord: null,
                modifiedRecord: this.toItemPayload(created),
                userId: created.sbiCreatedBy,
                notes: 'Bill item created',
            }, tx);
            persisted.push(created);
        }
        return persisted.sort((left, right) => left.sbiLineNo - right.sbiLineNo);
    }
    async loadItemTaxIds(tx, itemIds) {
        const ids = [...new Set(itemIds.filter((id) => !!id))];
        if (ids.length === 0) {
            return new Map();
        }
        const rows = await tx.itemMaster.findMany({
            where: { itemId: { in: ids }, itemDefaultTaxId: { not: null } },
            select: { itemId: true, itemDefaultTaxId: true },
        });
        return new Map(rows.map((r) => [r.itemId, r.itemDefaultTaxId]));
    }
    async softDeleteItems(tx, removed, actorId, now) {
        for (const removedItem of removed) {
            const deleted = await tx.saleBillItem.update({
                where: {
                    sbiId_sbiAccYear: { sbiId: removedItem.sbiId, sbiAccYear: removedItem.sbiAccYear },
                },
                data: {
                    sbiIsDeleted: true,
                    sbiModifiedOn: now,
                    sbiModifiedBy: actorId,
                },
            });
            await this.auditLogService.logEntityChange({
                action: 'cancel',
                tableName: BILL_ITEM_TABLE_NAME,
                screenName: BILL_AUDIT_SCREEN_NAME,
                screenType: 'transaction',
                pk: deleted.sbiId,
                displayName: `Line ${removedItem.sbiLineNo}`,
                originalRecord: this.toItemPayload(removedItem),
                modifiedRecord: this.toItemPayload(deleted),
                userId: actorId,
                notes: 'Bill item soft deleted',
            }, tx);
        }
    }
    async assertLineGodownsInBranch(tx, branchId, items) {
        const refusals = await (0, bill_line_godown_rule_1.billLineGodownRefusals)(tx, branchId, items.map((i) => ({ lineNo: i.sbiLineNo, godownId: i.sbiGodownId })));
        if (refusals.length > 0) {
            (0, sales_errors_1.throwSalesRefusals)('Bill cannot be saved', refusals);
        }
    }
    async assertLineItemsForSale(tx, items, prior) {
        const refusals = await (0, bill_line_sale_item_rule_1.billLineNotForSaleRefusals)(tx, items.map((i) => ({
            lineNo: i.sbiLineNo,
            itemId: i.sbiItemId,
            sbiId: i.sbiId,
            srcDocType: i.sbiSrcDocType,
            srcItemId: i.sbiSrcItemId,
            isFree: i.sbiIsFree,
            schemeId: i.sbiSchemeId,
        })), (0, bill_line_sale_item_rule_1.priorLinesOf)(prior));
        if (refusals.length > 0) {
            (0, sales_errors_1.throwSalesRefusals)('Bill cannot be saved', refusals);
        }
    }
    duplicateLookups = {
        parentIndexOf: async (name) => {
            try {
                const rows = await this.prisma.$queryRaw `
          SELECT parent.relname AS parent_index
            FROM pg_class child
            JOIN pg_inherits inh ON inh.inhrelid = child.oid
            JOIN pg_class parent ON parent.oid = inh.inhparent
           WHERE child.relname = ${name}`;
                return rows[0]?.parent_index ?? null;
            }
            catch {
                return null;
            }
        },
        billNoIsLive: async (a) => {
            const row = await this.prisma.saleBill.findFirst({
                where: {
                    sbCompanyId: a.companyId,
                    sbBranchId: a.branchId,
                    sbAccYear: a.accYear,
                    sbBillRefno: a.refno,
                    sbIsDeleted: false,
                },
                select: { sbId: true },
            });
            return row !== null;
        },
    };
    describeDuplicate(error) {
        void error;
        return {
            message: 'Bill already exists',
            errors: [
                {
                    field: 'sbId',
                    message: 'A bill with this id already exists',
                    code: sale_bill_error_codes_1.SaleBillErrorCode.DUPLICATE,
                },
            ],
        };
    }
    ensureBillValuesAreAllowed(dto) {
        const values = {
            sbDocType: dto.sbDocType,
            sbBillType: dto.sbBillType,
            sbPayStatus: dto.sbPayStatus,
            sbReturnStatus: dto.sbReturnStatus,
        };
        const details = [];
        for (const guard of BILL_VALUE_GUARDS) {
            const value = values[guard.field];
            if (value === undefined) {
                continue;
            }
            if (value === null) {
                if (!guard.nullable) {
                    details.push({
                        field: guard.field,
                        message: `${guard.field} is required`,
                        code: posting_types_1.SALES_ERROR_CODES.FIELD_REQUIRED,
                    });
                }
                continue;
            }
            if (!guard.allowed.includes(value)) {
                details.push({
                    field: guard.field,
                    message: `${guard.field} must be one of: ${guard.allowed.join(', ')}`,
                    code: sale_bill_error_codes_1.SaleBillErrorCode.VALUE_NOT_ALLOWED,
                });
            }
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid bill value', details);
        }
    }
    async ensurePosStateExists(tx, dto) {
        if (!(0, module_service_utils_1.hasOwnProperty)(dto, 'sbPosStcd')) {
            return;
        }
        const posStcd = dto.sbPosStcd;
        if (posStcd === undefined || posStcd === null) {
            return;
        }
        const state = await tx.stateCode.findUnique({
            where: { stateCode: posStcd },
            select: { stateCode: true },
        });
        if (!state) {
            (0, module_service_utils_1.throwSalesBadRequest)('Place of supply does not exist', [
                {
                    field: 'sbPosStcd',
                    message: `No state found with code ${posStcd}`,
                    code: sale_bill_error_codes_1.SaleBillErrorCode.POS_STATE_NOT_FOUND,
                },
            ]);
        }
    }
    ensureBillItemValuesAreAllowed(inputItem, existingItem) {
        const details = [];
        if (inputItem.sbiFreeType !== undefined && inputItem.sbiFreeType !== null) {
            if (!BILL_ITEM_FREE_TYPES.includes(inputItem.sbiFreeType)) {
                details.push({
                    field: 'sbiFreeType',
                    message: `sbiFreeType must be one of: ${BILL_ITEM_FREE_TYPES.join(', ')}`,
                    code: sale_bill_error_codes_1.SaleBillErrorCode.VALUE_NOT_ALLOWED,
                });
            }
        }
        const splitNo = inputItem.sbiSplitNo !== undefined ? inputItem.sbiSplitNo : (existingItem?.sbiSplitNo ?? 1);
        const batchNo = inputItem.sbiBatchNo !== undefined
            ? inputItem.sbiBatchNo
            : (existingItem?.sbiBatchNo ?? null);
        if (splitNo !== 1 && !batchNo) {
            details.push({
                field: 'sbiBatchNo',
                message: 'sbiBatchNo is required when sbiSplitNo is not 1',
                code: sale_bill_error_codes_1.SaleBillErrorCode.BATCH_REQUIRED_FOR_SPLIT,
            });
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid bill item value', details);
        }
    }
    orderRefsOf(bill, items, held = false) {
        const refs = [...this.toOrderHeaderRefs(bill), ...this.toOrderLineRefs(items)];
        return held ? refs.map((ref) => ({ ...ref, held })) : refs;
    }
    draftOrderRefsOf(bill, items) {
        return this.orderRefsOf(bill, items).map((ref) => ({ ...ref, draft: true }));
    }
    toOrderLineRefs(items) {
        const refs = [];
        for (const item of items) {
            if (item.sbiSrcDocType !== sale_order_api_types_1.SALE_ORDER_SRC_DOC_TYPE ||
                !item.sbiSrcDocId ||
                !item.sbiSrcDocYear) {
                continue;
            }
            refs.push({
                srcDocId: item.sbiSrcDocId,
                srcAccYear: item.sbiSrcDocYear.trim(),
                soLineNo: item.sbiSrcDocLineNo,
                soiId: item.sbiSrcItemId,
                fields: BILL_ITEM_SRC_DOC_FIELDS,
            });
        }
        return refs;
    }
    toOrderHeaderRefs(bill) {
        if (!bill || bill.sbSrcDocType !== sale_order_api_types_1.SALE_ORDER_SRC_DOC_TYPE) {
            return [];
        }
        if (!bill.sbSrcDocId || !bill.sbSrcDocYear) {
            return [];
        }
        return [
            {
                srcDocId: bill.sbSrcDocId,
                srcAccYear: bill.sbSrcDocYear.trim(),
                soLineNo: null,
                fields: BILL_SRC_DOC_FIELDS,
            },
        ];
    }
    toQuotationRefs(bill) {
        if (!bill || bill.sbSrcDocType !== quotation_api_types_1.QUOTATION_SRC_DOC_TYPE) {
            return [];
        }
        if (!bill.sbSrcDocId || !bill.sbSrcDocYear) {
            return [];
        }
        return [
            {
                srcDocId: bill.sbSrcDocId,
                srcAccYear: bill.sbSrcDocYear.trim(),
                fields: BILL_SRC_DOC_FIELDS,
            },
        ];
    }
    requireItemField(value, field) {
        if (!value) {
            (0, module_service_utils_1.throwSalesBadRequest)(`${field} is required for a new bill line`, [
                {
                    field,
                    message: `${field} must be provided when creating a bill line`,
                    code: posting_types_1.SALES_ERROR_CODES.LINE_FIELD_REQUIRED,
                },
            ]);
        }
        return value;
    }
    async chargeTypesOf(db, charges) {
        const ids = [
            ...new Set((charges ?? []).filter((c) => !c.cdType && c.cdChgId).map((c) => c.cdChgId)),
        ];
        if (ids.length === 0) {
            return new Map();
        }
        const rows = await db.chargeMaster.findMany({
            where: { chgId: { in: ids } },
            select: { chgId: true, chgType: true },
        });
        return new Map(rows.map((r) => [r.chgId, r.chgType]));
    }
    async fillChargeTypes(tx, charges) {
        const types = await this.chargeTypesOf(tx, charges);
        for (const c of charges ?? []) {
            const type = !c.cdType && c.cdChgId ? types.get(c.cdChgId) : undefined;
            if (type === charge_detail_api_types_1.ChargeType.ADD || type === charge_detail_api_types_1.ChargeType.DEDUCT) {
                c.cdType = type;
            }
        }
    }
    toChargeScope(scope) {
        return {
            cdDocType: bill_api_types_1.BILL_CHARGE_DOC_TYPE,
            cdDocId: scope.sbId,
            cdCompId: scope.sbCompanyId,
            cdBranchId: scope.sbBranchId,
            cdAccYear: scope.sbAccYear,
            cdVoucherNo: scope.sbBillSlno,
        };
    }
    toTenderScope(scope, tenders) {
        return {
            tdSrcModule: bill_api_types_1.BILL_TENDER_SRC_MODULE,
            tdSrcDocType: bill_api_types_1.BILL_TENDER_SRC_DOC_TYPE,
            tdSrcDocId: scope.sbId,
            tdCompanyId: scope.sbCompanyId,
            tdBranchId: scope.sbBranchId,
            tdTenantId: scope.sbTenantId,
            tdAccYear: scope.sbAccYear,
            tdDocDate: scope.sbBillDate,
            tdPartyLedgerId: tenders === undefined || tenders.length === 0
                ? scope.sbCustId
                : this.requireCustomerLedgerId(scope.sbCustId, 'tenders'),
            tdUserId: scope.sbUserId,
            tdSessionId: scope.sbSessionId,
            tdDeviceId: scope.sbDeviceId,
            tdDrCr: bill_api_types_1.BILL_TENDER_DR_CR,
        };
    }
    requireCustomerLedgerId(sbCustId, field) {
        if (sbCustId === null) {
            (0, module_service_utils_1.throwSalesBadRequest)('Bill cannot be saved', [
                {
                    field,
                    message: 'This bill names no customer (sbCustId), so there is no account ledger to raise ' +
                        'these rows against. Pick a customer, or drop them from the payload.',
                    code: posting_types_1.SALES_ERROR_CODES.CUSTOMER_REQUIRED,
                },
            ]);
        }
        return sbCustId;
    }
    async logStatusChange(tx, bill, fromStatus, actor, changedOn, remarks) {
        await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            tenantId: bill.sbTenantId,
            accYear: bill.sbAccYear,
            srcModule: bill_api_types_1.BILL_STATUS_SRC_MODULE,
            srcDocType: bill_api_types_1.BILL_STATUS_SRC_DOC_TYPE,
            srcDocId: bill.sbId,
            srcDocRefno: bill.sbBillRefno,
            event: this.toStatusEvent(fromStatus, bill.sbStatus),
            fromStatus,
            toStatus: bill.sbStatus,
            changedOn,
            changedBy: (0, txn_status_log_helper_1.statusActorOf)(actor, this.requestContextService.getUserId()),
            remarks,
            deviceId: bill.sbDeviceId,
            sessionId: bill.sbSessionId,
        });
    }
    toStatusEvent(fromStatus, toStatus) {
        if (fromStatus === null) {
            return txn_status_log_helper_1.TxnStatusEvent.CREATED;
        }
        if (toStatus === bill_api_types_1.BILL_STATUS_CANCELLED) {
            return txn_status_log_helper_1.TxnStatusEvent.CANCELLED;
        }
        if (toStatus === bill_api_types_1.BILL_STATUS_POSTED) {
            return txn_status_log_helper_1.TxnStatusEvent.POSTED;
        }
        if (fromStatus === bill_api_types_1.BILL_STATUS_POSTED) {
            return txn_status_log_helper_1.TxnStatusEvent.UNPOSTED;
        }
        return txn_status_log_helper_1.TxnStatusEvent.STATUS_CHANGED;
    }
    async resolveLineSources(tx, dto) {
        await (0, source_lines_1.resolveSourceLines)(tx, dto.items, source_lines_1.BILL_SOURCE_KEYS, ['SALES_ORDER', 'DELIVERY_CHALLAN']);
    }
    applyOptionalFields(data, dto) {
        (0, bill_snapshot_1.applyChallanSourceRule)(dto);
        (0, module_service_utils_1.applyPresentFields)(data, dto, BILL_OPTIONAL_FIELDS, BILL_DATE_TRANSFORMS);
    }
    async resolveGodowns(items = []) {
        const godownIds = [...new Set(items.map((item) => item.sbiGodownId))];
        if (godownIds.length === 0) {
            return new Map();
        }
        const godowns = await this.prisma.godownLocation.findMany({
            where: { gdlId: { in: godownIds } },
            select: { gdlId: true, gdlName: true, gdlNegativeStock: true },
        });
        return new Map(godowns.map((godown) => [
            godown.gdlId,
            { gdlName: godown.gdlName, gdlNegativeStock: godown.gdlNegativeStock },
        ]));
    }
    async resolveCompanyNegStock(companyId) {
        const company = await this.prisma.company.findFirst({
            where: { compId: companyId, compIsDeleted: false },
            select: { compNegStkApl: true },
        });
        return company?.compNegStkApl ?? null;
    }
    toPayload(record, lineContext = EMPTY_LINE_CONTEXT, chequeById) {
        const drafts = chequeById ? null : (0, bill_cheque_details_1.readDraftCheques)(record.sbDraftCheques);
        const { sbDraftCheques: _draftCheques, sbCreatedOn, sbModifiedOn, sbBillDatetime, sbSyncDate, sbBillSlno, items, charges, tenders, ...rest } = record;
        void _draftCheques;
        return {
            ...rest,
            sbCreatedOn: sbCreatedOn?.toISOString(),
            sbModifiedOn: sbModifiedOn?.toISOString() ?? null,
            sbBillDatetime: sbBillDatetime?.toISOString(),
            sbSyncDate: sbSyncDate?.toISOString() ?? null,
            sbBillSlno: sbBillSlno?.toString() ?? null,
            items: items ? items.map((item) => this.toItemPayload(item, lineContext)) : [],
            charges: charges ?? [],
            tenders: (tenders ?? []).map((t) => {
                const tc = (0, bill_temp_credit_1.decodeTempCredit)(t);
                const isCheque = Number(t.tdTenderTypeId) === sales_doc_utils_1.TENDER_TYPE.CHEQUE;
                const cheque = !isCheque
                    ? null
                    : chequeById
                        ? (chequeById.get(t.tdId) ?? null)
                        : (drafts?.[t.tdId] ?? null);
                return {
                    ...t,
                    tempCredit: tc ? (0, bill_temp_credit_1.toTempCreditDto)(tc) : null,
                    cheque,
                };
            }),
        };
    }
    toItemPayload(record, lineContext = EMPTY_LINE_CONTEXT) {
        const { godownById, companyAllowsNegStock } = lineContext;
        const { sbiCreatedOn, sbiModifiedOn, sbiSyncDate, item, itemUnitConversion, ...rest } = record;
        return {
            ...rest,
            sbiCreatedOn: sbiCreatedOn?.toISOString(),
            sbiModifiedOn: sbiModifiedOn?.toISOString() ?? null,
            sbiSyncDate: sbiSyncDate?.toISOString() ?? null,
            sbiItemName: item?.itemNameEn ?? null,
            sbiUnitName: itemUnitConversion?.unit.unit_name ?? null,
            sbiDecimalCount: itemUnitConversion?.unit.unit_decimal_count ?? null,
            sbiGroupId: item?.itemGroupId ?? null,
            sbiBrandId: item?.itemBrandId ?? null,
            sbiSectionId: item?.itemSectionId ?? null,
            sbiCategoryId: item?.itemCategoryId ?? null,
            sbiGodownName: godownById.get(record.sbiGodownId)?.gdlName ?? null,
            sbiAllowNegativeStock: item
                ? item.itemIsService ||
                    !(godownById.get(record.sbiGodownId)?.gdlNegativeStock === false &&
                        companyAllowsNegStock === false &&
                        item.itemAllowNegStock === false)
                : null,
        };
    }
};
exports.BillService = BillService;
exports.BillService = BillService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService,
        charge_detail_service_1.ChargeDetailService,
        tender_detail_service_1.TenderDetailService,
        sale_order_service_1.SaleOrderService,
        quotation_service_1.QuotationService,
        transport_band_service_1.TransportBandService,
        sales_context_service_1.SalesContextService,
        sales_doc_blocks_service_1.SalesDocBlocksService,
        bill_read_service_1.BillReadService,
        config_1.ConfigService,
        bill_auto_charges_service_1.BillAutoChargesService])
], BillService);
function stripServerOwned(dto) {
    const d = dto;
    for (const key of [
        'sbStatus',
        'sbPostedVoucherId',
        'sbDocRegisterId',
        'sbRevisionNo',
        'sbCogsAmt',
        'sbDeliveryStatus',
        'sbLoyaltyEarned',
        'sbLoyaltyRedeemed',
        'sbReturnedAmt',
        'sbReturnStatus',
        'sbBillSlno',
        'sbBillRefno',
    ]) {
        delete d[key];
    }
    for (const item of dto.items ?? []) {
        delete item.sbiCogsAmt;
    }
}
//# sourceMappingURL=bill.service.js.map