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
exports.SaleOrderService = exports.SALE_ORDER_TERMINAL_STATUSES = exports.SALE_ORDER_AUDIT_SCREEN_NAME = exports.SALE_ORDER_TABLE_NAME = void 0;
exports.assertSaleOrderNotTerminal = assertSaleOrderNotTerminal;
exports.finishedOrderHoldRelease = finishedOrderHoldRelease;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const till_session_id_1 = require("../../till/till-session-id");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const sale_line_godown_utils_1 = require("../../../common/utils/sale-line-godown.utils");
const sale_order_api_types_1 = require("./types/sale-order-api.types");
const order_challan_draws_1 = require("./order-challan-draws");
const order_line_source_1 = require("./order-line-source");
const order_line_taken_guard_1 = require("./order-line-taken.guard");
const order_save_guards_1 = require("./order-save.guards");
const sale_order_error_codes_1 = require("./types/sale-order-error-codes");
const posting_types_1 = require("../posting/types/posting.types");
const sales_errors_1 = require("../posting/sales.errors");
const sales_context_service_1 = require("../posting/sales-context.service");
const stock_reservation_service_1 = require("../posting/stock-reservation.service");
const sales_doc_utils_1 = require("../posting/sales-doc.utils");
const bill_api_types_1 = require("../bill/types/bill-api.types");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const charge_detail_service_1 = require("../../master/charge-detail/charge-detail.service");
const tender_detail_service_1 = require("../../accountsModule/tenderDetail/tender-detail.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const voucher_sequence_helper_1 = require("../../../common/Sequence/voucher-sequence.helper");
const tax_rate_reference_helper_1 = require("../../Inventory/tax-rate-master/utils/tax-rate-reference.helper");
const order_advance_posting_helper_1 = require("./order-advance-posting.helper");
const pdc_register_helper_1 = require("../posting/pdc-register.helper");
const SALE_ORDER_VCHR_TYPE_ID = 4;
exports.SALE_ORDER_TABLE_NAME = 'sale_order';
const SALE_ORDER_ITEM_TABLE_NAME = 'sale_order_item';
exports.SALE_ORDER_AUDIT_SCREEN_NAME = 'Sale Order';
const SALE_ORDER_TYPES = ['CASH', 'CREDIT'];
const SALE_ORDER_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const SALE_ORDER_DELIVERY_MODES = [
    'STORE_PICKUP',
    'HOME_DELIVERY',
    'SHIP_FROM_STORE',
    'COURIER',
    'TRANSPORT',
];
const SALE_ORDER_STATUSES = [
    'DRAFT',
    'CONFIRMED',
    'PARTIAL',
    'COMPLETED',
    'CANCELLED',
    'CLOSED',
    'EXPIRED',
];
const SALE_ORDER_STATUS_CANCELLED = 'CANCELLED';
exports.SALE_ORDER_TERMINAL_STATUSES = [
    'COMPLETED',
    SALE_ORDER_STATUS_CANCELLED,
    'CLOSED',
    'EXPIRED',
];
function assertSaleOrderNotTerminal(order) {
    if (!exports.SALE_ORDER_TERMINAL_STATUSES.includes(order.soStatus)) {
        return;
    }
    (0, sales_errors_1.throwSalesLocked)(`This order is ${order.soStatus} and cannot be changed`, order.soStatus === SALE_ORDER_STATUS_CANCELLED
        ? posting_types_1.SALES_ERROR_CODES.DOC_CANCELLED
        : posting_types_1.SALES_ERROR_CODES.DOC_NOT_DRAFT, 'soId', { status: order.soStatus });
}
const SALE_ORDER_CANCEL_LINES_REFUSED_STATUSES = ['CLOSED', 'EXPIRED'];
function finishedOrderHoldRelease(order, endStatus, cause, actor, now) {
    if (!order.soDeliveryHold || !exports.SALE_ORDER_TERMINAL_STATUSES.includes(endStatus)) {
        return null;
    }
    const remarks = `Delivery hold released because the order was ${cause}`;
    return {
        data: {
            soDeliveryHold: false,
            soDeliveryHoldReason: remarks,
            soDeliveryHoldBy: actor,
            soDeliveryHoldOn: now,
        },
        remarks,
    };
}
const SALE_ORDER_AMEND_RIGHT_STATUSES = ['CONFIRMED', 'PARTIAL'];
const SALE_ORDER_FULFIL_STATUSES = ['PENDING', 'PARTIAL', 'COMPLETED', 'CANCELLED'];
const SALE_ORDER_PAY_STATUSES = ['UNPAID', 'PARTIAL', 'PAID'];
const SALE_ORDER_ADVANCE_POLICIES = ['NONE', 'FIXED', 'PERC', 'FULL'];
const SALE_ORDER_ADVANCE_STATUSES = [
    'NONE',
    'PENDING',
    'PARTIAL',
    'RECEIVED',
    'ADJUSTED',
    'REFUNDED',
    'FORFEITED',
];
const SALE_ORDER_ITEM_FREE_TYPES = ['SCHEME', 'SAMPLE', 'REPLACEMENT'];
const SALE_ORDER_ITEM_LINE_STATUSES = ['PENDING', 'PARTIAL', 'DELIVERED', 'CANCELLED'];
const SALE_ORDER_LINE_PENDING = 'PENDING';
const SALE_ORDER_LINE_PARTIAL = 'PARTIAL';
const SALE_ORDER_LINE_DELIVERED = 'DELIVERED';
const SALE_ORDER_LINE_CANCELLED = 'CANCELLED';
const SALE_ORDER_FULFIL_PENDING = 'PENDING';
const SALE_ORDER_FULFIL_PARTIAL = 'PARTIAL';
const SALE_ORDER_FULFIL_COMPLETED = 'COMPLETED';
const SALE_ORDER_FULFIL_CANCELLED = 'CANCELLED';
const SALE_ORDER_FULFIL_STATUS_REMARK = 'Order fulfilment recomputed from its sale bills';
const SALE_ORDER_REOPEN_REMARK = 'Reopened: a bill against it no longer delivers all of it';
const SALE_ORDER_STATUS_CONFIRMED = 'CONFIRMED';
const ACC_YEAR_PATTERN = /^\d{4}-\d{4}$/;
const SALE_ORDER_VALUE_GUARDS = [
    { field: 'soDocType', allowed: sale_order_api_types_1.SALE_ORDER_DOC_TYPES, nullable: false },
    { field: 'soOrderType', allowed: SALE_ORDER_TYPES, nullable: false },
    { field: 'soPriority', allowed: SALE_ORDER_PRIORITIES, nullable: false },
    { field: 'soDeliveryMode', allowed: SALE_ORDER_DELIVERY_MODES, nullable: false },
    { field: 'soStatus', allowed: SALE_ORDER_STATUSES, nullable: false },
    { field: 'soFulfilStatus', allowed: SALE_ORDER_FULFIL_STATUSES, nullable: false },
    { field: 'soPayStatus', allowed: SALE_ORDER_PAY_STATUSES, nullable: false },
    { field: 'soAdvancePolicy', allowed: SALE_ORDER_ADVANCE_POLICIES, nullable: false },
    { field: 'soAdvanceStatus', allowed: SALE_ORDER_ADVANCE_STATUSES, nullable: true },
];
const AMOUNT_SCALE = 2;
const QTY_SCALE = 3;
const SALE_ORDER_OPTIONAL_FIELDS = [
    'soSessionId',
    'soDeviceId',
    'soDocType',
    'soOrderType',
    'soUsrRefno',
    'soOrderDate',
    'soOrderDatetime',
    'soDeliveryDate',
    'soDeliverySlot',
    'soPriority',
    'soValidUntil',
    'soSrcDocType',
    'soSrcDocId',
    'soSrcDocAccYear',
    'soSrcDocRefno',
    'soSrcDocDate',
    'soDeliveryMode',
    'soCustId',
    'soCustName',
    'soCustAddr',
    'soCustPlace',
    'soCustPin',
    'soCustPhone',
    'soCustEmail',
    'soCustGstin',
    'soCustGstType',
    'soCustStcd',
    'soPosStcd',
    'soStateName',
    'soContactPerson',
    'soContactPhone',
    'soShipName',
    'soShipAddr',
    'soShipPlace',
    'soShipPin',
    'soShipPhone',
    'soShipStcd',
    'soShipLandmark',
    'soShipLat',
    'soShipLng',
    'soHasLoad',
    'soHasUnload',
    'soHasFreight',
    'soHasPromo',
    'soHasComm',
    'soHasLoyalty',
    'soSalesmanId',
    'soAgentId',
    'soAgentCommPerc',
    'soAgentCommAmt',
    'soPackedId',
    'soTotItems',
    'soTotWeight',
    'soTotBags',
    'soGrossAmt',
    'soItemDisc',
    'soSplDisc',
    'soSchDisc',
    'soBillSchDisc',
    'soAddlDisc1',
    'soAddlDisc2',
    'soCashDiscPerc',
    'soCashDisc',
    'soTaxableAmt',
    'soCgstAmt',
    'soSgstAmt',
    'soIgstAmt',
    'soCessAmt',
    'soTaxAmt',
    'soFreightAmt',
    'soLoadAmt',
    'soUnloadAmt',
    'soOtherAmt1',
    'soOtherAmt2',
    'soRoundOff',
    'soOrderAmt',
    'soTotalCost',
    'soMarginAmt',
    'soMarginAmtWot',
    'soMarginPerc',
    'soMarginPercWot',
    'soMrpSavings',
    'soMrpSavingsPerc',
    'soAdvancePolicy',
    'soAdvancePerc',
    'soAdvanceRequired',
    'soAdvanceDueDate',
    'soIsAdvanceMandatory',
    'soAdvanceLedgerId',
    'soAdvanceRecdAmt',
    'soAdvanceAdjustedAmt',
    'soAdvanceRefundAmt',
    'soAdvanceForfeitAmt',
    'soAdvanceBalanceAmt',
    'soAdvanceStatus',
    'soAdvanceRecdOn',
    'soPayMode',
    'soSurchargeAmt',
    'soTenderAmt',
    'soRefundAmt',
    'soPayStatus',
    'soBilledAmt',
    'soCancelledAmt',
    'soPendingAmt',
    'soPaymentTerms',
    'soDeliveryTerms',
    'soTermsConditions',
    'soRemarks',
    'soFreightCalcType',
    'soLoadingCalcType',
    'soDiscAlterBase',
    'soRoundOffStep',
    'soVersionNo',
    'soPrintCount',
];
const SALE_ORDER_ITEM_OPTIONAL_FIELDS = [
    'soiSrcDocType',
    'soiSrcDocId',
    'soiSrcDocAccYear',
    'soiSrcDocRefno',
    'soiSrcLineNo',
    'soiToBaseFactor',
    'soiHsnCode',
    'soiEanCode',
    'soiSize',
    'soiSizeUom',
    'soiGodownId',
    'soiIsReserved',
    'soiReservedQty',
    'soiReserveExpiresOn',
    'soiIsTaxIncl',
    'soiIsPromo',
    'soiIsFree',
    'soiFreeType',
    'soiIsService',
    'soiHasFreight',
    'soiCaseQty',
    'soiOrderQty',
    'soiLengthQty',
    'soiNetQty',
    'soiWeightQty',
    'soiAvailableStock',
    'soiDeliveredQty',
    'soiCancelledQty',
    'soiBilledAmt',
    'soiRate',
    'soiRatePreTax',
    'soiRateDiff',
    'soiActPrice',
    'soiMaxPrice',
    'soiMinPrice',
    'soiCostPrice',
    'soiCostPreTax',
    'soiIsRateLocked',
    'soiItemDiscPerc',
    'soiItemDiscQty',
    'soiItemDiscAmt',
    'soiSplDiscPerc',
    'soiSplDiscQty',
    'soiSplDiscAmt',
    'soiSchDiscPerc',
    'soiSchDiscQty',
    'soiSchDiscAmt',
    'soiBillSchPerc',
    'soiBillSchQty',
    'soiBillSchAmt',
    'soiAddlDisc1Perc',
    'soiAddlDisc1Amt',
    'soiAddlDisc2Perc',
    'soiAddlDisc2Amt',
    'soiCashDiscPerc',
    'soiCashDiscAmt',
    'soiGrossAmt',
    'soiNetGross',
    'soiChrgBeforeTax',
    'soiChrgAfterTax',
    'soiTaxId',
    'soiTaxableAmt',
    'soiTaxPerc',
    'soiTaxAmt',
    'soiCgstPerc',
    'soiCgstAmt',
    'soiSgstPerc',
    'soiSgstAmt',
    'soiIgstPerc',
    'soiIgstAmt',
    'soiCessPerc',
    'soiCessPerUnit',
    'soiCessAmt',
    'soiAcessPerc',
    'soiAcessPerUnit',
    'soiAcessAmt',
    'soiFreightQty',
    'soiFreightAmt',
    'soiLoadQty',
    'soiLoadAmt',
    'soiUnloadQty',
    'soiUnloadAmt',
    'soiRoundOff',
    'soiNetAmt',
    'soiSoldPrice',
    'soiSoldPreTax',
    'soiItemProfit',
    'soiProfitPreTax',
    'soiMrpSavings',
    'soiMrpSavingsPerc',
    'soiDeliveryDate',
    'soiSalesmanId',
    'soiSchemeId',
    'soiSchemeName',
    'soiRemarks',
    'soiQtyPriceId',
];
const SALE_ORDER_DATE_FIELDS = [
    'soOrderDate',
    'soOrderDatetime',
    'soDeliveryDate',
    'soValidUntil',
    'soSrcDocDate',
    'soAdvanceDueDate',
    'soAdvanceRecdOn',
    'soLastBilledOn',
    'soCompletedOn',
];
const SALE_ORDER_ITEM_DATE_FIELDS = ['soiReserveExpiresOn', 'soiDeliveryDate'];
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
                code: sale_order_error_codes_1.SaleOrderErrorCode.INVALID_DATE,
            },
        ]);
    }
    return dateValue;
}
function buildDateTransforms(fields) {
    return Object.fromEntries(fields.map((field) => [field, (value) => toDateOrNull(value, field)]));
}
const SALE_ORDER_DATE_TRANSFORMS = buildDateTransforms(SALE_ORDER_DATE_FIELDS);
const SALE_ORDER_ITEM_DATE_TRANSFORMS = buildDateTransforms(SALE_ORDER_ITEM_DATE_FIELDS);
function dec(value) {
    if (value === null || value === undefined || value === '') {
        return new client_1.Prisma.Decimal(0);
    }
    if (value instanceof client_1.Prisma.Decimal) {
        return value;
    }
    try {
        const decimal = new client_1.Prisma.Decimal(value);
        return decimal.isFinite() ? decimal : new client_1.Prisma.Decimal(0);
    }
    catch {
        return new client_1.Prisma.Decimal(0);
    }
}
function roundQty(value) {
    return dec(value).toDecimalPlaces(QTY_SCALE, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function roundAmount(value) {
    return dec(value).toDecimalPlaces(AMOUNT_SCALE, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
const ZERO = new client_1.Prisma.Decimal(0);
function merged(inputValue, existingValue) {
    if (inputValue !== undefined) {
        return inputValue;
    }
    return existingValue === undefined ? null : existingValue;
}
const EMPTY_NAME_MAPS = {
    companyNameById: new Map(),
    branchNameById: new Map(),
    employeeNameById: new Map(),
    ledgerNameById: new Map(),
    userNameById: new Map(),
    actorNameById: new Map(),
    godownById: new Map(),
    companyAllowsNegStock: null,
    defaultGodownByLine: new Map(),
};
const ACTOR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function actorLabel(value, names) {
    const actor = value?.trim();
    if (!actor) {
        return null;
    }
    return ACTOR_UUID.test(actor) ? (names.get(actor.toLowerCase()) ?? null) : actor;
}
function auditRecordOf(payload) {
    const { createdByName: _createdByName, modifiedByName: _modifiedByName, ...record } = payload;
    void _createdByName;
    void _modifiedByName;
    return record;
}
function distinctIds(values) {
    return [...new Set(values.filter((value) => !!value))];
}
let SaleOrderService = class SaleOrderService {
    prisma;
    auditLogService;
    requestContextService;
    chargeDetailService;
    tenderDetailService;
    salesContext;
    reservations;
    constructor(prisma, auditLogService, requestContextService, chargeDetailService, tenderDetailService, salesContext, reservations) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContextService = requestContextService;
        this.chargeDetailService = chargeDetailService;
        this.tenderDetailService = tenderDetailService;
        this.salesContext = salesContext;
        this.reservations = reservations;
    }
    async save(saveOrderDto) {
        this.prepareSave(saveOrderDto);
        if (saveOrderDto.soId) {
            return this.updateOrder(saveOrderDto);
        }
        return this.createOrder(saveOrderDto);
    }
    prepareSave(saveOrderDto) {
        this.ensureOrderValuesAreAllowed(saveOrderDto);
    }
    signedInActor() {
        return (0, module_service_utils_1.resolveActor)(null, this.requestContextService.getUserId());
    }
    async assertAmendRightToEdit(tx, stored) {
        if (!SALE_ORDER_AMEND_RIGHT_STATUSES.includes(stored.soStatus)) {
            return;
        }
        const ctx = await this.salesContext.resolve({ companyId: stored.soCompanyId, branchId: stored.soBranchId }, sales_doc_utils_1.SALES_MENU_ID.SALES_ORDER, tx);
        if (!ctx.rights.amend) {
            (0, sales_errors_1.throwSalesRight)('This user may not amend on this menu', posting_types_1.SALES_ERROR_CODES.RIGHT_AMEND);
        }
    }
    throwIfDuplicate(error) {
        const duplicate = this.describeDuplicate(error);
        (0, module_service_utils_1.throwOnUniqueConstraintError)(error, duplicate.message, duplicate.errors);
    }
    async getById(soId, soCompanyId, soBranchId, soAccYear, client = this.prisma) {
        const record = await client.saleOrder.findFirst({
            where: {
                soId,
                soCompanyId,
                soBranchId,
                soAccYear,
                soIsDeleted: false,
            },
            include: {
                items: {
                    where: { soiIsDeleted: false },
                    orderBy: { soiLineNo: 'asc' },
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
            (0, module_service_utils_1.throwSalesNotFound)('Order not found', 'soId', `No active order found with id ${soId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        const charges = await this.chargeDetailService.getByDocument(sale_order_api_types_1.SALE_ORDER_CHARGE_DOC_TYPE, soId, undefined, client);
        const tenders = await this.tenderDetailService.getByDocument(sale_order_api_types_1.SALE_ORDER_TENDER_SRC_MODULE, sale_order_api_types_1.SALE_ORDER_TENDER_SRC_DOC_TYPE, soId, client);
        const names = await this.resolveDisplayNames(record, charges, tenders, client);
        const tendersWithCheques = await this.withChequeDetails(client, tenders);
        const live = await (0, order_advance_posting_helper_1.readOrderAdvanceBalance)(client, record);
        return this.toPayload({
            ...record,
            ...(live ? this.advanceRollupsFromLive(record, live) : {}),
            charges,
            tenders: tendersWithCheques,
        }, names);
    }
    async getSrcDocPendingAmount(ablSrcDocType, ablSrcDocId, ablSrcAccYear) {
        const srcDocType = (ablSrcDocType ?? '')
            .trim()
            .toUpperCase()
            .replace(/[\s-]+/g, '_');
        if (!srcDocType) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid source document type', [
                {
                    field: 'ablSrcDocType',
                    message: `ablSrcDocType is required — the document discriminator the bill row carries, e.g. ${sale_order_api_types_1.SALE_ORDER_DOC_TYPES.join(', ')}`,
                    code: sale_order_error_codes_1.SaleOrderErrorCode.SRC_DOC_TYPE_REQUIRED,
                },
            ]);
        }
        const srcAccYear = (ablSrcAccYear ?? '').trim();
        if (!ACC_YEAR_PATTERN.test(srcAccYear)) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid accounting year', [
                {
                    field: 'ablSrcAccYear',
                    message: 'ablSrcAccYear must be in the YYYY-YYYY form, e.g. 2026-2027',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.ACC_YEAR_INVALID,
                },
            ]);
        }
        const totals = await this.prisma.accBillBalance.aggregate({
            _sum: { ablPendingAmount: true },
            where: {
                ablSrcDocType: srcDocType,
                ablSrcDocId,
                ablSrcAccYear: srcAccYear,
                ablIsDeleted: false,
            },
        });
        return { ablPendingAmount: roundAmount(totals._sum.ablPendingAmount).toNumber() };
    }
    async softDelete(soId, soCompanyId, soBranchId, soAccYear) {
        return this.prisma.$transaction(async (tx) => {
            const existing = await tx.saleOrder.findFirst({
                where: {
                    soId,
                    soCompanyId,
                    soBranchId,
                    soAccYear,
                    soIsDeleted: false,
                },
            });
            if (!existing) {
                (0, module_service_utils_1.throwSalesNotFound)('Order not found', 'soId', `No active order found with id ${soId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
            }
            if ((await this.heldAdvanceBalance(tx, existing)).greaterThan(0)) {
                (0, module_service_utils_1.throwSalesBadRequest)('Order holds an unsettled advance', [
                    {
                        field: 'soAdvanceBalanceAmt',
                        message: 'The order still holds an advance balance; refund, forfeit or transfer it before deleting',
                        code: sale_order_error_codes_1.SaleOrderErrorCode.ADVANCE_HELD,
                    },
                ]);
            }
            const modifiedOn = new Date();
            const actor = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
            const holdRelease = finishedOrderHoldRelease(existing, SALE_ORDER_STATUS_CANCELLED, 'deleted', actor, modifiedOn);
            const headerChanges = {
                soStatus: SALE_ORDER_STATUS_CANCELLED,
                soIsDeleted: true,
                soModifiedOn: modifiedOn,
                soModifiedBy: actor,
                ...(holdRelease?.data ?? {}),
            };
            const result = await tx.saleOrder.updateMany({
                where: {
                    soId,
                    soCompanyId,
                    soBranchId,
                    soAccYear,
                    soIsDeleted: false,
                },
                data: headerChanges,
            });
            if (result.count === 0) {
                (0, module_service_utils_1.throwSalesNotFound)('Order not found', 'soId', `No active order found with id ${soId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
            }
            await tx.saleOrderItem.updateMany({
                where: {
                    soiOrderId: soId,
                    soiAccYear: soAccYear,
                    soiIsDeleted: false,
                },
                data: {
                    soiIsDeleted: true,
                    soiModifiedOn: modifiedOn,
                    soiModifiedBy: actor,
                },
            });
            await this.chargeDetailService.softDeleteDocumentCharges(tx, sale_order_api_types_1.SALE_ORDER_CHARGE_DOC_TYPE, soId, actor, modifiedOn);
            await this.tenderDetailService.softDeleteDocumentTenders(tx, sale_order_api_types_1.SALE_ORDER_TENDER_SRC_MODULE, sale_order_api_types_1.SALE_ORDER_TENDER_SRC_DOC_TYPE, soId, actor, modifiedOn);
            await (0, order_advance_posting_helper_1.deleteOrderAdvancePosting)(tx, { soId, soCompanyId, soAccYear }, actor, modifiedOn);
            if (holdRelease) {
                await this.logStatusStep(tx, existing, {
                    event: txn_status_log_helper_1.TxnStatusEvent.DELIVERY_RELEASED,
                    fromStatus: SALE_ORDER_STATUS_CANCELLED,
                    toStatus: SALE_ORDER_STATUS_CANCELLED,
                    remarks: holdRelease.remarks,
                }, actor, modifiedOn);
            }
            const originalRecord = auditRecordOf(this.toPayload(existing));
            const modifiedRecord = auditRecordOf(this.toPayload({ ...existing, ...headerChanges }));
            await this.auditLogService.logEntityChange({
                action: 'cancel',
                tableName: exports.SALE_ORDER_TABLE_NAME,
                screenName: exports.SALE_ORDER_AUDIT_SCREEN_NAME,
                screenType: 'transaction',
                pk: soId,
                displayName: existing.soOrderRefno || soId,
                originalRecord,
                modifiedRecord,
                userId: actor,
                notes: 'Order soft deleted',
            }, tx);
            return {
                soId,
                deleted: true,
            };
        });
    }
    async cancelOpenLines(srcModule, srcDocId, srcAccYear, cancelDto) {
        const normalisedModule = (srcModule ?? '')
            .trim()
            .toUpperCase()
            .replace(/[\s-]+/g, '_');
        if (!sale_order_api_types_1.SALE_ORDER_CANCEL_SRC_MODULES.includes(normalisedModule)) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid source module', [
                {
                    field: 'srcModule',
                    message: `srcModule must be one of ${sale_order_api_types_1.SALE_ORDER_CANCEL_SRC_MODULES.join(', ')} for a sales order`,
                    code: sale_order_error_codes_1.SaleOrderErrorCode.SRC_MODULE_INVALID,
                },
            ]);
        }
        return this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `
        SELECT so_id FROM sales.sale_order
         WHERE so_acc_year = ${srcAccYear}::bpchar
           AND (so_id = ${srcDocId}::uuid
                OR so_id = (SELECT soi_order_id FROM sales.sale_order_item
                             WHERE soi_id = ${srcDocId}::uuid AND soi_acc_year = ${srcAccYear}::bpchar))
           FOR UPDATE`;
            let existing = await tx.saleOrder.findFirst({
                where: {
                    soId: srcDocId,
                    soAccYear: srcAccYear,
                    soIsDeleted: false,
                },
            });
            let targetLineId = null;
            let targetLineNo;
            if (!existing) {
                const line = await tx.saleOrderItem.findFirst({
                    where: { soiId: srcDocId, soiAccYear: srcAccYear, soiIsDeleted: false },
                    select: { soiId: true, soiOrderId: true, soiLineNo: true },
                });
                if (line) {
                    targetLineId = line.soiId;
                    targetLineNo = line.soiLineNo;
                    existing = await tx.saleOrder.findFirst({
                        where: {
                            soId: line.soiOrderId,
                            soAccYear: srcAccYear,
                            soIsDeleted: false,
                        },
                    });
                }
            }
            if (!existing) {
                (0, module_service_utils_1.throwSalesNotFound)('Order not found', 'srcDocId', `No active order or order line found with id ${srcDocId} in accounting year ${srcAccYear}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
            }
            if (SALE_ORDER_CANCEL_LINES_REFUSED_STATUSES.includes(existing.soStatus)) {
                (0, sales_errors_1.throwSalesLocked)(`This order is ${existing.soStatus}: nothing is left open on it`, posting_types_1.SALES_ERROR_CODES.ORDER_CLOSED, 'srcDocId', { status: existing.soStatus });
            }
            const actor = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
            const now = new Date();
            await this.reservations.release(tx, { docType: sale_order_api_types_1.SALE_ORDER_STATUS_SRC_DOC_TYPE, docId: existing.soId, lineNo: targetLineNo }, cancelDto?.soiCancelReason || 'Open lines cancelled', actor, now);
            return this.cancelOrderOpenLines(tx, {
                order: existing,
                srcAccYear,
                targetLineId,
                cancelReason: cancelDto?.soiCancelReason,
                actor,
                now,
            });
        });
    }
    async cancelOpenLinesForRefs(tx, refs, cancelReason, actor, now) {
        if (refs.length === 0) {
            return [];
        }
        const targets = await this.resolveOrderRefs(tx, refs);
        const results = [];
        for (const target of targets) {
            const existing = await tx.saleOrder.findFirst({
                where: { soId: target.soId, soAccYear: target.soAccYear, soIsDeleted: false },
            });
            if (!existing) {
                (0, module_service_utils_1.throwSalesBadRequest)('Order not found', [
                    {
                        field: target.fields.docId,
                        message: `No active order found with id ${target.soId} in accounting year ` +
                            `${target.soAccYear}`,
                        code: posting_types_1.SALES_ERROR_CODES.NOT_FOUND,
                    },
                ]);
            }
            results.push(await this.cancelOrderOpenLines(tx, {
                order: existing,
                srcAccYear: target.soAccYear,
                targetLineId: null,
                cancelReason,
                actor,
                now,
            }));
        }
        return results;
    }
    async cancelOrderOpenLines(tx, request) {
        const { order: existing, srcAccYear, targetLineId, actor, now } = request;
        const lines = await tx.saleOrderItem.findMany({
            where: {
                soiOrderId: existing.soId,
                soiAccYear: srcAccYear,
                soiIsDeleted: false,
            },
            orderBy: { soiLineNo: 'asc' },
        });
        const settledLines = lines.map((line) => {
            const delivered = roundQty(line.soiDeliveredQty);
            const billedAmt = roundAmount(line.soiBilledAmt);
            const pending = roundQty(line.soiPendingQty);
            if (pending.lessThanOrEqualTo(0) || (targetLineId !== null && line.soiId !== targetLineId)) {
                return {
                    line,
                    delivered,
                    cancelled: roundQty(line.soiCancelledQty),
                    pending,
                    billedAmt,
                    moved: ZERO,
                };
            }
            return {
                line,
                delivered,
                cancelled: roundQty(roundQty(line.soiCancelledQty).plus(pending)),
                pending: ZERO,
                billedAmt,
                moved: pending,
            };
        });
        const rollup = this.summariseOrderLines(settledLines);
        if (rollup.fulfilStatus === SALE_ORDER_FULFIL_CANCELLED &&
            (await this.heldAdvanceBalance(tx, existing)).greaterThan(0)) {
            (0, module_service_utils_1.throwSalesBadRequest)('Order holds an unsettled advance', [
                {
                    field: 'soAdvanceBalanceAmt',
                    message: 'The order still holds an advance balance; refund, forfeit or transfer it before ' +
                        'cancelling the remaining quantity',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.ADVANCE_HELD,
                },
            ]);
        }
        const cancelledLines = [];
        const cancelReason = request.cancelReason;
        for (const settled of settledLines) {
            if (settled.moved.lessThanOrEqualTo(0)) {
                continue;
            }
            const { line } = settled;
            const lineChanges = {
                soiCancelledQty: settled.cancelled,
                ...(cancelReason !== undefined ? { soiCancelReason: cancelReason } : {}),
                soiModifiedOn: now,
                soiModifiedBy: actor,
            };
            const updated = await tx.saleOrderItem.update({
                where: { soiId_soiAccYear: { soiId: line.soiId, soiAccYear: line.soiAccYear } },
                data: lineChanges,
            });
            await this.auditLogService.logEntityChange({
                action: 'update',
                tableName: SALE_ORDER_ITEM_TABLE_NAME,
                screenName: exports.SALE_ORDER_AUDIT_SCREEN_NAME,
                screenType: 'transaction',
                pk: line.soiId,
                displayName: `${existing.soOrderRefno || existing.soId} #${line.soiLineNo}`,
                originalRecord: this.toItemPayload(line),
                modifiedRecord: this.toItemPayload(updated),
                userId: actor,
                notes: 'Order line cancelled',
            }, tx);
            cancelledLines.push({
                soiId: line.soiId,
                soiLineNo: line.soiLineNo,
                soiCancelledQty: settled.moved.toNumber(),
                soiLineStatus: updated.soiLineStatus,
            });
        }
        const headerChanges = {
            soBilledAmt: rollup.billedAmt,
            soCancelledAmt: rollup.cancelledAmt,
            soPendingAmt: rollup.pendingAmt,
            soTotItems: rollup.totItems,
            soDeliveredItems: rollup.deliveredItems,
            soFulfilStatus: rollup.fulfilStatus,
            soModifiedOn: now,
            soModifiedBy: actor,
        };
        const soStatus = rollup.headerStatus ?? existing.soStatus;
        if (rollup.headerStatus) {
            headerChanges.soStatus = rollup.headerStatus;
        }
        const holdRelease = rollup.headerStatus
            ? finishedOrderHoldRelease(existing, rollup.headerStatus, rollup.headerStatus === SALE_ORDER_STATUS_CANCELLED ? 'cancelled' : 'closed', actor, now)
            : null;
        if (holdRelease) {
            Object.assign(headerChanges, holdRelease.data);
        }
        if (rollup.fulfilStatus === SALE_ORDER_FULFIL_COMPLETED && !existing.soCompletedOn) {
            headerChanges.soCompletedOn = now;
        }
        const result = await tx.saleOrder.updateMany({
            where: {
                soId: existing.soId,
                soAccYear: srcAccYear,
                soIsDeleted: false,
            },
            data: headerChanges,
        });
        if (result.count === 0) {
            (0, module_service_utils_1.throwSalesNotFound)('Order not found', 'srcDocId', `No active order found with id ${existing.soId} in accounting year ${srcAccYear}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        if (soStatus !== existing.soStatus) {
            await this.logStatusStep(tx, existing, {
                event: txn_status_log_helper_1.TxnStatusEvent.CANCELLED,
                fromStatus: existing.soStatus,
                toStatus: soStatus,
                remarks: cancelReason,
            }, actor, now);
        }
        if (holdRelease) {
            await this.logStatusStep(tx, existing, {
                event: txn_status_log_helper_1.TxnStatusEvent.DELIVERY_RELEASED,
                fromStatus: soStatus,
                toStatus: soStatus,
                remarks: holdRelease.remarks,
            }, actor, now);
        }
        const originalRecord = auditRecordOf(this.toPayload(existing));
        const modifiedRecord = auditRecordOf(this.toPayload({ ...existing, ...headerChanges }));
        await this.auditLogService.logEntityChange({
            action: 'cancel',
            tableName: exports.SALE_ORDER_TABLE_NAME,
            screenName: exports.SALE_ORDER_AUDIT_SCREEN_NAME,
            screenType: 'transaction',
            pk: existing.soId,
            displayName: existing.soOrderRefno || existing.soId,
            originalRecord,
            modifiedRecord,
            userId: actor,
            notes: targetLineId
                ? `Order line cancelled (${cancelledLines.length})`
                : `Order open lines cancelled (${cancelledLines.length})`,
        }, tx);
        return {
            soId: existing.soId,
            soAccYear: existing.soAccYear,
            soStatus,
            soFulfilStatus: rollup.fulfilStatus,
            cancelledLines: cancelledLines.length,
            cancelledQty: roundQty(cancelledLines.reduce((total, line) => total.plus(dec(line.soiCancelledQty)), ZERO)).toNumber(),
            soCancelledAmt: rollup.cancelledAmt.toNumber(),
            soPendingAmt: rollup.pendingAmt.toNumber(),
            lines: cancelledLines,
        };
    }
    orderAmountsOf(lines) {
        const rollup = this.summariseOrderLines(lines.map((line) => {
            const netQty = roundQty(line.soiNetQty);
            const delivered = roundQty(line.soiDeliveredQty);
            const cancelled = roundQty(line.soiCancelledQty);
            return {
                line,
                netQty,
                delivered,
                cancelled,
                pending: roundQty(netQty.minus(delivered).minus(cancelled)),
                billedAmt: roundAmount(line.soiBilledAmt),
            };
        }));
        return {
            soPendingAmt: rollup.pendingAmt,
            soCancelledAmt: rollup.cancelledAmt,
            soBilledAmt: rollup.billedAmt,
        };
    }
    async restateOrderAmounts(tx, order, lines) {
        const amounts = this.orderAmountsOf(lines);
        if (amounts.soPendingAmt.equals(roundAmount(order.soPendingAmt)) &&
            amounts.soCancelledAmt.equals(roundAmount(order.soCancelledAmt)) &&
            amounts.soBilledAmt.equals(roundAmount(order.soBilledAmt))) {
            return order;
        }
        return tx.saleOrder.update({
            where: { soId_soAccYear: { soId: order.soId, soAccYear: order.soAccYear } },
            data: amounts,
        });
    }
    summariseOrderLines(settledLines) {
        let totalBilledAmt = ZERO;
        let cancelledAmt = ZERO;
        let pendingAmt = ZERO;
        let deliveredItems = 0;
        let deliveredQty = ZERO;
        for (const { line, netQty: settledQty, delivered, cancelled, pending, billedAmt, } of settledLines) {
            const netQty = settledQty ?? roundQty(line.soiNetQty);
            const unitShare = netQty.greaterThan(0) ? dec(line.soiNetAmt).div(netQty) : ZERO;
            cancelledAmt = cancelledAmt.plus(cancelled.times(unitShare));
            pendingAmt = pendingAmt.plus(pending.times(unitShare));
            totalBilledAmt = totalBilledAmt.plus(billedAmt);
            deliveredQty = deliveredQty.plus(delivered);
            const lineStatus = this.deriveLineStatus(netQty, delivered, cancelled);
            if (lineStatus === SALE_ORDER_LINE_DELIVERED || lineStatus === SALE_ORDER_LINE_CANCELLED) {
                deliveredItems += 1;
            }
        }
        return {
            billedAmt: roundAmount(totalBilledAmt),
            cancelledAmt: roundAmount(cancelledAmt),
            pendingAmt: roundAmount(pendingAmt),
            totItems: settledLines.length,
            deliveredItems,
            ...this.deriveOrderStatus(settledLines.length, deliveredItems, deliveredQty),
        };
    }
    deriveLineStatus(netQty, delivered, cancelled) {
        const pending = roundQty(netQty.minus(delivered).minus(cancelled));
        if (roundQty(netQty).lessThanOrEqualTo(0)) {
            return SALE_ORDER_LINE_PENDING;
        }
        if (pending.lessThanOrEqualTo(0)) {
            return roundQty(delivered).lessThanOrEqualTo(0)
                ? SALE_ORDER_LINE_CANCELLED
                : SALE_ORDER_LINE_DELIVERED;
        }
        if (roundQty(delivered.plus(cancelled)).greaterThan(0)) {
            return SALE_ORDER_LINE_PARTIAL;
        }
        return SALE_ORDER_LINE_PENDING;
    }
    deriveOrderStatus(totItems, deliveredItems, deliveredQty) {
        const delivered = roundQty(deliveredQty).greaterThan(0);
        if (deliveredItems >= totItems) {
            if (!delivered) {
                return {
                    fulfilStatus: SALE_ORDER_FULFIL_CANCELLED,
                    headerStatus: SALE_ORDER_STATUS_CANCELLED,
                };
            }
            return {
                fulfilStatus: SALE_ORDER_FULFIL_COMPLETED,
                headerStatus: SALE_ORDER_FULFIL_COMPLETED,
            };
        }
        if (deliveredItems > 0 || delivered) {
            return { fulfilStatus: SALE_ORDER_FULFIL_PARTIAL, headerStatus: null };
        }
        return { fulfilStatus: SALE_ORDER_FULFIL_PENDING, headerStatus: null };
    }
    async syncOrderFulfilment(tx, request, actor, now) {
        if (request.refs.length === 0) {
            return [];
        }
        const targets = await this.resolveOrderRefs(tx, request.refs);
        const results = [];
        for (const order of targets) {
            const result = await this.syncOneOrderFulfilment(tx, order, actor, now, request.reopenRemark);
            if (result) {
                results.push(result);
            }
        }
        return results;
    }
    async resolveOrderRefs(tx, refs) {
        const byYear = new Map();
        for (const ref of refs) {
            const forYear = byYear.get(ref.srcAccYear) ?? [];
            forYear.push(ref);
            byYear.set(ref.srcAccYear, forYear);
        }
        const byOrder = new Map();
        const addressOf = (ref) => [ref.srcAccYear, ref.srcDocId, ref.soiId ?? '', ref.soLineNo ?? ''].join('|');
        const heldAddresses = new Set(refs.filter((ref) => ref.held).map(addressOf));
        for (const [srcAccYear, yearRefs] of byYear) {
            const srcDocIds = [...new Set(yearRefs.map((ref) => ref.srcDocId))];
            const lineIds = [
                ...new Set([...srcDocIds, ...yearRefs.flatMap((ref) => (ref.soiId ? [ref.soiId] : []))]),
            ];
            const [orders, orderLines] = await Promise.all([
                tx.saleOrder.findMany({
                    where: { soId: { in: srcDocIds }, soAccYear: srcAccYear, soIsDeleted: false },
                    select: { soId: true },
                }),
                tx.saleOrderItem.findMany({
                    where: { soiId: { in: lineIds }, soiAccYear: srcAccYear },
                    select: { soiId: true, soiOrderId: true, soiLineNo: true, soiIsDeleted: true },
                }),
            ]);
            const orderIds = new Set(orders.map((order) => order.soId));
            const lineById = new Map(orderLines.map((line) => [line.soiId, line]));
            for (const ref of yearRefs) {
                const held = heldAddresses.has(addressOf(ref));
                const byDocId = lineById.get(ref.srcDocId);
                const line = byDocId?.soiIsDeleted && !held ? undefined : byDocId;
                const soId = line ? line.soiOrderId : orderIds.has(ref.srcDocId) ? ref.srcDocId : null;
                if (soId === null && held) {
                    continue;
                }
                if (soId === null) {
                    (0, module_service_utils_1.throwSalesBadRequest)('Order not found', [
                        {
                            field: ref.fields.docId,
                            message: `No active order or order line found with id ${ref.srcDocId} in accounting ` +
                                `year ${srcAccYear}. ${ref.fields.docId} takes the sale order LINE's soi_id ` +
                                `(or the order's so_id with ${ref.fields.lineNo ?? 'a line number'}), and ` +
                                `${ref.fields.accYear} takes that order's OWN accounting year, not the bill's.`,
                            code: posting_types_1.SALES_ERROR_CODES.NOT_FOUND,
                        },
                    ]);
                }
                const own = line ?? (ref.soiId ? lineById.get(ref.soiId) : undefined);
                const soiId = own && own.soiOrderId === soId ? own.soiId : null;
                const lineNo = line ? line.soiLineNo : ref.soLineNo;
                const key = `${soId}|${srcAccYear}`;
                const entry = byOrder.get(key) ?? {
                    soId,
                    soAccYear: srcAccYear,
                    lines: [],
                    held: true,
                    fields: ref.fields,
                    lineNoField: null,
                };
                entry.held &&= held;
                if (soiId !== null || lineNo !== null) {
                    entry.lines.push({ soiId, lineNo, held, draft: ref.draft === true });
                    entry.lineNoField = entry.lineNoField ?? ref.fields.lineNo ?? null;
                }
                byOrder.set(key, entry);
            }
        }
        return [...byOrder.values()].sort((a, b) => (a.soId < b.soId ? -1 : a.soId > b.soId ? 1 : 0));
    }
    async syncOneOrderFulfilment(tx, target, actor, now, reopenRemark) {
        const { soId, soAccYear, fields } = target;
        await tx.$queryRaw `
      SELECT so_id
        FROM sales.sale_order
       WHERE so_id = ${soId}::uuid
         AND so_acc_year = ${soAccYear}::bpchar
         FOR UPDATE`;
        const order = await tx.saleOrder.findFirst({
            where: { soId, soAccYear, soIsDeleted: false },
        });
        if (!order && target.held) {
            return null;
        }
        if (!order) {
            (0, module_service_utils_1.throwSalesBadRequest)('Order not found', [
                {
                    field: fields.docId,
                    message: `No active order found with id ${soId} in accounting year ${soAccYear}`,
                    code: posting_types_1.SALES_ERROR_CODES.NOT_FOUND,
                },
            ]);
        }
        const everyLine = await tx.saleOrderItem.findMany({
            where: {
                soiOrderId: soId,
                soiAccYear: soAccYear,
            },
            orderBy: [{ soiLineNo: 'asc' }, { soiModifiedOn: 'asc' }],
        });
        const lines = everyLine.filter((line) => !line.soiIsDeleted);
        const named = new Set();
        const droppedLines = new Map();
        const unknownLineNos = new Set();
        let passedOver = false;
        for (const at of target.lines) {
            const line = (0, order_line_source_1.orderLineOf)(everyLine, { soiId: at.soiId, lineNo: at.lineNo });
            if (line && !line.soiIsDeleted) {
                named.add(line.soiId);
            }
            else if (line && at.draft && !at.held && line.soiId === at.soiId) {
                passedOver = true;
            }
            else if (!at.held) {
                unknownLineNos.add(at.lineNo ?? line?.soiLineNo ?? 0);
            }
            else if (line) {
                droppedLines.set(line.soiId, line);
            }
        }
        if (unknownLineNos.size > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Unknown order line', [
                {
                    field: target.lineNoField ?? fields.docId,
                    message: `Order ${order.soOrderRefno || soId} has no active line numbered ` +
                        [...unknownLineNos].sort((left, right) => left - right).join(', '),
                    code: posting_types_1.SALES_ERROR_CODES.LINE_NOT_FOUND,
                },
            ]);
        }
        const lineIds = everyLine.map((line) => line.soiId);
        const billedItems = await tx.saleBillItem.findMany({
            where: {
                sbiSrcDocType: sale_order_api_types_1.SALE_ORDER_SRC_DOC_TYPE,
                sbiSrcDocId: { in: [soId, ...lineIds] },
                sbiSrcDocYear: soAccYear,
                sbiIsDeleted: false,
                bill: { sbStatus: bill_api_types_1.BILL_STATUS_POSTED, sbIsDeleted: false },
            },
            select: {
                sbiSrcItemId: true,
                sbiSrcDocId: true,
                sbiSrcDocLineNo: true,
                sbiNetQty: true,
                sbiNetAmt: true,
            },
        });
        const billedByLine = (0, order_line_source_1.billedByOrderLine)(billedItems, everyLine);
        const challanByLineNo = await (0, order_challan_draws_1.challanDrawsOf)(tx, soAccYear, lines);
        const settle = (line, wanted, viaChallans) => {
            const stored = {
                line,
                netQty: roundQty(line.soiNetQty),
                delivered: roundQty(line.soiDeliveredQty),
                cancelled: roundQty(line.soiCancelledQty),
                pending: roundQty(line.soiPendingQty),
                billedAmt: roundAmount(line.soiBilledAmt),
                changed: false,
            };
            if (!wanted &&
                !billedByLine.has(line.soiId) &&
                !viaChallans) {
                return stored;
            }
            const billed = billedByLine.get(line.soiId) ?? { qty: ZERO, amt: ZERO };
            const delivered = roundQty(billed.qty.plus(viaChallans?.qty ?? ZERO));
            const billedAmt = roundAmount(billed.amt.plus(viaChallans?.billedAmt ?? ZERO));
            const cancelled = stored.cancelled;
            let netQty = stored.netQty;
            let pending = roundQty(netQty.minus(delivered).minus(cancelled));
            if (pending.isNegative()) {
                netQty = roundQty(delivered.plus(cancelled));
                pending = ZERO;
            }
            return {
                line,
                netQty,
                delivered,
                cancelled,
                pending,
                billedAmt,
                changed: !netQty.equals(stored.netQty) ||
                    !delivered.equals(stored.delivered) ||
                    !billedAmt.equals(stored.billedAmt),
            };
        };
        const settledLines = lines.map((line) => settle(line, named.has(line.soiId), challanByLineNo.get(line.soiLineNo)));
        const settledDropped = [];
        for (const line of droppedLines.values()) {
            const draws = await (0, order_challan_draws_1.challanDrawsOf)(tx, soAccYear, [line]);
            settledDropped.push(settle(line, true, draws.get(line.soiLineNo)));
        }
        const fulfilledLines = [];
        for (const settled of [...settledLines, ...settledDropped]) {
            if (!settled.changed) {
                continue;
            }
            const { line } = settled;
            const updated = await tx.saleOrderItem.update({
                where: { soiId_soiAccYear: { soiId: line.soiId, soiAccYear: line.soiAccYear } },
                data: {
                    soiNetQty: settled.netQty,
                    soiDeliveredQty: settled.delivered,
                    soiBilledAmt: settled.billedAmt,
                    soiModifiedOn: now,
                    soiModifiedBy: actor,
                },
            });
            await this.auditLogService.logEntityChange({
                action: 'update',
                tableName: SALE_ORDER_ITEM_TABLE_NAME,
                screenName: exports.SALE_ORDER_AUDIT_SCREEN_NAME,
                screenType: 'transaction',
                pk: line.soiId,
                displayName: `${order.soOrderRefno || order.soId} #${line.soiLineNo}`,
                originalRecord: this.toItemPayload(line),
                modifiedRecord: this.toItemPayload(updated),
                userId: actor,
                notes: line.soiIsDeleted
                    ? 'Deleted order line: its delivered quantity follows its bill, the order is unchanged'
                    : 'Order line fulfilment recomputed from its bills and challans',
            }, tx);
            if (line.soiIsDeleted) {
                continue;
            }
            fulfilledLines.push({
                soiId: line.soiId,
                soiLineNo: line.soiLineNo,
                soiNetQty: settled.netQty.toNumber(),
                soiDeliveredQty: settled.delivered.toNumber(),
                soiCancelledQty: settled.cancelled.toNumber(),
                soiPendingQty: dec(updated.soiPendingQty).toNumber(),
                soiBilledAmt: settled.billedAmt.toNumber(),
                soiLineStatus: updated.soiLineStatus,
            });
        }
        if (lines.length === 0 && (droppedLines.size > 0 || passedOver)) {
            return {
                soId,
                soAccYear,
                soStatus: order.soStatus,
                soFulfilStatus: order.soFulfilStatus,
                lines: [],
            };
        }
        const rollup = this.summariseOrderLines(settledLines);
        const reopenStatus = rollup.headerStatus === null && order.soStatus === SALE_ORDER_FULFIL_COMPLETED
            ? SALE_ORDER_STATUS_CONFIRMED
            : null;
        const soStatus = rollup.headerStatus ?? reopenStatus ?? order.soStatus;
        const headerChanged = fulfilledLines.length > 0 ||
            !rollup.billedAmt.equals(roundAmount(order.soBilledAmt)) ||
            !rollup.cancelledAmt.equals(roundAmount(order.soCancelledAmt)) ||
            !rollup.pendingAmt.equals(roundAmount(order.soPendingAmt)) ||
            rollup.totItems !== order.soTotItems ||
            rollup.deliveredItems !== order.soDeliveredItems ||
            rollup.fulfilStatus !== order.soFulfilStatus ||
            soStatus !== order.soStatus;
        if (!headerChanged) {
            return {
                soId,
                soAccYear,
                soStatus: order.soStatus,
                soFulfilStatus: order.soFulfilStatus,
                lines: [],
            };
        }
        const headerChanges = {
            soBilledAmt: rollup.billedAmt,
            soCancelledAmt: rollup.cancelledAmt,
            soPendingAmt: rollup.pendingAmt,
            soTotItems: rollup.totItems,
            soDeliveredItems: rollup.deliveredItems,
            soFulfilStatus: rollup.fulfilStatus,
            soModifiedOn: now,
            soModifiedBy: actor,
        };
        if (rollup.headerStatus) {
            headerChanges.soStatus = rollup.headerStatus;
        }
        else if (reopenStatus) {
            headerChanges.soStatus = reopenStatus;
            headerChanges.soCompletedOn = null;
        }
        const holdRelease = rollup.headerStatus
            ? finishedOrderHoldRelease(order, rollup.headerStatus, rollup.headerStatus === SALE_ORDER_STATUS_CANCELLED ? 'cancelled' : 'completed', actor, now)
            : null;
        if (holdRelease) {
            Object.assign(headerChanges, holdRelease.data);
        }
        if (rollup.fulfilStatus === SALE_ORDER_FULFIL_COMPLETED && !order.soCompletedOn) {
            headerChanges.soCompletedOn = now;
        }
        const result = await tx.saleOrder.updateMany({
            where: {
                soId,
                soAccYear,
                soIsDeleted: false,
            },
            data: headerChanges,
        });
        if (result.count === 0) {
            (0, module_service_utils_1.throwSalesNotFound)('Order not found', fields.docId, `No active order found with id ${soId} in accounting year ${soAccYear}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        if (soStatus !== order.soStatus) {
            await this.logStatusStep(tx, order, {
                event: reopenStatus
                    ? txn_status_log_helper_1.TxnStatusEvent.REOPENED
                    : soStatus === SALE_ORDER_STATUS_CANCELLED
                        ? txn_status_log_helper_1.TxnStatusEvent.CANCELLED
                        : txn_status_log_helper_1.TxnStatusEvent.CONVERTED,
                fromStatus: order.soStatus,
                toStatus: soStatus,
                remarks: reopenStatus
                    ? (reopenRemark ?? SALE_ORDER_REOPEN_REMARK)
                    : SALE_ORDER_FULFIL_STATUS_REMARK,
            }, actor, now);
        }
        if (holdRelease) {
            await this.logStatusStep(tx, order, {
                event: txn_status_log_helper_1.TxnStatusEvent.DELIVERY_RELEASED,
                fromStatus: soStatus,
                toStatus: soStatus,
                remarks: holdRelease.remarks,
            }, actor, now);
        }
        await this.auditLogService.logEntityChange({
            action: 'update',
            tableName: exports.SALE_ORDER_TABLE_NAME,
            screenName: exports.SALE_ORDER_AUDIT_SCREEN_NAME,
            screenType: 'transaction',
            pk: order.soId,
            displayName: order.soOrderRefno || order.soId,
            originalRecord: auditRecordOf(this.toPayload(order)),
            modifiedRecord: auditRecordOf(this.toPayload({ ...order, ...headerChanges })),
            userId: actor,
            notes: `Order fulfilment recomputed from its bills and challans (${fulfilledLines.length} line(s))`,
        }, tx);
        return {
            soId,
            soAccYear,
            soStatus,
            soFulfilStatus: rollup.fulfilStatus,
            lines: fulfilledLines,
        };
    }
    async logStatusStep(tx, order, step, actor, changedOn) {
        await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
            companyId: order.soCompanyId,
            branchId: order.soBranchId,
            tenantId: order.soTenantId,
            accYear: order.soAccYear,
            srcModule: sale_order_api_types_1.SALE_ORDER_STATUS_SRC_MODULE,
            srcDocType: sale_order_api_types_1.SALE_ORDER_STATUS_SRC_DOC_TYPE,
            srcDocId: order.soId,
            srcDocRefno: order.soOrderRefno,
            event: step.event,
            fromStatus: step.fromStatus,
            toStatus: step.toStatus,
            changedOn,
            changedBy: actor,
            remarks: step.remarks,
            deviceId: order.soDeviceId,
            sessionId: order.soSessionId,
        });
    }
    async createOrder(saveOrderDto) {
        try {
            return await this.prisma.$transaction((tx) => this.createOrderInTx(tx, saveOrderDto));
        }
        catch (error) {
            this.throwIfDuplicate(error);
            throw error;
        }
    }
    async createOrderInTx(tx, saveOrderDto) {
        saveOrderDto.soSessionId = await (0, till_session_id_1.tillSessionIdOrNull)(tx, saveOrderDto.soSessionId);
        const normalizedCustName = (0, module_service_utils_1.normalizeRequiredText)(saveOrderDto.soCustName ?? '', 'soCustName');
        this.ensureAdvanceRollupsAreConsistent(saveOrderDto, undefined);
        await (0, order_save_guards_1.assertPriceLevelsExist)(tx, saveOrderDto);
        const now = new Date();
        const createdBy = this.signedInActor();
        const orderDate = saveOrderDto.soOrderDate ? new Date(saveOrderDto.soOrderDate) : now;
        const orderNumber = await (0, voucher_sequence_helper_1.allocateVoucherNumber)(tx, {
            vchrTypeId: SALE_ORDER_VCHR_TYPE_ID,
            companyId: saveOrderDto.soCompanyId,
            branchId: saveOrderDto.soBranchId,
            accYear: saveOrderDto.soAccYear,
            documentDate: orderDate,
        });
        const data = {
            soCompanyId: saveOrderDto.soCompanyId,
            soBranchId: saveOrderDto.soBranchId,
            soTenantId: saveOrderDto.soTenantId,
            soAccYear: saveOrderDto.soAccYear,
            soDeviceId: saveOrderDto.soDeviceId,
            soPriceLevel: saveOrderDto.soPriceLevel,
            soOrderSlno: orderNumber.lastNo,
            soOrderRefno: orderNumber.refno,
            soOrderDate: orderDate,
            soCustId: saveOrderDto.soCustId,
            soCustName: normalizedCustName,
            soUserId: saveOrderDto.soUserId,
            soCreatedOn: now,
            soCreatedBy: createdBy,
            soStatus: 'DRAFT',
        };
        this.applyOptionalFields(data, saveOrderDto);
        data.soCustName = normalizedCustName;
        data.soOrderDate = orderDate;
        if (saveOrderDto.soAdvanceBalanceAmt === undefined) {
            data.soAdvanceBalanceAmt = this.deriveAdvanceBalance(saveOrderDto, undefined);
        }
        const created = await tx.saleOrder.create({ data });
        const scope = {
            soId: created.soId,
            soCompanyId: created.soCompanyId,
            soBranchId: created.soBranchId,
            soTenantId: created.soTenantId,
            soAccYear: created.soAccYear,
            soPriceLevel: created.soPriceLevel,
            soOrderSlno: created.soOrderSlno,
            soOrderDate: created.soOrderDate,
            soCustId: created.soCustId,
            soUserId: created.soUserId,
            soSessionId: created.soSessionId,
            soDeviceId: created.soDeviceId,
        };
        const items = await this.syncItems(tx, scope, saveOrderDto.items, createdBy);
        const charges = await this.chargeDetailService.syncDocumentCharges(tx, this.toChargeScope(scope), saveOrderDto.charges, createdBy, sale_order_api_types_1.SALE_ORDER_CHARGE_AUDIT);
        const tenders = await this.tenderDetailService.syncDocumentTenders(tx, this.toTenderScope(scope), saveOrderDto.tenders, createdBy, sale_order_api_types_1.SALE_ORDER_TENDER_AUDIT);
        const posting = await this.syncAdvanceVoucher(tx, created, createdBy, now, (0, pdc_register_helper_1.matchChequeDetails)(saveOrderDto.tenders ?? [], tenders));
        const advanced = await this.restateAdvanceRollups(tx, created, posting, saveOrderDto);
        const restated = await this.restateOrderAmounts(tx, advanced, items);
        await this.logStatusStep(tx, restated, { event: txn_status_log_helper_1.TxnStatusEvent.CREATED, fromStatus: null, toStatus: restated.soStatus }, createdBy, now);
        const payload = this.toPayload({
            ...restated,
            items,
            charges,
            tenders: await this.withChequeDetails(tx, tenders),
        }, {
            ...EMPTY_NAME_MAPS,
            actorNameById: await this.resolveActorNames(tx, [restated.soCreatedBy]),
        });
        await this.writeRevision(tx, created, null, createdBy, 'Order created');
        return payload;
    }
    async writeRevision(tx, order, before, actor, notes) {
        const after = await this.getById(order.soId, order.soCompanyId, order.soBranchId, order.soAccYear, tx);
        const { revNo } = await this.auditLogService.logDocumentRevision({
            screenName: exports.SALE_ORDER_AUDIT_SCREEN_NAME,
            tableName: exports.SALE_ORDER_TABLE_NAME,
            docId: order.soId,
            displayName: after.soOrderRefno || order.soId,
            before: before === null ? null : auditRecordOf(before),
            after: auditRecordOf(after),
            userId: actor,
            branchId: order.soBranchId,
            deviceId: after.soDeviceId ?? null,
            notes,
        }, tx);
        return { revNo, after };
    }
    async updateOrder(saveOrderDto) {
        try {
            return await this.prisma.$transaction((tx) => this.updateOrderInTx(tx, saveOrderDto));
        }
        catch (error) {
            this.throwIfDuplicate(error);
            throw error;
        }
    }
    async updateOrderInTx(tx, saveOrderDto, options = {}) {
        saveOrderDto.soSessionId = await (0, till_session_id_1.tillSessionIdOrNull)(tx, saveOrderDto.soSessionId);
        const soId = saveOrderDto.soId;
        await tx.$queryRaw `
      SELECT so_id FROM sales.sale_order
       WHERE so_id = ${soId}::uuid AND so_is_deleted = false
       FOR UPDATE`;
        const existing = await tx.saleOrder.findFirst({
            where: {
                soId,
                soIsDeleted: false,
            },
        });
        if (!existing) {
            (0, module_service_utils_1.throwSalesNotFound)('Order not found', 'soId', `No active order found with id ${soId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        assertSaleOrderNotTerminal(existing);
        await this.assertAmendRightToEdit(tx, existing);
        (0, order_save_guards_1.assertOrderNotChanged)(existing, saveOrderDto);
        await (0, order_save_guards_1.assertPriceLevelsExist)(tx, saveOrderDto);
        await (0, order_line_taken_guard_1.keepTakenOrderLines)(tx, existing, saveOrderDto.items);
        const writesRevision = options.revision !== false;
        const before = writesRevision
            ? await this.getById(existing.soId, existing.soCompanyId, existing.soBranchId, existing.soAccYear, tx)
            : null;
        this.ensureAdvanceRollupsAreConsistent(saveOrderDto, existing);
        const now = new Date();
        const modifiedBy = this.signedInActor();
        const data = {
            soModifiedOn: now,
            soModifiedBy: modifiedBy,
        };
        this.applyOptionalFields(data, saveOrderDto);
        if (saveOrderDto.soAdvanceBalanceAmt === undefined &&
            (saveOrderDto.soAdvanceRecdAmt !== undefined ||
                saveOrderDto.soAdvanceAdjustedAmt !== undefined ||
                saveOrderDto.soAdvanceRefundAmt !== undefined ||
                saveOrderDto.soAdvanceForfeitAmt !== undefined)) {
            data.soAdvanceBalanceAmt = this.deriveAdvanceBalance(saveOrderDto, existing);
        }
        const updated = await tx.saleOrder.update({
            where: { soId_soAccYear: { soId: existing.soId, soAccYear: existing.soAccYear } },
            data,
        });
        const scope = {
            soId: updated.soId,
            soCompanyId: updated.soCompanyId,
            soBranchId: updated.soBranchId,
            soTenantId: updated.soTenantId,
            soAccYear: updated.soAccYear,
            soPriceLevel: updated.soPriceLevel,
            soOrderSlno: updated.soOrderSlno,
            soOrderDate: updated.soOrderDate,
            soCustId: updated.soCustId,
            soUserId: updated.soUserId,
            soSessionId: updated.soSessionId,
            soDeviceId: updated.soDeviceId,
        };
        const items = await this.syncItems(tx, scope, saveOrderDto.items, modifiedBy);
        const charges = await this.chargeDetailService.syncDocumentCharges(tx, this.toChargeScope(scope), saveOrderDto.charges, modifiedBy, sale_order_api_types_1.SALE_ORDER_CHARGE_AUDIT);
        const tenders = await this.tenderDetailService.syncDocumentTenders(tx, this.toTenderScope(scope), saveOrderDto.tenders, modifiedBy, sale_order_api_types_1.SALE_ORDER_TENDER_AUDIT);
        const postingSource = saveOrderDto.tenders !== undefined && saveOrderDto.soAdvanceRecdAmt === undefined
            ? { ...updated, soAdvanceRecdAmt: ZERO }
            : updated;
        const posting = await this.syncAdvanceVoucher(tx, postingSource, modifiedBy, now, (0, pdc_register_helper_1.matchChequeDetails)(saveOrderDto.tenders ?? [], tenders));
        const advanced = await this.restateAdvanceRollups(tx, updated, posting, saveOrderDto);
        const restated = await this.restateOrderAmounts(tx, advanced, items);
        const payload = this.toPayload({
            ...restated,
            items,
            charges,
            tenders: await this.withChequeDetails(tx, tenders),
        }, {
            ...EMPTY_NAME_MAPS,
            actorNameById: await this.resolveActorNames(tx, [
                restated.soCreatedBy,
                restated.soModifiedBy,
            ]),
        });
        if (writesRevision) {
            await this.writeRevision(tx, restated, before, modifiedBy, 'Order updated');
        }
        return payload;
    }
    async syncItems(tx, scope, inputItems, actorId) {
        const existing = await tx.saleOrderItem.findMany({
            where: { soiOrderId: scope.soId, soiIsDeleted: false },
            orderBy: { soiLineNo: 'asc' },
        });
        if (inputItems === undefined) {
            return existing;
        }
        await (0, tax_rate_reference_helper_1.assertTaxRateRefs)(tx, (0, tax_rate_reference_helper_1.collectTaxRateRefs)(inputItems, (item) => item.soiTaxId, (index) => `items.${index}.soiTaxId`), 'Invalid order item tax rate');
        const existingMap = new Map(existing.map((item) => [item.soiId, item]));
        const now = new Date();
        const resolvedItems = inputItems.map((inputItem, index) => ({
            inputItem,
            lineNo: inputItem.soiLineNo ?? index + 1,
        }));
        const seenLineNos = new Set();
        const keptIds = new Set();
        for (const { inputItem, lineNo } of resolvedItems) {
            if (seenLineNos.has(lineNo)) {
                (0, module_service_utils_1.throwSalesConflict)('Duplicate order line number is not allowed', [
                    {
                        field: 'soiLineNo',
                        message: `An order line already exists with line number ${lineNo}`,
                        code: posting_types_1.SALES_ERROR_CODES.LINE_NO_DUPLICATE,
                    },
                ]);
            }
            seenLineNos.add(lineNo);
            if (inputItem.soiId) {
                if (!existingMap.has(inputItem.soiId)) {
                    (0, module_service_utils_1.throwSalesNotFound)('Order item not found', 'soiId', `No active order line found with id ${inputItem.soiId} on this order`, posting_types_1.SALES_ERROR_CODES.LINE_NOT_FOUND);
                }
                keptIds.add(inputItem.soiId);
            }
        }
        await this.softDeleteItems(tx, existing.filter((item) => !keptIds.has(item.soiId)), actorId, now);
        const reordersItems = resolvedItems.some(({ inputItem, lineNo }) => inputItem.soiId !== undefined && existingMap.get(inputItem.soiId)?.soiLineNo !== lineNo);
        if (reordersItems && keptIds.size > 0) {
            await tx.saleOrderItem.updateMany({
                where: { soiId: { in: [...keptIds] } },
                data: { soiLineNo: { increment: Math.max(...seenLineNos) + 1 } },
            });
        }
        const persisted = [];
        for (const { inputItem, lineNo } of resolvedItems) {
            if (inputItem.soiId) {
                const existingItem = existingMap.get(inputItem.soiId);
                this.ensureOrderItemValuesAreAllowed(inputItem, existingItem);
                const updateData = {
                    soiLineNo: lineNo,
                    soiItemId: inputItem.soiItemId ?? existingItem.soiItemId,
                    soiItemUnitId: inputItem.soiItemUnitId ?? existingItem.soiItemUnitId,
                    soiPriceLevel: inputItem.soiPriceLevel ?? scope.soPriceLevel,
                    soiModifiedOn: now,
                    soiModifiedBy: actorId,
                };
                (0, module_service_utils_1.applyPresentFields)(updateData, inputItem, SALE_ORDER_ITEM_OPTIONAL_FIELDS, SALE_ORDER_ITEM_DATE_TRANSFORMS);
                this.applyDerivedItemQuantities(updateData, inputItem, existingItem);
                const updated = await tx.saleOrderItem.update({
                    where: {
                        soiId_soiAccYear: { soiId: inputItem.soiId, soiAccYear: existingItem.soiAccYear },
                    },
                    data: updateData,
                });
                persisted.push(updated);
                continue;
            }
            this.ensureOrderItemValuesAreAllowed(inputItem, undefined);
            const createData = {
                soiOrderId: scope.soId,
                soiCompanyId: inputItem.soiCompanyId ?? scope.soCompanyId,
                soiBranchId: inputItem.soiBranchId ?? scope.soBranchId,
                soiTenantId: inputItem.soiTenantId ?? scope.soTenantId,
                soiAccYear: inputItem.soiAccYear ?? scope.soAccYear,
                soiLineNo: lineNo,
                soiItemId: this.requireItemField(inputItem.soiItemId, 'soiItemId'),
                soiItemUnitId: this.requireItemField(inputItem.soiItemUnitId, 'soiItemUnitId'),
                soiPriceLevel: inputItem.soiPriceLevel ?? scope.soPriceLevel,
                soiCreatedOn: now,
                soiCreatedBy: actorId,
            };
            (0, module_service_utils_1.applyPresentFields)(createData, inputItem, SALE_ORDER_ITEM_OPTIONAL_FIELDS, SALE_ORDER_ITEM_DATE_TRANSFORMS);
            this.applyDerivedItemQuantities(createData, inputItem, undefined);
            const created = await tx.saleOrderItem.create({ data: createData });
            persisted.push(created);
        }
        return persisted.sort((left, right) => left.soiLineNo - right.soiLineNo);
    }
    async softDeleteItems(tx, removed, actorId, now) {
        for (const removedItem of removed) {
            await tx.saleOrderItem.update({
                where: {
                    soiId_soiAccYear: { soiId: removedItem.soiId, soiAccYear: removedItem.soiAccYear },
                },
                data: {
                    soiIsDeleted: true,
                    soiModifiedOn: now,
                    soiModifiedBy: actorId,
                },
            });
        }
    }
    async syncAdvanceVoucher(tx, order, actor, now, chequeDetails = {}) {
        const tenders = await this.tenderDetailService.findDocumentTenders(tx, sale_order_api_types_1.SALE_ORDER_TENDER_SRC_MODULE, sale_order_api_types_1.SALE_ORDER_TENDER_SRC_DOC_TYPE, order.soId);
        return (0, order_advance_posting_helper_1.syncOrderAdvancePosting)(tx, order, tenders.map((tender) => tender.tdId in chequeDetails ? { ...tender, cheque: chequeDetails[tender.tdId] } : tender), actor, now);
    }
    async withChequeDetails(client, tenders) {
        const isCheque = (t) => Number(t.tdTenderTypeId) === pdc_register_helper_1.CHEQUE_TENDER_TYPE_ID;
        const details = await (0, pdc_register_helper_1.readPdcChequeDetails)(client, tenders.filter(isCheque).map((t) => t.tdId));
        return tenders.map((t) => ({
            ...t,
            cheque: isCheque(t) ? (details.get(t.tdId) ?? null) : null,
        }));
    }
    describeDuplicate(error) {
        const target = error?.meta?.target;
        const targetText = Array.isArray(target)
            ? target.join(',')
            : typeof target === 'string'
                ? target
                : '';
        if (targetText.includes('sale_order_item')) {
            return {
                message: 'Duplicate order line number is not allowed',
                errors: [
                    {
                        field: 'soiLineNo',
                        message: 'An order line already exists with this line number',
                        code: posting_types_1.SALES_ERROR_CODES.LINE_NO_DUPLICATE,
                    },
                ],
            };
        }
        return {
            message: 'Order number already exists',
            errors: [
                {
                    field: 'soOrderRefno',
                    message: 'An order already exists with this order number in this company/branch/year scope',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.ORDER_NO_TAKEN,
                },
            ],
        };
    }
    ensureOrderValuesAreAllowed(dto) {
        const values = {
            soDocType: dto.soDocType,
            soOrderType: dto.soOrderType,
            soPriority: dto.soPriority,
            soDeliveryMode: dto.soDeliveryMode,
            soStatus: dto.soStatus,
            soFulfilStatus: dto.soFulfilStatus,
            soPayStatus: dto.soPayStatus,
            soAdvancePolicy: dto.soAdvancePolicy,
            soAdvanceStatus: dto.soAdvanceStatus,
        };
        const details = [];
        for (const guard of SALE_ORDER_VALUE_GUARDS) {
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
                    code: sale_order_error_codes_1.SaleOrderErrorCode.VALUE_NOT_ALLOWED,
                });
            }
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid order value', details);
        }
    }
    ensureAdvanceRollupsAreConsistent(dto, existing) {
        const details = [];
        const recd = roundAmount(merged(dto.soAdvanceRecdAmt, existing?.soAdvanceRecdAmt));
        const adjusted = roundAmount(merged(dto.soAdvanceAdjustedAmt, existing?.soAdvanceAdjustedAmt));
        const refund = roundAmount(merged(dto.soAdvanceRefundAmt, existing?.soAdvanceRefundAmt));
        const forfeit = roundAmount(merged(dto.soAdvanceForfeitAmt, existing?.soAdvanceForfeitAmt));
        const required = roundAmount(merged(dto.soAdvanceRequired, existing?.soAdvanceRequired));
        const amounts = [
            ['soAdvanceRequired', required],
            ['soAdvanceRecdAmt', recd],
            ['soAdvanceAdjustedAmt', adjusted],
            ['soAdvanceRefundAmt', refund],
            ['soAdvanceForfeitAmt', forfeit],
        ];
        for (const [field, amount] of amounts) {
            if (amount.isNegative()) {
                details.push({
                    field,
                    message: `${field} must not be negative`,
                    code: sale_order_error_codes_1.SaleOrderErrorCode.NEGATIVE_VALUE,
                });
            }
        }
        const expectedBalance = roundAmount(recd.minus(adjusted).minus(refund).minus(forfeit));
        if (dto.soAdvanceBalanceAmt !== undefined) {
            const balance = roundAmount(dto.soAdvanceBalanceAmt);
            if (balance.isNegative()) {
                details.push({
                    field: 'soAdvanceBalanceAmt',
                    message: 'soAdvanceBalanceAmt must not be negative',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.NEGATIVE_VALUE,
                });
            }
            if (!balance.equals(expectedBalance)) {
                details.push({
                    field: 'soAdvanceBalanceAmt',
                    message: 'soAdvanceBalanceAmt must equal soAdvanceRecdAmt − soAdvanceAdjustedAmt − ' +
                        'soAdvanceRefundAmt − soAdvanceForfeitAmt (ck_so_advance_balance)',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.ADVANCE_BALANCE_MISMATCH,
                });
            }
        }
        else if (expectedBalance.isNegative()) {
            details.push({
                field: 'soAdvanceBalanceAmt',
                message: 'The advance roll-ups use more than was received: received − adjusted − refunded − ' +
                    'forfeited must not be negative',
                code: sale_order_error_codes_1.SaleOrderErrorCode.ADVANCE_OVERUSED,
            });
        }
        const policy = merged(dto.soAdvancePolicy, existing?.soAdvancePolicy) ?? 'NONE';
        const perc = dec(merged(dto.soAdvancePerc, existing?.soAdvancePerc));
        if (policy === 'PERC' && perc.lessThanOrEqualTo(0)) {
            details.push({
                field: 'soAdvancePerc',
                message: "soAdvancePerc must be greater than 0 when soAdvancePolicy is 'PERC'",
                code: sale_order_error_codes_1.SaleOrderErrorCode.ADVANCE_PERC_REQUIRED,
            });
        }
        if (policy === 'FIXED' && required.lessThanOrEqualTo(0)) {
            details.push({
                field: 'soAdvanceRequired',
                message: "soAdvanceRequired must be greater than 0 when soAdvancePolicy is 'FIXED'",
                code: sale_order_error_codes_1.SaleOrderErrorCode.ADVANCE_AMOUNT_REQUIRED,
            });
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid order value', details);
        }
    }
    async heldAdvanceBalance(tx, order) {
        const live = await (0, order_advance_posting_helper_1.readOrderAdvanceBalance)(tx, order);
        return live ? live.pendingAmount : dec(order.soAdvanceBalanceAmt);
    }
    async restateAdvanceRollups(tx, order, posting, dto) {
        const live = await (0, order_advance_posting_helper_1.readOrderAdvanceBalance)(tx, order);
        let rollups = null;
        if (live) {
            rollups = this.advanceRollupsFromLive(order, live);
        }
        else if (posting.action === 'cancelled' &&
            order.soStatus !== SALE_ORDER_STATUS_CANCELLED &&
            dto.soAdvanceRecdAmt === undefined &&
            dto.soAdvanceBalanceAmt === undefined &&
            dec(order.soAdvanceRefundAmt).isZero() &&
            dec(order.soAdvanceForfeitAmt).isZero()) {
            rollups = {
                soAdvanceRecdAmt: ZERO,
                soAdvanceAdjustedAmt: ZERO,
                soAdvanceBalanceAmt: ZERO,
                soAdvanceStatus: this.deriveAdvanceStatus(order, ZERO, ZERO),
            };
        }
        if (!rollups ||
            (dec(order.soAdvanceRecdAmt).equals(rollups.soAdvanceRecdAmt) &&
                dec(order.soAdvanceAdjustedAmt).equals(rollups.soAdvanceAdjustedAmt) &&
                dec(order.soAdvanceBalanceAmt).equals(rollups.soAdvanceBalanceAmt) &&
                order.soAdvanceStatus === rollups.soAdvanceStatus)) {
            return order;
        }
        return tx.saleOrder.update({
            where: { soId_soAccYear: { soId: order.soId, soAccYear: order.soAccYear } },
            data: rollups,
        });
    }
    advanceRollupsFromLive(order, live) {
        const recd = roundAmount(live.billAmount);
        const givenBack = roundAmount(dec(order.soAdvanceRefundAmt).plus(dec(order.soAdvanceForfeitAmt)));
        const usedUp = recd.minus(roundAmount(live.pendingAmount)).minus(givenBack);
        const adjusted = usedUp.isNegative() ? ZERO : usedUp;
        const balance = recd.minus(adjusted).minus(givenBack);
        return {
            soAdvanceRecdAmt: recd,
            soAdvanceAdjustedAmt: adjusted,
            soAdvanceBalanceAmt: balance.isNegative() ? ZERO : balance,
            soAdvanceStatus: this.deriveAdvanceStatus(order, recd, balance),
        };
    }
    deriveAdvanceStatus(order, recd, balance) {
        const required = dec(order.soAdvanceRequired);
        if (!recd.greaterThan(0)) {
            return required.greaterThan(0) ? 'PENDING' : 'NONE';
        }
        if (balance.greaterThan(0)) {
            return required.greaterThan(recd) ? 'PARTIAL' : 'RECEIVED';
        }
        const refund = dec(order.soAdvanceRefundAmt);
        const forfeit = dec(order.soAdvanceForfeitAmt);
        const adjusted = recd.minus(refund).minus(forfeit);
        if (forfeit.greaterThan(refund) && forfeit.greaterThan(adjusted)) {
            return 'FORFEITED';
        }
        if (refund.greaterThan(adjusted)) {
            return 'REFUNDED';
        }
        return 'ADJUSTED';
    }
    deriveAdvanceBalance(dto, existing) {
        const recd = dec(merged(dto.soAdvanceRecdAmt, existing?.soAdvanceRecdAmt));
        const adjusted = dec(merged(dto.soAdvanceAdjustedAmt, existing?.soAdvanceAdjustedAmt));
        const refund = dec(merged(dto.soAdvanceRefundAmt, existing?.soAdvanceRefundAmt));
        const forfeit = dec(merged(dto.soAdvanceForfeitAmt, existing?.soAdvanceForfeitAmt));
        return roundAmount(recd.minus(adjusted).minus(refund).minus(forfeit));
    }
    ensureOrderItemValuesAreAllowed(inputItem, existingItem) {
        const details = [];
        if (inputItem.soiFreeType !== undefined && inputItem.soiFreeType !== null) {
            if (!SALE_ORDER_ITEM_FREE_TYPES.includes(inputItem.soiFreeType)) {
                details.push({
                    field: 'soiFreeType',
                    message: `soiFreeType must be one of: ${SALE_ORDER_ITEM_FREE_TYPES.join(', ')}`,
                    code: sale_order_error_codes_1.SaleOrderErrorCode.VALUE_NOT_ALLOWED,
                });
            }
        }
        if (inputItem.soiLineStatus !== undefined) {
            if (inputItem.soiLineStatus === null ||
                !SALE_ORDER_ITEM_LINE_STATUSES.includes(inputItem.soiLineStatus)) {
                details.push({
                    field: 'soiLineStatus',
                    message: `soiLineStatus must be one of: ${SALE_ORDER_ITEM_LINE_STATUSES.join(', ')}`,
                    code: sale_order_error_codes_1.SaleOrderErrorCode.VALUE_NOT_ALLOWED,
                });
            }
        }
        if (inputItem.soiSize !== undefined && inputItem.soiSize !== null) {
            if (inputItem.soiSize.trim().length === 0) {
                details.push({
                    field: 'soiSize',
                    message: 'soiSize must not be blank; omit it or send null instead',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.SIZE_BLANK,
                });
            }
        }
        const orderQty = roundQty(merged(inputItem.soiOrderQty, existingItem?.soiOrderQty));
        const deliveredQty = roundQty(merged(inputItem.soiDeliveredQty, existingItem?.soiDeliveredQty));
        const cancelledQty = roundQty(merged(inputItem.soiCancelledQty, existingItem?.soiCancelledQty));
        const reservedQty = roundQty(merged(inputItem.soiReservedQty, existingItem?.soiReservedQty));
        for (const [field, qty] of [
            ['soiOrderQty', orderQty],
            ['soiDeliveredQty', deliveredQty],
            ['soiCancelledQty', cancelledQty],
        ]) {
            if (qty.isNegative()) {
                details.push({
                    field,
                    message: `${field} must not be negative`,
                    code: sale_order_error_codes_1.SaleOrderErrorCode.NEGATIVE_VALUE,
                });
            }
        }
        if (inputItem.soiPendingQty !== undefined && dec(inputItem.soiPendingQty).isNegative()) {
            details.push({
                field: 'soiPendingQty',
                message: 'soiPendingQty must not be negative',
                code: sale_order_error_codes_1.SaleOrderErrorCode.NEGATIVE_VALUE,
            });
        }
        if (reservedQty.isNegative() || reservedQty.greaterThan(orderQty)) {
            details.push({
                field: 'soiReservedQty',
                message: 'soiReservedQty must be between 0 and soiOrderQty (ck_soi_reserved)',
                code: sale_order_error_codes_1.SaleOrderErrorCode.RESERVED_OUT_OF_RANGE,
            });
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid order item value', details);
        }
    }
    applyDerivedItemQuantities(data, inputItem, existingItem) {
        const orderQty = roundQty(merged(inputItem.soiOrderQty, existingItem?.soiOrderQty));
        if (!existingItem && inputItem.soiNetQty === undefined) {
            data.soiNetQty = orderQty;
        }
        const netQty = inputItem.soiNetQty !== undefined
            ? roundQty(inputItem.soiNetQty)
            : existingItem
                ? roundQty(existingItem.soiNetQty)
                : orderQty;
        const deliveredQty = roundQty(merged(inputItem.soiDeliveredQty, existingItem?.soiDeliveredQty));
        const cancelledQty = roundQty(merged(inputItem.soiCancelledQty, existingItem?.soiCancelledQty));
        const derivedPending = roundQty(netQty.minus(deliveredQty).minus(cancelledQty));
        if (derivedPending.isNegative()) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid order item value', [
                {
                    field: 'soiNetQty',
                    message: 'soiDeliveredQty + soiCancelledQty must not exceed soiNetQty ' +
                        '(soi_pending_qty is derived from the three and ck_soi_qty_signs keeps it positive)',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.QTY_OVER_NET,
                },
            ]);
        }
        if (inputItem.soiPendingQty !== undefined &&
            !roundQty(inputItem.soiPendingQty).equals(derivedPending)) {
            (0, module_service_utils_1.throwSalesBadRequest)('Invalid order item value', [
                {
                    field: 'soiPendingQty',
                    message: 'soiPendingQty is derived by the database as soiNetQty − soiDeliveredQty − ' +
                        'soiCancelledQty and cannot be set; omit it or send the derived value',
                    code: sale_order_error_codes_1.SaleOrderErrorCode.PENDING_QTY_DERIVED,
                },
            ]);
        }
    }
    requireItemField(value, field) {
        if (!value) {
            (0, module_service_utils_1.throwSalesBadRequest)(`${field} is required for a new entry`, [
                {
                    field,
                    message: `${field} must be provided when creating this entry`,
                    code: posting_types_1.SALES_ERROR_CODES.LINE_FIELD_REQUIRED,
                },
            ]);
        }
        return value;
    }
    toChargeScope(scope) {
        return {
            cdDocType: sale_order_api_types_1.SALE_ORDER_CHARGE_DOC_TYPE,
            cdDocId: scope.soId,
            cdCompId: scope.soCompanyId,
            cdBranchId: scope.soBranchId,
            cdAccYear: scope.soAccYear,
            cdVoucherNo: scope.soOrderSlno,
        };
    }
    toTenderScope(scope) {
        return {
            tdSrcModule: sale_order_api_types_1.SALE_ORDER_TENDER_SRC_MODULE,
            tdSrcDocType: sale_order_api_types_1.SALE_ORDER_TENDER_SRC_DOC_TYPE,
            tdSrcDocId: scope.soId,
            tdCompanyId: scope.soCompanyId,
            tdBranchId: scope.soBranchId,
            tdTenantId: scope.soTenantId,
            tdAccYear: scope.soAccYear,
            tdDocDate: scope.soOrderDate,
            tdPartyLedgerId: scope.soCustId,
            tdUserId: scope.soUserId,
            tdSessionId: scope.soSessionId,
            tdDeviceId: scope.soDeviceId,
            tdDrCr: sale_order_api_types_1.SALE_ORDER_TENDER_DR_CR,
        };
    }
    applyOptionalFields(data, dto) {
        (0, module_service_utils_1.applyPresentFields)(data, dto, SALE_ORDER_OPTIONAL_FIELDS, SALE_ORDER_DATE_TRANSFORMS);
    }
    async resolveGodowns(items = [], client = this.prisma) {
        const godownIds = [
            ...new Set(items
                .map((item) => item.soiGodownId)
                .filter((godownId) => godownId !== null)),
        ];
        if (godownIds.length === 0) {
            return new Map();
        }
        const godowns = await client.godownLocation.findMany({
            where: { gdlId: { in: godownIds } },
            select: { gdlId: true, gdlName: true, gdlNegativeStock: true },
        });
        return new Map(godowns.map((godown) => [
            godown.gdlId,
            { gdlName: godown.gdlName, gdlNegativeStock: godown.gdlNegativeStock },
        ]));
    }
    async resolveActorNames(client, actors) {
        const ids = distinctIds(actors
            .map((actor) => actor?.trim().toLowerCase())
            .filter((actor) => typeof actor === 'string' && ACTOR_UUID.test(actor)));
        if (ids.length === 0) {
            return new Map();
        }
        const users = await client.userMaster.findMany({
            where: { usrId: { in: ids } },
            select: { usrId: true, usrLoginName: true },
        });
        return new Map(users.map((user) => [user.usrId.toLowerCase(), user.usrLoginName.trim()]));
    }
    async resolveDisplayNames(record, charges, tenders, client = this.prisma) {
        const items = record.items ?? [];
        const companyIds = distinctIds([
            record.soCompanyId,
            ...items.map((item) => item.soiCompanyId),
            ...charges.map((charge) => charge.cdCompId),
            ...tenders.map((tender) => tender.tdCompanyId),
        ]);
        const branchIds = distinctIds([
            record.soBranchId,
            ...items.map((item) => item.soiBranchId),
            ...charges.map((charge) => charge.cdBranchId),
        ]);
        const employeeIds = distinctIds([
            ...(record.soSalesmanId ?? []),
            ...items.map((item) => item.soiSalesmanId),
        ]);
        const ledgerIds = distinctIds(tenders.map((tender) => tender.tdPartyLedgerId));
        const userIds = distinctIds(tenders.map((tender) => tender.tdUserId));
        const [companies, branches, employees, ledgers, users, actorNameById, godownById, defaultGodownByLine,] = await Promise.all([
            companyIds.length
                ? client.company.findMany({
                    where: { compId: { in: companyIds } },
                    select: { compId: true, compName: true, compNegStkApl: true, compIsDeleted: true },
                })
                : [],
            branchIds.length
                ? client.branchMaster.findMany({
                    where: { brId: { in: branchIds } },
                    select: { brId: true, brName: true },
                })
                : [],
            employeeIds.length
                ? client.employeeMaster.findMany({
                    where: { empId: { in: employeeIds } },
                    select: { empId: true, empName: true },
                })
                : [],
            ledgerIds.length
                ? client.accLedgerMaster.findMany({
                    where: { ledId: { in: ledgerIds } },
                    select: { ledId: true, ledName: true },
                })
                : [],
            userIds.length
                ? client.userMaster.findMany({
                    where: { usrId: { in: userIds } },
                    select: { usrId: true, usrDisplayName: true },
                })
                : [],
            this.resolveActorNames(client, [record.soCreatedBy, record.soModifiedBy]),
            this.resolveGodowns(items, client),
            (0, sale_line_godown_utils_1.resolveDefaultSaleGodowns)(client, record.soBranchId, items
                .filter((item) => item.soiGodownId === null)
                .map((item) => ({ itemId: item.soiItemId, iucId: item.soiItemUnitId }))),
        ]);
        const orderCompany = companies.find((company) => company.compId === record.soCompanyId && !company.compIsDeleted);
        return {
            companyNameById: new Map(companies.map((company) => [company.compId, company.compName])),
            branchNameById: new Map(branches.map((branch) => [branch.brId, branch.brName])),
            employeeNameById: new Map(employees.map((employee) => [employee.empId, employee.empName])),
            ledgerNameById: new Map(ledgers.map((ledger) => [ledger.ledId, ledger.ledName])),
            userNameById: new Map(users.map((user) => [user.usrId, user.usrDisplayName])),
            actorNameById,
            godownById,
            companyAllowsNegStock: orderCompany?.compNegStkApl ?? null,
            defaultGodownByLine,
        };
    }
    toPayload(record, names = EMPTY_NAME_MAPS) {
        const { soCreatedOn, soModifiedOn, soOrderDatetime, soSyncDate, soOrderSlno, items, charges, tenders, ...rest } = record;
        return {
            ...rest,
            soCreatedOn: soCreatedOn?.toISOString(),
            soModifiedOn: soModifiedOn?.toISOString() ?? null,
            soOrderDatetime: soOrderDatetime?.toISOString(),
            soSyncDate: soSyncDate?.toISOString() ?? null,
            soOrderSlno: soOrderSlno?.toString() ?? null,
            soCompanyName: names.companyNameById.get(rest.soCompanyId) ?? null,
            soBranchName: names.branchNameById.get(rest.soBranchId) ?? null,
            soSalesmanName: Array.isArray(rest.soSalesmanId)
                ? rest.soSalesmanId.map((salesmanId) => names.employeeNameById.get(salesmanId) ?? null)
                : null,
            createdByName: actorLabel(rest.soCreatedBy, names.actorNameById),
            modifiedByName: actorLabel(rest.soModifiedBy, names.actorNameById),
            items: items ? items.map((item) => this.toItemPayload(item, names)) : [],
            charges: (charges ?? []).map((charge) => this.withChargeNames(charge, names)),
            tenders: (tenders ?? []).map((tender) => this.withTenderNames(tender, names)),
        };
    }
    toItemPayload(record, names = EMPTY_NAME_MAPS) {
        const { soiCreatedOn, soiModifiedOn, soiSyncDate, item, itemUnitConversion, ...rest } = record;
        return {
            ...rest,
            soiCreatedOn: soiCreatedOn?.toISOString(),
            soiModifiedOn: soiModifiedOn?.toISOString() ?? null,
            soiSyncDate: soiSyncDate?.toISOString() ?? null,
            soiItemName: item?.itemNameEn ?? null,
            soiUnitName: itemUnitConversion?.unit.unit_name ?? null,
            soiDecimalCount: itemUnitConversion?.unit.unit_decimal_count ?? null,
            soiGroupId: item?.itemGroupId ?? null,
            soiBrandId: item?.itemBrandId ?? null,
            soiSectionId: item?.itemSectionId ?? null,
            soiCategoryId: item?.itemCategoryId ?? null,
            soiGodownName: record.soiGodownId
                ? (names.godownById.get(record.soiGodownId)?.gdlName ?? null)
                : null,
            soiAllowNegativeStock: item
                ? (0, sale_line_godown_utils_1.saleLineAllowsNegativeStock)(item, record.soiGodownId
                    ? names.godownById.get(record.soiGodownId)?.gdlNegativeStock
                    : names.defaultGodownByLine.get((0, sale_line_godown_utils_1.saleGodownKey)({ itemId: record.soiItemId, iucId: record.soiItemUnitId }))?.gdlNegativeStock, names.companyAllowsNegStock)
                : null,
            soiCompanyName: names.companyNameById.get(record.soiCompanyId) ?? null,
            soiBranchName: names.branchNameById.get(record.soiBranchId) ?? null,
            soiSalesmanName: record.soiSalesmanId
                ? (names.employeeNameById.get(record.soiSalesmanId) ?? null)
                : null,
        };
    }
    withChargeNames(payload, names) {
        return {
            ...payload,
            cdCompName: names.companyNameById.get(payload.cdCompId) ?? null,
            cdBranchName: names.branchNameById.get(payload.cdBranchId) ?? null,
        };
    }
    withTenderNames(payload, names) {
        return {
            ...payload,
            tdCompanyName: names.companyNameById.get(payload.tdCompanyId) ?? null,
            tdPartyLedgerName: names.ledgerNameById.get(payload.tdPartyLedgerId) ?? null,
            tdUserName: names.userNameById.get(payload.tdUserId) ?? null,
        };
    }
};
exports.SaleOrderService = SaleOrderService;
exports.SaleOrderService = SaleOrderService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService,
        charge_detail_service_1.ChargeDetailService,
        tender_detail_service_1.TenderDetailService,
        sales_context_service_1.SalesContextService,
        stock_reservation_service_1.StockReservationService])
], SaleOrderService);
//# sourceMappingURL=sale-order.service.js.map