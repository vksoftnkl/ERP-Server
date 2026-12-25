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
var BillLifecycleService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BillLifecycleService = exports.POST_TX_OPTIONS = void 0;
exports.refuseFreeMismatch = refuseFreeMismatch;
exports.orderLineQtys = orderLineQtys;
const bill_delivery_read_1 = require("./bill-delivery-read");
const delivery_constants_1 = require("../delivery/core/delivery.constants");
const bill_delivery_helper_1 = require("./bill-delivery.helper");
const delivery_status_service_1 = require("../delivery/core/delivery-status.service");
const delivery_pending_service_1 = require("../delivery/core/delivery-pending.service");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const purchase_sister_1 = require("../../purchase/sister/purchase-sister");
const offline_site_1 = require("../../../config/offline-site");
const client_1 = require("@prisma/client");
const source_lines_1 = require("../posting/source-lines");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const temp_credit_status_1 = require("../../../common/txn-status-log/temp-credit-status");
const sale_order_service_1 = require("../sale-order/sale-order.service");
const order_line_source_1 = require("../sale-order/order-line-source");
const charge_carry_service_1 = require("../posting/charge-carry.service");
const dc_fulfilment_service_1 = require("../posting/dc-fulfilment.service");
const doc_register_service_1 = require("../../../common/posting/doc-register.service");
const gst_gateway_service_1 = require("../posting/gst-gateway.service");
const loyalty_ledger_service_1 = require("../posting/loyalty-ledger.service");
const promotion_usage_service_1 = require("../posting/promotion-usage.service");
const sales_context_service_1 = require("../posting/sales-context.service");
const sales_doc_blocks_service_1 = require("../posting/sales-doc-blocks.service");
const sales_leg_sources_1 = require("../posting/sales-leg.sources");
const voucher_posting_service_1 = require("../../../common/posting/voucher-posting.service");
const sales_stock_service_1 = require("../posting/sales-stock.service");
const stock_reservation_service_1 = require("../posting/stock-reservation.service");
const statutory_service_1 = require("../../../common/posting/statutory.service");
const transport_band_service_1 = require("../posting/transport-band.service");
const dc_common_1 = require("../delivery-challan/dc-common");
const sales_guards_1 = require("../posting/sales.guards");
const sales_errors_1 = require("../posting/sales.errors");
const bill_carried_rows_1 = require("./bill-carried-rows");
const bill_line_godown_rule_1 = require("./bill-line-godown.rule");
const bill_line_sale_item_rule_1 = require("./bill-line-sale-item.rule");
const posting_types_1 = require("../posting/types/posting.types");
const sales_doc_utils_1 = require("../posting/sales-doc.utils");
const bill_auto_charges_1 = require("./bill-auto-charges");
const bill_auto_charges_reader_1 = require("./bill-auto-charges.reader");
const bill_auto_charges_service_1 = require("./bill-auto-charges.service");
const bill_service_1 = require("./bill.service");
const books_reconcile_guard_1 = require("../../accountsModule/reconcile/books-reconcile.guard");
const bill_cheque_details_1 = require("./bill-cheque-details");
const bill_counter_allocation_helper_1 = require("./bill-counter-allocation.helper");
const bill_pdc_posting_helper_1 = require("./bill-pdc-posting.helper");
const bill_adjustment_helper_1 = require("../../../common/posting/bill-adjustment.helper");
const bill_snapshot_1 = require("./bill-snapshot");
const bill_voucher_type_helper_1 = require("./bill-voucher-type.helper");
const till_session_service_1 = require("../../till/services/till-session.service");
const till_enum_1 = require("../../till/types/till-enum");
const bill_api_types_1 = require("./types/bill-api.types");
exports.POST_TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };
let BillLifecycleService = BillLifecycleService_1 = class BillLifecycleService {
    prisma;
    bills;
    salesContext;
    statutory;
    legs;
    register;
    stock;
    reservations;
    loyalty;
    promo;
    chargeCarry;
    dcFulfilment;
    saleOrders;
    transportBand;
    docBlocks;
    gst;
    audit;
    till;
    config;
    deliveryStatus;
    deliveryPending;
    autoCharges;
    logger = new common_1.Logger(BillLifecycleService_1.name);
    constructor(prisma, bills, salesContext, statutory, legs, register, stock, reservations, loyalty, promo, chargeCarry, dcFulfilment, saleOrders, transportBand, docBlocks, gst, audit, till, config, deliveryStatus, deliveryPending, autoCharges) {
        this.prisma = prisma;
        this.bills = bills;
        this.salesContext = salesContext;
        this.statutory = statutory;
        this.legs = legs;
        this.register = register;
        this.stock = stock;
        this.reservations = reservations;
        this.loyalty = loyalty;
        this.promo = promo;
        this.chargeCarry = chargeCarry;
        this.dcFulfilment = dcFulfilment;
        this.saleOrders = saleOrders;
        this.transportBand = transportBand;
        this.docBlocks = docBlocks;
        this.gst = gst;
        this.audit = audit;
        this.till = till;
        this.config = config;
        this.deliveryStatus = deliveryStatus;
        this.deliveryPending = deliveryPending;
        this.autoCharges = autoCharges;
    }
    async validate(dto) {
        const ctx = await this.salesContext.resolve({ companyId: dto.sbCompanyId, branchId: dto.sbBranchId, deviceId: dto.sbDeviceId }, sales_doc_utils_1.SALES_MENU_ID.SALE_BILL);
        const masters = await this.tenderMasters(this.prisma, (dto.tenders ?? []).map((t) => t.tdTenderId));
        const chargeTypes = await this.bills.chargeTypesOf(this.prisma, dto.charges);
        await (0, source_lines_1.resolveSourceLines)(this.prisma, dto.items, source_lines_1.BILL_SOURCE_KEYS, ['SALES_ORDER', 'DELIVERY_CHALLAN']);
        const snap = (0, bill_snapshot_1.snapshotFromDto)(dto, masters, chargeTypes, ctx.businessToday);
        const guard = (0, posting_types_1.createGuardContext)({
            overrides: dto.overrides ?? [],
            canOverride: ctx.rights.override,
            throwOnRefusal: false,
            dryRun: true,
        });
        const posMode = (0, bill_delivery_helper_1.posDeliveryModeRefusal)(dto.sbBillMode, dto.sbDeliveryMode);
        if (posMode) {
            guard.refusals.push(posMode);
        }
        await this.prisma.$transaction(async (tx) => {
            guard.refusals.push(...(await (0, bill_voucher_type_helper_1.billTypeRefusals)(tx, (companyId, branchId, deviceId, keys) => this.salesContext.values(companyId, branchId, deviceId, keys), dto, { offlineSite: (0, offline_site_1.isOfflineSite)(this.config) })));
            const posted = await this.postedBillOf(tx, dto);
            await this.runGuards(tx, snap, ctx, guard, { adjustments: dto.adjustments, ...posted });
            guard.refusals.push(...(await this.bills.carriedRowsDryRun(tx, dto, chargeTypes, ctx.rights.override
                ? undefined
                : (client, rows, opts) => this.chargeCarry.overCarried(client, rows, opts))));
            guard.refusals.push(...(await this.bills.rateDiscountDryRun(tx, dto, chargeTypes)));
            guard.refusals.push(...(await this.autoCharges.dryRun(tx, dto)));
            await this.oldPendingDeliveryWarning(tx, dto, guard);
        });
        const proposals = await this.proposals(snap, ctx);
        return {
            ok: guard.refusals.length === 0,
            refusals: guard.refusals,
            warnings: guard.warnings,
            rights: ctx.rights,
            proposals,
        };
    }
    async pointsPreview(dto) {
        const ctx = await this.salesContext.resolve({ companyId: dto.sbCompanyId, branchId: dto.sbBranchId, deviceId: dto.sbDeviceId }, sales_doc_utils_1.SALES_MENU_ID.SALE_BILL);
        if (!ctx.rights.view) {
            await (0, sales_guards_1.assertRight)(this.prisma, ctx.userId, sales_doc_utils_1.SALES_MENU_ID.SALE_BILL, 'view');
        }
        if (!ctx.settings.loyaltyEnabled) {
            return { enabled: false, points: 0 };
        }
        const none = { enabled: true, points: 0 };
        const masters = await this.tenderMasters(this.prisma, (dto.tenders ?? []).map((t) => t.tdTenderId));
        const chargeTypes = await this.bills.chargeTypesOf(this.prisma, dto.charges);
        const snap = (0, bill_snapshot_1.snapshotFromDto)(dto, masters, chargeTypes, ctx.businessToday);
        const isWalkIn = snap.custId === ctx.settings.defaultCustomerId;
        if (!snap.custId || snap.items.length === 0 || (isWalkIn && !snap.loyaltyMemberId)) {
            return none;
        }
        return this.prisma.$transaction(async (tx) => {
            const party = await this.loyaltyParty(tx, snap, true);
            if (party.off) {
                return none;
            }
            const source = this.loyaltySource(snap, await this.loyaltyLines(tx, snap), snap.loyaltyMemberId, party.custGroupId);
            const memberId = snap.loyaltyMemberId ??
                (await this.loyalty.resolveMember(tx, source, { autoEnrol: false, isWalkIn })) ??
                (ctx.settings.loyaltyAutoEnrol ? source.custId : null);
            if (!memberId) {
                return none;
            }
            const earn = await this.loyalty.earn(tx, { ...source, memberId }, { memberId, dryRun: true });
            return { enabled: true, points: earn.points };
        });
    }
    async postedBillOf(tx, dto) {
        const bill = dto.sbId
            ? await tx.saleBill.findFirst({
                where: {
                    sbId: dto.sbId,
                    sbCompanyId: dto.sbCompanyId,
                    sbBranchId: dto.sbBranchId,
                    sbStatus: bill_api_types_1.BILL_STATUS_POSTED,
                    sbIsDeleted: false,
                },
            })
            : null;
        if (!bill) {
            return {};
        }
        const priorItems = await tx.saleBillItem.findMany({
            where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
        });
        return { priorItems, priorCustId: bill.sbCustId ?? null, stillPosted: true };
    }
    async post(dto) {
        let posted = null;
        await this.prisma.$transaction(async (tx) => {
            const bill = await this.bills.lockHeader(tx, dto);
            posted = await this.postDraftInTx(tx, bill, dto, new Date());
        }, exports.POST_TX_OPTIONS);
        this.afterPost(posted);
        return this.withGodownSlips(await this.bills.getById(dto.sbId, dto.sbCompanyId, dto.sbBranchId, dto.sbAccYear));
    }
    async withGodownSlips(payload) {
        const godownSlips = payload.sbStatus === bill_api_types_1.BILL_STATUS_POSTED
            ? await (0, bill_delivery_read_1.billGodownSlips)(this.prisma, this.deliveryPending, {
                sbId: payload.sbId,
                sbAccYear: payload.sbAccYear,
                sbDeliveryMode: payload.sbDeliveryMode,
            })
            : [];
        return { ...payload, godownSlips };
    }
    async oldPendingDeliveryWarning(tx, dto, guard) {
        if (!dto.sbCustId || (dto.sbBillMode ?? '').toUpperCase() === 'POS') {
            return;
        }
        const raw = await this.salesContext.setting(dto.sbCompanyId, dto.sbBranchId, delivery_constants_1.DELIVERY_SETTING_KEYS.OLD_DAYS);
        const n = Number(raw);
        const oldDays = Number.isInteger(n) && n > 0 ? n : delivery_constants_1.DEFAULT_OLD_DAYS;
        const [oldest] = await (0, bill_delivery_read_1.oldPendingDeliveries)(tx, {
            companyId: dto.sbCompanyId,
            branchId: dto.sbBranchId,
            custId: dto.sbCustId,
            oldDays,
            limit: 1,
        });
        if (!oldest) {
            return;
        }
        const customer = dto.sbCustName ?? '';
        guard.warnings.push({
            code: delivery_constants_1.DELIVERY_ERROR_CODES.BILL_OLD_PENDING_DELIVERY,
            level: 'WARN',
            message: `${customer || 'This customer'} still has ${oldest.billRefno ?? ''} with ${oldest.leftText} not collected after ${oldest.days} days`,
            field: 'sbCustId',
            overridable: false,
            params: {
                customer,
                bill: oldest.billRefno ?? '',
                qty: oldest.leftText,
                days: oldest.days,
            },
        });
    }
    async saveAndPost(dto) {
        let done = null;
        try {
            await this.prisma.$transaction(async (tx) => {
                done = await this.saveAndPostInTx(tx, dto);
            }, exports.POST_TX_OPTIONS);
        }
        catch (error) {
            await this.bills.throwIfDuplicate(error);
            throw error;
        }
        const result = done;
        this.afterSaveAndPost(result);
        const k = result.keys;
        return this.withGodownSlips(await this.bills.getById(k.sbId, k.sbCompanyId, k.sbBranchId, k.sbAccYear));
    }
    async saveAndPostInTx(tx, dto) {
        const { post: _post, overrides, ...saveDto } = dto;
        void _post;
        this.bills.prepareSave(saveDto);
        const now = new Date();
        const saved = saveDto.sbId
            ? await this.bills.updateBillInTx(tx, saveDto)
            : await this.bills.createBillInTx(tx, saveDto);
        const keys = {
            sbId: saved.sbId,
            sbCompanyId: saved.sbCompanyId,
            sbBranchId: saved.sbBranchId,
            sbAccYear: saved.sbAccYear,
        };
        const bill = await this.bills.lockHeader(tx, keys);
        const posted = await this.postDraftInTx(tx, bill, { overrides, adjustments: saveDto.adjustments, chargesChecked: true }, now);
        return { keys, posted };
    }
    afterSaveAndPost(done) {
        this.afterPost(done.posted);
    }
    async postDraftInTx(tx, bill, opts, now) {
        if (bill.sbStatus === bill_api_types_1.BILL_STATUS_POSTED) {
            return null;
        }
        if (bill.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED) {
            (0, sales_errors_1.throwSalesLocked)('This bill is CANCELLED', posting_types_1.SALES_ERROR_CODES.BILL_CANCELLED, 'sbId');
        }
        const ctx = await this.salesContext.resolve({ companyId: bill.sbCompanyId, branchId: bill.sbBranchId, deviceId: bill.sbDeviceId }, sales_doc_utils_1.SALES_MENU_ID.SALE_BILL, tx);
        if (!ctx.rights.post) {
            (0, sales_errors_1.throwSalesRight)('This user may not post on this menu', posting_types_1.SALES_ERROR_CODES.RIGHT_POST);
        }
        (0, bill_voucher_type_helper_1.assertBillTypeAtSite)(bill, { offlineSite: (0, offline_site_1.isOfflineSite)(this.config) });
        const till = await this.till.resolveForMoney(tx, {
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            sessionId: bill.sbSessionId,
            field: 'sbSessionId',
            cashIn: true,
            docTime: bill.sbBillDatetime ?? null,
            arrivedAt: bill.sbCreatedOn,
            lateArrivalOk: true,
        });
        if (till) {
            await this.stampTillSession(tx, bill, till, ctx.actorName);
        }
        const parts = await this.bills.loadParts(tx, bill);
        const snap = (0, bill_snapshot_1.snapshotFromRows)(bill, parts.items, parts.charges, parts.tenders);
        const guard = (0, posting_types_1.createGuardContext)({
            overrides: opts.overrides ?? [],
            canOverride: ctx.rights.override,
            throwOnRefusal: false,
        });
        await this.runGuards(tx, snap, ctx, guard, { adjustments: opts.adjustments });
        if (bill.sbChargesStamped && !opts.chargesChecked) {
            guard.refusals.push(...(await this.autoCharges.postRefusals(tx, bill)));
        }
        if (guard.refusals.length > 0) {
            (0, sales_errors_1.throwSalesRefusals)('Bill cannot be posted', guard.refusals);
        }
        return this.postCore(tx, bill, parts.items, snap, ctx, {
            adjustments: opts.adjustments,
            now,
            fromStatus: bill_api_types_1.BILL_STATUS_DRAFT,
        });
    }
    afterPost(posted) {
        if (posted) {
            this.gst.enqueueAfterPost({
                gdrId: posted.gdrId,
                einvoice: posted.einvoice,
                ewaybill: posted.ewaybill,
            });
        }
    }
    async cancel(dto) {
        const now = new Date();
        return this.prisma.$transaction(async (tx) => {
            const bill = await this.bills.lockHeader(tx, dto);
            if (bill.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED) {
                return this.cancelResponse(tx, bill, now);
            }
            if (bill.sbStatus !== bill_api_types_1.BILL_STATUS_POSTED) {
                (0, sales_errors_1.throwSalesLocked)('Only a POSTED bill can be cancelled — a DRAFT is deleted', posting_types_1.SALES_ERROR_CODES.DOC_NOT_DRAFT, 'sbId');
            }
            const ctx = await this.salesContext.resolve({ companyId: bill.sbCompanyId, branchId: bill.sbBranchId, deviceId: bill.sbDeviceId }, sales_doc_utils_1.SALES_MENU_ID.SALE_BILL, tx);
            if (!ctx.rights.cancel) {
                (0, sales_errors_1.throwSalesRight)('This user may not cancel on this menu', posting_types_1.SALES_ERROR_CODES.RIGHT_CANCEL);
            }
            const live = await this.liveSessionOf(tx, bill.sbSessionId);
            if (live) {
                (0, sales_errors_1.throwSalesLocked)(`This bill is in the open till session ${live.tssSessionNo}: void it instead (/bills/void)`, posting_types_1.SALES_ERROR_CODES.USE_VOID, 'sbId', { sessionNo: live.tssSessionNo, sessionStatus: live.tssStatus });
            }
            await this.till.assertCancellable(tx, {
                sessionId: bill.sbSessionId,
                srcDocType: 'SALE_BILL',
                srcDocId: bill.sbId,
                accYear: bill.sbAccYear,
                field: 'sbId',
            });
            const reversal = await this.cancelIn(tx, bill, ctx, dto.reason, now);
            return {
                sbId: bill.sbId,
                sbCompanyId: bill.sbCompanyId,
                sbBranchId: bill.sbBranchId,
                sbAccYear: bill.sbAccYear,
                sbStatus: bill_api_types_1.BILL_STATUS_CANCELLED,
                reversalVoucherRefno: reversal.reversalRefno,
                cancelledOn: now.toISOString(),
            };
        }, exports.POST_TX_OPTIONS);
    }
    async liveSessionOf(tx, sessionId) {
        if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
            return null;
        }
        const session = await tx.tillSession.findFirst({
            where: { tssId: sessionId, tssIsDeleted: false },
            select: { tssId: true, tssSessionNo: true, tssStatus: true },
        });
        if (!session ||
            ![till_enum_1.TillSessionStatus.OPEN, till_enum_1.TillSessionStatus.SUSPENDED].includes(session.tssStatus)) {
            return null;
        }
        return session;
    }
    async cancelIn(tx, bill, ctx, reason, now, opts = {}) {
        const action = opts.action ?? 'cancel';
        await this.assertUnwindable(tx, bill, ctx, reason, 'cancel');
        await (0, purchase_sister_1.assertSaleBillNotPulled)(tx, bill.sbId);
        const items = await tx.saleBillItem.findMany({
            where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
        });
        await lockBillOrders(tx, [bill], [items]);
        const reversal = await this.unwind(tx, bill, items, ctx, reason, now);
        const cancelled = await tx.saleBill.update({
            where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
            data: { sbStatus: bill_api_types_1.BILL_STATUS_CANCELLED, sbModifiedOn: now, sbModifiedBy: ctx.actorName },
        });
        await this.afterStatusChange(tx, cancelled, items, ctx.actor, now);
        await this.deliveryStatus.recompute(tx, [{ billId: bill.sbId, billAccYear: bill.sbAccYear }]);
        await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            tenantId: bill.sbTenantId,
            accYear: bill.sbAccYear,
            srcModule: bill_api_types_1.BILL_STATUS_SRC_MODULE,
            srcDocType: bill_api_types_1.BILL_STATUS_SRC_DOC_TYPE,
            srcDocId: bill.sbId,
            srcDocRefno: bill.sbBillRefno,
            event: txn_status_log_helper_1.TxnStatusEvent.CANCELLED,
            fromStatus: bill_api_types_1.BILL_STATUS_POSTED,
            toStatus: bill_api_types_1.BILL_STATUS_CANCELLED,
            changedOn: now,
            changedBy: ctx.actor,
            remarks: reason,
            deviceId: bill.sbDeviceId,
            sessionId: bill.sbSessionId,
        });
        await this.audit.logEntityChange({
            action: 'cancel',
            tableName: 'sale_bill',
            screenName: 'Sale Bill',
            screenType: 'transaction',
            pk: bill.sbId,
            displayName: bill.sbBillRefno || bill.sbId,
            originalRecord: { sbStatus: bill_api_types_1.BILL_STATUS_POSTED },
            modifiedRecord: { sbStatus: bill_api_types_1.BILL_STATUS_CANCELLED },
            userId: ctx.actor,
            notes: action === 'void' ? `Bill voided: ${reason}` : `Bill cancelled: ${reason}`,
        }, tx);
        await (0, books_reconcile_guard_1.assertBooksReconcile)(tx, {
            companyId: bill.sbCompanyId,
            accYear: bill.sbAccYear,
            ledgerIds: [bill.sbCustId],
            vouchers: bill.sbPostedVoucherId
                ? [{ voucherId: bill.sbPostedVoucherId, accYear: bill.sbAccYear }]
                : [],
        });
        return reversal;
    }
    async cancelResponse(tx, bill, now) {
        const [row] = bill.sbPostedVoucherId
            ? await tx.$queryRaw `
          SELECT r.avh_voucher_refno AS refno, o.avh_status_on AS "on"
            FROM accounts.acc_voucher_header o
            LEFT JOIN accounts.acc_voucher_header r
                   ON r.avh_voucher_id = o.avh_reversal_voucher_id AND r.avh_acc_year = o.avh_reversal_acc_year
           WHERE o.avh_voucher_id = ${bill.sbPostedVoucherId}::uuid AND o.avh_acc_year = ${bill.sbAccYear}::char(9)`
            : [];
        return {
            sbId: bill.sbId,
            sbCompanyId: bill.sbCompanyId,
            sbBranchId: bill.sbBranchId,
            sbAccYear: bill.sbAccYear,
            sbStatus: bill_api_types_1.BILL_STATUS_CANCELLED,
            reversalVoucherRefno: row?.refno ?? null,
            cancelledOn: (row?.on ?? bill.sbModifiedOn ?? now).toISOString(),
        };
    }
    async amend(dto) {
        const now = new Date();
        let posted = null;
        await this.prisma.$transaction(async (tx) => {
            const bill = await this.bills.lockHeader(tx, {
                sbId: dto.sbId,
                sbCompanyId: dto.sbCompanyId,
                sbBranchId: dto.sbBranchId,
                sbAccYear: dto.sbAccYear,
            });
            if (bill.sbStatus !== bill_api_types_1.BILL_STATUS_POSTED) {
                (0, sales_errors_1.throwSalesLocked)(bill.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED
                    ? 'This bill is CANCELLED'
                    : 'This bill is a DRAFT — use /bills/create', bill.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED
                    ? posting_types_1.SALES_ERROR_CODES.BILL_CANCELLED
                    : posting_types_1.SALES_ERROR_CODES.DOC_NOT_DRAFT, 'sbId');
            }
            await (0, purchase_sister_1.assertSaleBillNotPulled)(tx, bill.sbId);
            const ctx = await this.salesContext.resolve({ companyId: bill.sbCompanyId, branchId: bill.sbBranchId, deviceId: bill.sbDeviceId }, sales_doc_utils_1.SALES_MENU_ID.SALE_BILL, tx);
            if (!ctx.rights.amend) {
                (0, sales_errors_1.throwSalesRight)('This user may not amend on this menu', posting_types_1.SALES_ERROR_CODES.RIGHT_AMEND);
            }
            if (!ctx.settings.allowPostedAmend) {
                (0, sales_errors_1.throwSalesLocked)('Amending a posted bill is switched off (sales.allow_posted_amend)', posting_types_1.SALES_ERROR_CODES.AMEND_OFF, 'sbId');
            }
            if (bill.sbRevisionNo !== dto.baseRevision) {
                (0, sales_errors_1.throwSalesLocked)(`This bill has been amended since you opened it (now revision ${bill.sbRevisionNo}, you sent ${dto.baseRevision}). Reload it and make the change again.`, posting_types_1.SALES_ERROR_CODES.REVISION_STALE, 'baseRevision');
            }
            await (0, sales_guards_1.assertAmendable)(tx, bill.sbDocRegisterId);
            await this.assertUnwindable(tx, bill, ctx, dto.editRemark, 'amend', dto);
            const priorItems = await tx.saleBillItem.findMany({
                where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
            });
            const before = await this.bills.getById(bill.sbId, bill.sbCompanyId, bill.sbBranchId, bill.sbAccYear);
            await (0, source_lines_1.resolveSourceLines)(tx, dto.items, source_lines_1.BILL_SOURCE_KEYS, ['SALES_ORDER', 'DELIVERY_CHALLAN']);
            await lockBillOrders(tx, [bill, dto], [priorItems, dto.items ?? priorItems]);
            const heldCarry = (0, bill_carried_rows_1.heldBeforeOf)(await (0, bill_carried_rows_1.readBillCarriedRows)(tx, bill.sbId));
            const { restateVoucherId } = await this.unwind(tx, bill, priorItems, ctx, `Amended: ${dto.editRemark}`, now, 'amend');
            const draft = await tx.saleBill.update({
                where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
                data: {
                    sbStatus: bill_api_types_1.BILL_STATUS_DRAFT,
                    sbPostedVoucherId: null,
                    sbDocRegisterId: null,
                    sbCogsAmt: 0,
                    sbLoyaltyEarned: 0,
                    sbLoyaltyRedeemed: 0,
                    sbLoyaltyEarnPoints: 0,
                    sbLoyaltyRedeemPoints: 0,
                    sbModifiedOn: now,
                    sbModifiedBy: ctx.actorName,
                },
            });
            await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
                companyId: bill.sbCompanyId,
                branchId: bill.sbBranchId,
                tenantId: bill.sbTenantId,
                accYear: bill.sbAccYear,
                srcModule: bill_api_types_1.BILL_STATUS_SRC_MODULE,
                srcDocType: bill_api_types_1.BILL_STATUS_SRC_DOC_TYPE,
                srcDocId: bill.sbId,
                srcDocRefno: bill.sbBillRefno,
                event: txn_status_log_helper_1.TxnStatusEvent.AMENDED,
                fromStatus: bill_api_types_1.BILL_STATUS_POSTED,
                toStatus: bill_api_types_1.BILL_STATUS_DRAFT,
                changedOn: now,
                changedBy: ctx.actor,
                remarks: dto.editRemark,
                deviceId: bill.sbDeviceId,
                sessionId: bill.sbSessionId,
            });
            const { baseRevision: _b, editRemark: _e, overrides: _o, printAfter: _p, ...saveDto } = dto;
            void _b;
            void _e;
            void _o;
            void _p;
            const { updated, items } = await this.bills.applySaveInTx(tx, draft, saveDto, ctx.actor, now, {
                notes: `Bill amended (revision ${bill.sbRevisionNo} → ${bill.sbRevisionNo + 1}): ${dto.editRemark}`,
                amend: true,
            });
            const parts = await this.bills.loadParts(tx, updated);
            const snap = (0, bill_snapshot_1.snapshotFromRows)(updated, items, parts.charges, parts.tenders);
            const guard = (0, posting_types_1.createGuardContext)({
                overrides: dto.overrides ?? [],
                canOverride: ctx.rights.override,
                throwOnRefusal: false,
            });
            await this.runGuards(tx, snap, ctx, guard, {
                adjustments: dto.adjustments,
                priorItems,
                priorCustId: bill.sbCustId ?? null,
            });
            if (guard.refusals.length > 0) {
                (0, sales_errors_1.throwSalesRefusals)('Bill cannot be amended', guard.refusals);
            }
            posted = await this.postCore(tx, updated, items, snap, ctx, {
                adjustments: dto.adjustments,
                now,
                fromStatus: bill_api_types_1.BILL_STATUS_DRAFT,
                revisionNo: bill.sbRevisionNo + 1,
                restateVoucherId,
                priorItems,
                heldCarry,
            });
            await this.audit.logEntityChange({
                action: 'update',
                tableName: 'sale_bill',
                screenName: 'Sale Bill',
                screenType: 'transaction',
                pk: bill.sbId,
                displayName: bill.sbBillRefno || bill.sbId,
                originalRecord: before,
                modifiedRecord: {
                    ...saveDto,
                    sbRevisionNo: bill.sbRevisionNo + 1,
                },
                userId: ctx.actor,
                notes: `Bill amended to revision ${bill.sbRevisionNo + 1}: ${dto.editRemark}`,
            }, tx);
        }, exports.POST_TX_OPTIONS);
        if (posted) {
            const p = posted;
            this.gst.enqueueAfterPost({ gdrId: p.gdrId, einvoice: p.einvoice, ewaybill: p.ewaybill });
        }
        return this.bills.getById(dto.sbId, dto.sbCompanyId, dto.sbBranchId, dto.sbAccYear);
    }
    async runGuards(tx, snap, ctx, g, opts) {
        const s = ctx.settings;
        const today = ctx.businessToday;
        await (0, sales_guards_1.assertAccYearWritable)(tx, snap.companyId, snap.accYear, 'sbAccYear');
        await (0, sales_guards_1.assertVoucherPartitionExists)(tx, snap.accYear, 'sbAccYear');
        if (snap.billDate > today) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BACKDATE, `A bill cannot be dated ${snap.billDate}, which is in the future`, { field: 'sbBillDate' });
        }
        else if (snap.billDate !== today && s.backdateMode !== 'ALLOW') {
            const msg = `This bill is dated ${snap.billDate}, before today (${today})`;
            if (s.backdateMode === 'REFUSE') {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BACKDATE, msg, { field: 'sbBillDate' });
            }
            else {
            }
        }
        if (await (0, sales_guards_1.loadDayClosed)(tx, snap.companyId, snap.branchId, snap.billDate)) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.DAY_CLOSED, `The books for ${snap.billDate} are closed at this branch`, { field: 'sbBillDate' });
        }
        if (!snap.custId) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.CUSTOMER_REQUIRED, 'A bill must name a customer to post: its voucher and receivable are raised against the customer ledger (the walk-in customer has one too)', { field: 'sbCustId' });
        }
        if (snap.items.length === 0) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.STOCK_QTY_MISMATCH, 'A bill with no lines cannot be posted', {
                field: 'items',
            });
        }
        for (const r of await (0, bill_line_godown_rule_1.billLineGodownRefusals)(tx, snap.branchId, snap.items)) {
            (0, sales_guards_1.refuse)(g, r.code, r.message, { field: r.field, line: r.line, params: r.params });
        }
        const priorLines = opts.priorItems
            ? (0, bill_line_sale_item_rule_1.priorLinesOf)(opts.priorItems)
            : await (0, bill_line_sale_item_rule_1.storedBillLines)(tx, snap.sbId, snap.accYear);
        for (const r of await (0, bill_line_sale_item_rule_1.billLineNotForSaleRefusals)(tx, snap.items, priorLines)) {
            (0, sales_guards_1.refuse)(g, r.code, r.message, { field: r.field, line: r.line, params: r.params });
        }
        await (0, sales_guards_1.assertSalesmen)(tx, snap.companyId, snap.salesmanId.length ? snap.salesmanId : null, {
            field: 'sbSalesmanId',
        });
        if (s.salesmanMandatory && snap.salesmanId.length === 0) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.SALESMAN_INVALID, 'A salesman is mandatory on every bill (sales.salesman_mandatory)', { field: 'sbSalesmanId' });
        }
        const cash = (0, bill_snapshot_1.cashTendered)(snap);
        if (cash > 0 && snap.custId) {
            const [row] = await tx.$queryRaw `
        SELECT SUM(t.td_amount) AS cash
          FROM accounts.acc_tender_detail t
          JOIN sales.sale_bill b ON b.sb_id = t.td_src_doc_id AND b.sb_acc_year = t.td_acc_year
         WHERE t.td_party_ledger_id = ${snap.custId}::uuid AND t.td_tender_type_id = ${sales_doc_utils_1.TENDER_TYPE.CASH}
           AND t.td_doc_date = ${snap.billDate}::date AND t.td_is_deleted = false AND t.td_is_voided = false
           AND t.td_src_module = 'SALES' AND t.td_src_doc_type = 'SALE_BILL'
           AND b.sb_status = 'POSTED' AND b.sb_id <> ${snap.sbId ?? '00000000-0000-0000-0000-000000000000'}::uuid`;
        }
        const separately = s.postSchemeDiscSeparately;
        const debit = (0, bill_snapshot_1.partyDebitOf)(snap, separately);
        if (Math.abs(debit - snap.billAmt) > 0.01) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.AMOUNT_MISMATCH, `The bill does not add up: taxable + tax + charges + round-off + TCS − discounts make ${debit.toFixed(2)}, the bill says ${snap.billAmt.toFixed(2)}`, { field: 'sbBillAmt' });
        }
        const docTax = (0, bill_snapshot_1.docTaxOf)(snap);
        if (Math.abs(docTax - snap.taxAmt) > 0.01) {
            (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.AMOUNT_MISMATCH, `Line and charge taxes total ${docTax.toFixed(2)} but sbTaxAmt says ${snap.taxAmt.toFixed(2)}`, { field: 'sbTaxAmt' });
        }
        const tendered = (0, sales_doc_utils_1.round2)(snap.tenders.reduce((t, x) => t + x.amount, 0));
        (0, sales_guards_1.assertTenderTotal)(g, tendered + (0, bill_snapshot_1.setOffAmtOf)(snap), snap.billAmt, s);
        const settled = (0, bill_snapshot_1.settledByTenders)(snap) + (0, bill_snapshot_1.setOffAmtOf)(snap);
        const outstanding = (0, sales_doc_utils_1.round2)(snap.billAmt - settled);
        if (outstanding > 0.01 && snap.custId) {
            if (snap.custId === s.defaultCustomerId &&
                !snap.tenders.some((t) => t.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.TEMP_CREDIT)) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.TEMP_CREDIT_DETAILS_MISSING, `The walk-in customer cannot owe ${outstanding.toFixed(2)} — add a TEMP_CR tender with the person's name and mobile, or collect it`, { field: 'tenders' });
            }
            await (0, sales_guards_1.assertCreditLimit)(tx, g, { custId: snap.custId, partyLedgerId: snap.custId }, snap.companyId, outstanding, s, snap.billDate);
        }
        const lotPriced = s.rateBelowMinMode === 'REFUSE'
            ? await (0, bill_line_sale_item_rule_1.lotPricedLines)(tx, {
                companyId: snap.companyId,
                branchId: snap.branchId,
                custId: snap.custId,
                billDate: snap.billDate,
            }, snap.items.filter((i) => !!i.lotId &&
                !i.isFree &&
                i.minPrice !== null &&
                i.minPrice > 0 &&
                i.rate < i.minPrice - 0.001))
            : new Set();
        for (const i of snap.items) {
            if (s.rateBelowMinMode !== 'ALLOW' &&
                i.minPrice !== null &&
                i.minPrice > 0 &&
                !i.isFree &&
                i.rate < i.minPrice - 0.001 &&
                !lotPriced.has(i)) {
                const msg = `Line ${i.lineNo}: rate ${i.rate} is below the minimum ${i.minPrice}`;
                if (s.rateBelowMinMode === 'REFUSE') {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.RATE_BELOW_MIN, msg, { field: 'items', line: i.lineNo });
                }
                else {
                }
            }
        }
        await this.guardSources(tx, snap, g, s.allowBillOverOrderQty, opts.priorItems, {
            allowChange: s.allowCustomerChangeOnImport,
            priorCustId: opts.priorCustId,
            stillPosted: opts.stillPosted,
        });
        const offers = this.promoApplied(snap);
        if (offers.length > 0) {
            const issues = await this.promo.check(tx, this.promoDoc(snap), offers, {
                lock: !g.dryRun,
                isWalkIn: snap.custId !== null && snap.custId === s.defaultCustomerId,
                prior: opts.priorItems
                    ? { applied: this.priorOffers(opts.priorItems), custId: opts.priorCustId ?? null }
                    : undefined,
            });
            for (const issue of issues) {
                const line = snap.items.find((i) => i.schemeId === issue.schemeId)?.lineNo;
                const msg = `Offer ${issue.name} ${issue.reason}`;
                const note = { field: 'sbiSchemeId', line, params: { offer: issue.name, reason: issue.reason } };
                if ((0, offline_site_1.isOfflineSite)(this.config)) {
                    (0, sales_guards_1.info)(g, issue.code, msg, note);
                }
                else {
                    (0, sales_guards_1.refuse)(g, issue.code, msg, note);
                }
            }
        }
        const loyaltyTenders = snap.tenders.filter((t) => t.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.LOYALTY);
        if (loyaltyTenders.length > 0) {
            const memberId = snap.loyaltyMemberId;
            const party = await this.loyaltyParty(tx, snap, s.loyaltyEnabled);
            if (party.off) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, party.off, { field: 'tenders' });
            }
            else if (!memberId) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, 'This bill redeems points but names no loyalty member', { field: 'sbLoyaltyMemberId' });
            }
            else {
                const lines = await this.loyaltyLines(tx, snap);
                const preview = await this.loyalty.preview(this.loyaltySource(snap, lines, memberId, party.custGroupId), tx);
                const redeemable = preview.redeemable + (opts.stillPosted ? await this.ownRedeemed(tx, snap) : 0);
                const points = loyaltyTenders.reduce((t, x) => t + x.unitsUsed, 0);
                const amount = loyaltyTenders.reduce((t, x) => t + x.amount, 0);
                if (!preview.allowPointRedeem) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, 'The scheme does not allow point redemption', {
                        field: 'tenders',
                    });
                }
                if (points > redeemable + 0.0001) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, `Redeeming ${points} points but only ${redeemable} are redeemable today`, { field: 'tenders' });
                }
                if (preview.minPoints > 0 && points < preview.minPoints) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, `At least ${preview.minPoints} points must be redeemed at a time`, { field: 'tenders' });
                }
                if (preview.maxPoints !== null && points > preview.maxPoints) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, `At most ${preview.maxPoints} points may be redeemed on one bill`, { field: 'tenders' });
                }
                if (preview.maxRedeemAmount !== null && amount > preview.maxRedeemAmount + 0.01) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, `Redemption ${amount} exceeds the scheme's cap of ${preview.maxRedeemAmount} on this bill`, { field: 'tenders' });
                }
                if (preview.rate > 0 && Math.abs(points * preview.rate - amount) > 0.01) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.LOYALTY_CAP, `${points} points at ${preview.rate} per point is ${(0, sales_doc_utils_1.round2)(points * preview.rate)}, not ${amount}`, { field: 'tenders' });
                }
            }
        }
        for (const t of snap.tenders.filter((x) => x.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.TEMP_CREDIT)) {
            if (!t.tempCredit?.name || !t.tempCredit.mobile) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.TEMP_CREDIT_DETAILS_MISSING, 'A temporary credit needs the name and mobile of the person who owes it', { field: 'tenders' });
                continue;
            }
            if (s.tempCreditMaxDays > 0 && t.tempCredit.days > s.tempCreditMaxDays) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.TEMP_CREDIT_DAYS, `A temporary credit may run at most ${s.tempCreditMaxDays} days`, { field: 'tenders' });
            }
            if (s.tempCreditMaxAmount > 0 && t.amount > s.tempCreditMaxAmount) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.TEMP_CREDIT_AMOUNT, `A temporary credit may be at most ${s.tempCreditMaxAmount}`, { field: 'tenders' });
            }
            if (s.tempCreditBlockOpen !== 'OFF') {
                const [open] = await tx.$queryRaw `
          SELECT COUNT(*) AS n, SUM(atc_balance_amount) AS bal FROM accounts.acc_temp_credit
           WHERE atc_company_id = ${snap.companyId}::uuid AND atc_mobile = ${t.tempCredit.mobile}
             AND atc_status IN ('OPEN', 'PARTIAL') AND atc_is_deleted = false
             AND atc_src_doc_id <> ${snap.sbId ?? '00000000-0000-0000-0000-000000000000'}::uuid`;
                if (Number(open?.n ?? 0) > 0) {
                    const msg = `${t.tempCredit.mobile} already has ${Number(open?.n)} open temporary credit(s) totalling ${(0, sales_doc_utils_1.num)(open?.bal)}`;
                    if (s.tempCreditBlockOpen === 'REFUSE') {
                        (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.TEMP_CREDIT_OPEN, msg, { field: 'tenders' });
                    }
                    else {
                    }
                }
            }
        }
        if (opts.adjustments && opts.adjustments.length > 0 && snap.custId) {
            const split = (0, bill_adjustment_helper_1.splitSetOffs)(opts.adjustments, await (0, bill_adjustment_helper_1.loadSetOffCredits)(tx, opts.adjustments));
            for (const [field, total, declared, kind] of [
                ['sbAdvanceAmt', (0, sales_doc_utils_1.round2)(split.advance), snap.advanceAmt, 'advance'],
                ['sbNoteAdjAmt', (0, sales_doc_utils_1.round2)(split.note), snap.noteAdjAmt, 'credit-note'],
            ]) {
                if (Math.abs(total - declared) > 0.01) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.AMOUNT_MISMATCH, `${kind} adjustments total ${total} but ${field} says ${declared}`, { field });
                }
            }
        }
    }
    async guardSources(tx, snap, g, allowOverOrder, priorItems, party = {
        allowChange: false,
    }) {
        const orderLines = snap.items.filter((i) => i.srcDocType === 'SALES_ORDER' && i.srcItemId);
        const dcLines = snap.items.filter((i) => i.srcDocType === 'DELIVERY_CHALLAN' && i.srcItemId);
        const orderIds = [
            ...new Set([
                snap.srcDocType === 'SALES_ORDER' ? snap.srcDocId : null,
                ...snap.items.map((i) => (i.srcDocType === 'SALES_ORDER' ? i.srcDocId : null)),
            ].filter((id) => !!id)),
        ];
        const viaChallans = await (0, dc_common_1.dcSourceOrdersOfLines)(tx, await (0, bill_auto_charges_reader_1.readChallanLineIds)(tx, snap.srcDocType, snap.srcDocId, snap.items));
        if (viaChallans.orderIds.length > 0 || viaChallans.orderLineIds.length > 0) {
            await (0, sales_guards_1.lockSourceOrders)(tx, [...orderIds, ...viaChallans.orderIds], [...orderLines.map((l) => l.srcItemId), ...viaChallans.orderLineIds]);
        }
        const sources = await (0, sales_guards_1.lockSourceOrders)(tx, orderIds, orderLines.map((l) => l.srcItemId));
        const was = priorItems ? await ordersOfBillItems(tx, priorItems) : new Set();
        const stands = await (0, order_line_source_1.orderLineStandings)(tx, (priorItems ?? [])
            .filter((i) => i.sbiSrcDocType === 'SALES_ORDER')
            .map((i) => i.sbiSrcItemId));
        const nowId = (soiId) => (soiId ? (stands.get(soiId)?.soiId ?? soiId) : null);
        const priorDraws = billItemDraws(priorItems ?? []).map((d) => ({
            ...d,
            soiId: nowId(d.soiId),
        }));
        if (orderIds.length > 0) {
            const byId = new Map(sources.map((o) => [o.soId, o]));
            const closed = sources.filter((o) => was.has(o.soId) && !['CONFIRMED', 'PARTIAL'].includes(o.status));
            const closedMore = new Set((await (0, sales_guards_1.heldOrdersDrawnMore)(tx, closed.map((o) => ({ soId: o.soId, refno: o.refno, reason: null })), snapshotDraws(snap), priorDraws)).map((o) => o.soId));
            for (const id of orderIds) {
                const o = byId.get(id);
                if (o &&
                    was.has(id) &&
                    (!closedMore.has(id) || (party.stillPosted && o.status === 'COMPLETED'))) {
                    continue;
                }
                if (!o || !['CONFIRMED', 'PARTIAL'].includes(o.status)) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.ORDER_NOT_OPEN, o
                        ? `Order ${o.refno} is ${o.status} — only a CONFIRMED or PARTIAL order can be billed`
                        : `Order ${id} does not exist`, { field: 'items' });
                }
            }
        }
        const foreign = sources.filter((o) => o.companyId && o.companyId !== snap.companyId);
        const otherParty = party.allowChange
            ? []
            : sources.filter((o) => o.custId !== undefined && (o.custId ?? null) !== (snap.custId ?? null));
        if (foreign.length > 0 || otherParty.length > 0) {
            for (const o of foreign.filter((x) => !was.has(x.soId))) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.ORDER_NOT_OPEN, `Order ${o.refno} belongs to another company`, {
                    field: 'items',
                });
            }
            const customerKept = party.priorCustId !== undefined && (party.priorCustId ?? null) === (snap.custId ?? null);
            for (const o of otherParty) {
                const posted = was.has(o.soId);
                if (posted && customerKept) {
                    continue;
                }
                const who = o.custName?.trim() || 'another customer';
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BILL_ORDER_OTHER_CUSTOMER, `Order ${o.refno} is for ${who}, not this bill's customer`, {
                    field: posted ? 'sbCustId' : 'items',
                    params: { order: o.refno, party: who },
                });
            }
        }
        const held = (0, sales_guards_1.heldAmong)(sources);
        (0, sales_guards_1.refuseHeldOrders)(g, priorItems ? await (0, sales_guards_1.heldOrdersDrawnMore)(tx, held, snapshotDraws(snap), priorDraws) : held);
        if (orderLines.length > 0) {
            const rows = await tx.$queryRaw `
        SELECT d.soi_id, d.soi_pending_qty, h.so_status, d.soi_is_free,
               d.soi_is_deleted, d.soi_line_no, h.so_order_refno
          FROM sales.sale_order_item d JOIN sales.sale_order h ON h.so_id = d.soi_order_id AND h.so_acc_year = d.soi_acc_year
         WHERE d.soi_id = ANY(${orderLines.map((l) => l.srcItemId)}::uuid[])`;
            const by = new Map(rows.map((r) => [r.soi_id, r]));
            refuseFreeMismatch(g, orderLines, new Map(rows.map((r) => [r.soi_id, r.soi_is_free === true])), 'order');
            const taken = new Map();
            for (const l of orderLines) {
                taken.set(l.srcItemId, (taken.get(l.srcItemId) ?? 0) + l.qty);
            }
            const own = new Map();
            for (const i of priorItems ?? []) {
                const id = i.sbiSrcDocType === 'SALES_ORDER' ? nowId(i.sbiSrcItemId) : null;
                if (id) {
                    const o = own.get(id) ?? { qty: 0, net: 0 };
                    own.set(id, { qty: o.qty + (0, sales_doc_utils_1.num)(i.sbiBillQty), net: o.net + (0, sales_doc_utils_1.num)(i.sbiNetQty) });
                }
            }
            for (const [soiId, qty] of taken) {
                const r = by.get(soiId);
                const mine = own.get(soiId);
                if (r && mine && qty <= mine.qty + 0.0005) {
                    continue;
                }
                if (!r || r.soi_is_deleted === true) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.ORDER_LINE_OVER, r
                        ? `Order ${r.so_order_refno ?? ''} no longer has line ${r.soi_line_no}: take the line off the bill`
                        : `Order line ${soiId} does not exist`, { field: 'items' });
                    continue;
                }
                const pending = (0, sales_doc_utils_1.num)(r.soi_pending_qty) + (party.stillPosted ? (mine?.net ?? 0) : 0);
                if (qty > pending + 0.0005) {
                    const msg = `Order line has ${pending} pending; this bill takes ${qty}`;
                    if (allowOverOrder) {
                    }
                    else {
                        (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.ORDER_LINE_OVER, msg, { field: 'items' });
                    }
                }
            }
        }
        if (dcLines.length > 0) {
            await this.guardChallanSources(tx, snap, g, dcLines);
        }
    }
    async guardChallanSources(tx, snap, g, dcLines) {
        const sdiIds = [...new Set(dcLines.map((l) => l.srcItemId))];
        await lockChallanLines(tx, sdiIds);
        const rows = await tx.$queryRaw `
      SELECT d.sdi_id, d.sdi_line_no, d.sdi_dc_qty, d.sdi_to_base_factor, d.sdi_is_free,
             COALESCE((
               SELECT SUM(b.sbi_bill_qty * COALESCE(NULLIF(b.sbi_to_base_factor, 0), 1))
                 FROM sales.sale_bill_item b
                 JOIN sales.sale_bill bh ON bh.sb_id = b.sbi_bill_id AND bh.sb_acc_year = b.sbi_acc_year
                WHERE b.sbi_src_item_id = d.sdi_id AND b.sbi_src_doc_type = 'DELIVERY_CHALLAN'
                  AND b.sbi_is_deleted = false AND bh.sb_is_deleted = false AND bh.sb_status = 'POSTED'
                  AND bh.sb_id <> ${snap.sbId ?? NIL_UUID}::uuid), 0) AS billed_base,
             COALESCE((
               SELECT SUM(r.sdri_return_qty * COALESCE(NULLIF(r.sdri_to_base_factor, 0), 1))
                 FROM sales.sale_dc_return_item r
                 JOIN sales.sale_dc_return rh ON rh.sdr_id = r.sdri_return_id AND rh.sdr_acc_year = r.sdri_acc_year
                WHERE r.sdri_dc_item_id = d.sdi_id
                  AND r.sdri_is_deleted = false AND rh.sdr_is_deleted = false AND rh.sdr_status = 'POSTED'), 0) AS returned_base,
             h.sdc_id, h.sdc_dc_refno, h.sdc_purpose, h.sdc_status, h.sdc_company_id, h.sdc_branch_id,
             h.sdc_cust_id, h.sdc_cust_name, h.sdc_cust_gstin, h.sdc_pos_stcd
        FROM sales.sale_dc_item d
        JOIN sales.sale_dc h ON h.sdc_id = d.sdi_dc_id AND h.sdc_acc_year = d.sdi_acc_year
       WHERE d.sdi_id = ANY(${sdiIds}::uuid[]) AND d.sdi_is_deleted = false AND h.sdc_is_deleted = false`;
        const by = new Map(rows.map((r) => [r.sdi_id, r]));
        refuseFreeMismatch(g, dcLines, new Map(rows.map((r) => [r.sdi_id, r.sdi_is_free === true])), 'challan');
        const factor = (v) => {
            const f = new client_1.Prisma.Decimal(v ?? 0);
            return f.isZero() ? new client_1.Prisma.Decimal(1) : f;
        };
        const takenBase = new Map();
        const firstLine = new Map();
        for (const l of dcLines) {
            const k = l.srcItemId;
            const base = new client_1.Prisma.Decimal(l.qty).times(factor(l.toBaseFactor));
            takenBase.set(k, (takenBase.get(k) ?? new client_1.Prisma.Decimal(0)).plus(base));
            if (!firstLine.has(k)) {
                firstLine.set(k, l.lineNo);
            }
        }
        const blank = (v) => (v ?? '').trim();
        const billGstin = blank(snap.custGstin).toUpperCase();
        const billPos = blank(snap.posStcd);
        let refPos = billPos;
        if (refPos === '') {
            for (const sdiId of takenBase.keys()) {
                const r = by.get(sdiId);
                const p = r && r.sdc_status === 'POSTED' ? blank(r.sdc_pos_stcd) : '';
                if (p !== '') {
                    refPos = p;
                    break;
                }
            }
        }
        const judged = new Set();
        for (const [sdiId, base] of takenBase) {
            const r = by.get(sdiId);
            const line = firstLine.get(sdiId);
            if (!r || r.sdc_status !== 'POSTED') {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.DC_LINE_OVER, r
                    ? `Challan ${r.sdc_dc_refno ?? r.sdc_id} is ${r.sdc_status}: only a POSTED challan is billed`
                    : `Challan line ${sdiId} is not on a POSTED challan`, { field: 'items', line });
                continue;
            }
            const dc = r.sdc_dc_refno ?? r.sdc_id;
            if (!judged.has(r.sdc_id)) {
                judged.add(r.sdc_id);
                if (r.sdc_company_id !== snap.companyId || r.sdc_branch_id !== snap.branchId) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BILL_DC_MISMATCH, `Challan ${dc} belongs to another branch`, {
                        field: 'items',
                        line,
                        rule: 'BRANCH',
                        params: { dc },
                    });
                }
                if ((r.sdc_cust_id ?? null) !== (snap.custId ?? null)) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BILL_DC_MISMATCH, `Challan ${dc} is for ${r.sdc_cust_name ?? r.sdc_cust_id ?? '—'}, not this bill's customer`, {
                        field: 'items',
                        line,
                        rule: 'PARTY',
                        params: { dc, party: r.sdc_cust_name ?? r.sdc_cust_id ?? '' },
                    });
                }
                const dcGstin = blank(r.sdc_cust_gstin).toUpperCase();
                if (dcGstin !== '' && billGstin !== '' && dcGstin !== billGstin) {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BILL_DC_MISMATCH, `Challan ${dc} carries GST No ${dcGstin}; this bill has ${billGstin}`, {
                        field: 'sbCustGstin',
                        line,
                        rule: 'GSTIN',
                        params: { dc, gstin: dcGstin, billGstin },
                    });
                }
                const dcPos = blank(r.sdc_pos_stcd);
                if (dcPos !== '' && refPos !== '' && dcPos !== refPos) {
                    if (billPos !== '') {
                        (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BILL_DC_MISMATCH, `Challan ${dc} was sent to state ${dcPos}; this bill is for ${billPos}`, { field: 'sbPosStcd', line, rule: 'POS', params: { dc, pos: dcPos, billPos } });
                    }
                    else {
                        (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.BILL_DC_MISMATCH, `Challan ${dc} was sent to state ${dcPos}; the bill's other challans to ${refPos}`, {
                            field: 'items',
                            line,
                            rule: 'POS_CHALLANS',
                            params: { dc, pos: dcPos, otherPos: refPos },
                        });
                    }
                }
                if ((r.sdc_purpose ?? 'SUPPLY') !== 'SUPPLY') {
                    (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.DC_PURPOSE_NOT_ALLOWED, `Challan ${dc} was sent for ${r.sdc_purpose}: convert it to SUPPLY before billing against it`, { field: 'items', line, rule: 'CONVERT', params: { dc, purpose: r.sdc_purpose ?? '' } });
                }
            }
            const dcFactor = factor(r.sdi_to_base_factor);
            const openBase = new client_1.Prisma.Decimal(r.sdi_dc_qty ?? 0)
                .times(dcFactor)
                .minus(new client_1.Prisma.Decimal(r.billed_base ?? 0))
                .minus(new client_1.Prisma.Decimal(r.returned_base ?? 0));
            if (base.greaterThan(openBase)) {
                (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.DC_LINE_OVER, `Challan ${dc} line ${r.sdi_line_no} has ${openBase.dividedBy(dcFactor).toString()} open; this bill takes ${base.dividedBy(dcFactor).toString()}`, { field: 'items', line });
            }
        }
    }
    async stampTillSession(tx, bill, till, actorName) {
        if (bill.sbSessionId !== till.tssId || bill.sbCounterId !== till.tssCounterId) {
            await tx.$executeRaw `
        UPDATE sales.sale_bill
           SET sb_session_id  = ${till.tssId}::uuid,
               sb_counter_id  = ${till.tssCounterId}::uuid,
               sb_modified_on = now(),
               sb_modified_by = ${actorName}
         WHERE sb_id = ${bill.sbId}::uuid
           AND sb_acc_year = ${bill.sbAccYear}::char(9)`;
            bill.sbSessionId = till.tssId;
            bill.sbCounterId = till.tssCounterId;
        }
        await this.till.stampTenderRows(tx, till, { srcDocType: 'SALE_BILL', srcDocId: bill.sbId, accYear: bill.sbAccYear }, actorName);
    }
    async postCore(tx, bill, items, snap, ctx, opts) {
        const { now } = opts;
        const actor = ctx.actor;
        const partyId = snap.custId;
        const company = await this.company(tx, snap.companyId);
        const supplyNature = (0, sales_doc_utils_1.supplyNatureOf)(company?.comp_state_code, snap.posStcd);
        const refno = snap.refno ?? bill.sbBillRefno ?? bill.sbId;
        const moving = snap.items.filter((i) => !i.isService && i.srcDocType !== 'DELIVERY_CHALLAN' && i.qty > 0);
        const stock = await this.stock.post(tx, {
            docType: 'SALE_BILL',
            docId: bill.sbId,
            accYear: bill.sbAccYear,
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            tenantId: bill.sbTenantId,
            deviceId: bill.sbDeviceId,
            sessionId: bill.sbSessionId,
            docDate: snap.billDate,
            docDatetime: bill.sbBillDatetime ?? now,
            refno,
            revision: opts.revisionNo ?? bill.sbRevisionNo,
            partyId,
            direction: 'OUT',
            txnType: 'SALE',
            lines: moving.map((i) => ({
                lineId: i.sbiId,
                lineNo: i.lineNo,
                itemId: i.itemId,
                itemUnitId: i.itemUnitId,
                godownId: i.godownId,
                lotId: i.lotId,
                bucket: i.bucket,
                qty: i.isFree ? 0 : i.qty,
                freeQty: i.isFree ? i.qty : 0,
                weightQty: i.weightQty,
                toBaseFactor: i.toBaseFactor,
                batchNo: i.batchNo,
                batchDate: i.batchDate,
                expiryDate: i.expiryDate,
                serialNo: i.serialNo,
                mrp: i.maxPrice,
                rate: i.rate,
                taxPerc: i.taxPerc,
            })),
        }, actor, now);
        for (const i of moving) {
            const cost = stock.costByLine.get(i.sbiId) ?? 0;
            const lot = stock.lotByLine.get(i.sbiId) ?? i.lotId ?? null;
            await tx.saleBillItem.update({
                where: { sbiId_sbiAccYear: { sbiId: i.sbiId, sbiAccYear: bill.sbAccYear } },
                data: { sbiCogsAmt: (0, bill_snapshot_1.decimal)(cost), sbiLotId: lot },
            });
        }
        const cogsAmt = ctx.cogsMode === 'PERPETUAL' ? stock.cogsTotal : 0;
        const adjustments = await this.resolveAdjustments(tx, snap, partyId, opts.adjustments);
        const credits = await (0, bill_adjustment_helper_1.loadSetOffCredits)(tx, adjustments);
        const split = (0, bill_adjustment_helper_1.splitSetOffs)(adjustments, credits);
        const advanceAdjusted = (0, sales_doc_utils_1.round2)(split.advance);
        const noteAdjusted = (0, sales_doc_utils_1.round2)(split.note);
        const setOffs = new Map();
        for (const a of adjustments) {
            const credit = credits.get((0, bill_adjustment_helper_1.setOffKey)(a.againstBillId, a.againstBillAccYear));
            if (credit && credit.holdingLedgerId !== partyId) {
                setOffs.set(credit.holdingLedgerId, (0, sales_doc_utils_1.round2)((setOffs.get(credit.holdingLedgerId) ?? 0) + (0, sales_doc_utils_1.num)(a.amount)));
            }
        }
        const legs = (0, sales_leg_sources_1.buildBillLegs)({
            partyLedgerId: partyId,
            supplyNature,
            salesAmount: (0, bill_snapshot_1.salesAmountOf)(snap),
            taxes: (0, sales_doc_utils_1.bucketTaxes)(snap.items.map((i) => ({
                taxId: i.taxId,
                cgst: i.cgstAmt,
                sgst: i.sgstAmt,
                igst: i.igstAmt,
                cess: i.cessAmt,
                acess: i.acessAmt,
            }))),
            charges: (0, bill_snapshot_1.chargeLegsOf)(snap),
            cashDiscount: snap.cashDisc,
            schemeDiscount: ctx.settings.postSchemeDiscSeparately ? snap.schDisc + snap.billSchDisc : 0,
            roundOff: snap.roundOff,
            tcsAmount: snap.tcsAmt,
            setOffs: [...setOffs].map(([ledgerId, amount]) => ({ ledgerId, amount })),
            tenders: snap.tenders.map((t) => ({
                tenderTypeId: t.tenderTypeId,
                tenderLedgerId: t.tenderLedgerId,
                amount: t.amount,
                isLoyalty: t.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.LOYALTY,
                isCredit: (0, bill_snapshot_1.isCreditTender)(t),
                name: t.name,
            })),
            cogsAmount: cogsAmt,
        });
        const zeroBill = (0, sales_doc_utils_1.round2)(snap.billAmt) === 0;
        const hasLegs = legs.some((l) => Math.round(Math.abs(l.amount) * 100) !== 0);
        if (!hasLegs && opts.restateVoucherId) {
            await this.legs.dropRetired(tx, opts.restateVoucherId, bill.sbAccYear, actor);
        }
        const voucher = !hasLegs
            ? null
            : await this.legs.postLegs(tx, {
                header: {
                    companyId: bill.sbCompanyId,
                    branchId: bill.sbBranchId,
                    tenantId: bill.sbTenantId,
                    accYear: bill.sbAccYear,
                    voucherTypeId: (0, bill_voucher_type_helper_1.billVoucherTypeOf)(bill),
                    voucherDate: snap.billDate,
                    srcModule: 'SALES',
                    srcDocType: 'SALE_BILL',
                    srcDocId: bill.sbId,
                    docRefno: refno,
                    docDate: snap.billDate,
                    usrRefno: snap.usrRefno,
                    docAmount: snap.billAmt,
                    roundOff: snap.roundOff,
                    partyId,
                    userId: isUuid(snap.userId) ? snap.userId : actor,
                    sessionId: snap.sessionId,
                    deviceType: snap.deviceType,
                    deviceId: isUuid(snap.deviceId) ? snap.deviceId : null,
                    remarks: snap.remarks,
                    deviceCode: snap.billMode === 'POS' ? snap.deviceId : null,
                    createdBy: actor,
                    presetRefno: bill.sbBillRefno,
                    presetNo: bill.sbBillSlno,
                    restateVoucherId: opts.restateVoucherId ?? null,
                },
                legs,
            });
        await (0, bill_pdc_posting_helper_1.syncBillPdcRegister)(tx, bill, voucher ? { voucherId: voucher.voucherId, accYear: bill.sbAccYear } : null, actor, now, { details: (0, bill_cheque_details_1.readDraftCheques)(bill.sbDraftCheques) });
        const reg = zeroBill || !voucher
            ? { gdrId: null, einvoiceApplicable: false, ewaybillApplicable: false }
            : await this.register.write(tx, this.registerDoc(bill, snap, voucher.voucherId, voucher.voucherLastNo, supplyNature, actor), {
                companyEinvoiceFlag: company?.comp_einvoice_applicable ?? false,
                interState: supplyNature === 'INTER',
            });
        const settled = (0, bill_snapshot_1.settledByTenders)(snap);
        const ablId = zeroBill || !voucher
            ? null
            : await this.writeBalanceRow(tx, bill, snap, partyId, voucher.voucherId, voucher.voucherLastNo, settled, actor, now);
        const setOffTotal = adjustments.reduce((t, a) => t + (0, sales_doc_utils_1.num)(a.amount), 0);
        if (ablId && voucher) {
            await (0, bill_counter_allocation_helper_1.syncCounterAllocations)(tx, {
                bill,
                abl: { ablId, ablAccYear: bill.sbAccYear },
                partyId,
                voucherFor: () => ({ voucherId: voucher.voucherId, accYear: bill.sbAccYear }),
                cap: (0, bill_snapshot_1.decimal)(Math.max(0, (0, sales_doc_utils_1.round2)(snap.billAmt - setOffTotal))),
                actor,
                now,
            });
        }
        if (ablId && adjustments.length > 0) {
            await (0, bill_adjustment_helper_1.syncBillAdjustments)(tx, {
                billId: ablId,
                billAccYear: bill.sbAccYear,
                billAmount: (0, bill_snapshot_1.decimal)(snap.billAmt),
                paidAmount: (0, bill_snapshot_1.decimal)(settled),
                companyId: bill.sbCompanyId,
                branchId: bill.sbBranchId,
                tenantId: bill.sbTenantId,
                accYear: bill.sbAccYear,
                partyId,
                adjDate: bill.sbBillDate,
                userId: isUuid(snap.userId) ? snap.userId : actor,
                sessionId: snap.sessionId,
            }, adjustments, actor, now);
        }
        for (const t of snap.tenders.filter((x) => x.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.TEMP_CREDIT && x.tempCredit)) {
            if (!ablId) {
                break;
            }
            const tc = t.tempCredit;
            const dueOn = (0, sales_doc_utils_1.addDays)(snap.billDate, tc.days);
            const credit = await tx.accTempCredit.create({
                data: {
                    atcCompanyId: bill.sbCompanyId,
                    atcBranchId: bill.sbBranchId,
                    atcTenantId: bill.sbTenantId,
                    atcAccYear: bill.sbAccYear,
                    atcPartyId: partyId,
                    atcSrcDocType: 'SALE_BILL',
                    atcSrcDocId: bill.sbId,
                    atcBillRefno: refno,
                    atcBillDate: bill.sbBillDate,
                    atcBillAmount: (0, bill_snapshot_1.decimal)(snap.billAmt),
                    atcAblId: ablId,
                    atcAblAccYear: bill.sbAccYear,
                    atcTenderId: t.tdId,
                    atcTenderAccYear: t.tdId ? bill.sbAccYear : null,
                    atcName: tc.name,
                    atcMobile: tc.mobile,
                    atcPlace: tc.place,
                    atcAddr: tc.addr,
                    atcIdRef: tc.idRef,
                    atcDays: tc.days,
                    atcDueDate: new Date(`${dueOn}T00:00:00Z`),
                    atcCreditAmount: (0, bill_snapshot_1.decimal)(t.amount),
                    atcBalanceAmount: (0, bill_snapshot_1.decimal)(t.amount),
                    atcStatus: 'OPEN',
                    atcRemarks: tc.notes,
                    atcUserId: isUuid(snap.userId) ? snap.userId : null,
                    atcCounterId: bill.sbCounterId,
                    atcSessionId: snap.sessionId,
                    atcCreatedOn: now,
                    atcCreatedBy: actor,
                },
                select: { atcId: true },
            });
            const amount = new client_1.Prisma.Decimal(t.amount).toFixed(2);
            await (0, temp_credit_status_1.appendTempCreditStatus)(tx, {
                credit: {
                    atcId: credit.atcId,
                    accYear: bill.sbAccYear,
                    companyId: bill.sbCompanyId,
                    branchId: bill.sbBranchId,
                    tenantId: bill.sbTenantId,
                    billRefno: refno,
                },
                event: txn_status_log_helper_1.TxnStatusEvent.CREATED,
                fromStatus: null,
                toStatus: 'OPEN',
                changedBy: ctx.actor,
                changedOn: now,
                remarks: `credit ${amount} to ${tc.name} (${tc.mobile}), ${tc.days} days, due ${dueOn}`,
                deviceId: bill.sbDeviceId,
                sessionId: snap.sessionId,
            });
            await this.audit.logEntityChange({
                action: 'insert',
                tableName: 'acc_temp_credit',
                screenName: 'Temporary Credit',
                screenType: 'transaction',
                pk: credit.atcId,
                entityId: credit.atcId,
                displayName: refno,
                modifiedRecord: {
                    atcBillRefno: refno,
                    atcName: tc.name,
                    atcMobile: tc.mobile,
                    atcPlace: tc.place ?? null,
                    atcAddr: tc.addr ?? null,
                    atcIdRef: tc.idRef ?? null,
                    atcDays: tc.days,
                    atcDueDate: dueOn,
                    atcCreditAmount: amount,
                    atcRemarks: tc.notes ?? null,
                },
                userId: ctx.actor,
                branchId: bill.sbBranchId,
                notes: `Temporary credit given with bill ${refno}`,
            }, tx);
        }
        let earned = 0;
        let earnPoints = 0;
        let redeemed = 0;
        let redeemPoints = 0;
        let lscId = null;
        const loyaltyParty = await this.loyaltyParty(tx, snap, ctx.settings.loyaltyEnabled);
        if (!loyaltyParty.off && (partyId !== ctx.settings.defaultCustomerId || snap.loyaltyMemberId)) {
            const lines = await this.loyaltyLines(tx, snap);
            const source = this.loyaltySource(snap, lines, snap.loyaltyMemberId, loyaltyParty.custGroupId);
            const memberId = await this.loyalty.resolveMember(tx, source, {
                autoEnrol: ctx.settings.loyaltyAutoEnrol,
                isWalkIn: partyId === ctx.settings.defaultCustomerId,
                createdBy: actor,
            });
            if (memberId) {
                for (const t of snap.tenders.filter((x) => x.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.LOYALTY && x.tdId)) {
                    const r = await this.loyalty.redeem(tx, { ...source, memberId }, {
                        tenderId: t.tdId,
                        tenderAccYear: bill.sbAccYear,
                        points: t.unitsUsed,
                        amount: t.amount,
                    }, { memberId, createdBy: actor });
                    redeemed += r.amount;
                    redeemPoints += r.points;
                }
                const e = await this.loyalty.earn(tx, { ...source, memberId, redeemedAmount: redeemed }, { memberId, createdBy: actor });
                earnPoints = e.points;
                earned = e.points;
                lscId = e.schemeId;
                for (const l of e.lines) {
                    const item = items.find((x) => x.sbiLineNo === l.lineNo);
                    if (item) {
                        await tx.saleBillItem.update({
                            where: { sbiId_sbiAccYear: { sbiId: item.sbiId, sbiAccYear: bill.sbAccYear } },
                            data: {
                                sbiLoyaltyPoints: new client_1.Prisma.Decimal(l.points),
                                sbiLoyaltyPv: new client_1.Prisma.Decimal(l.pv),
                            },
                        });
                    }
                }
                if (memberId !== snap.loyaltyMemberId) {
                    snap.loyaltyMemberId = memberId;
                }
            }
        }
        const applied = this.promoApplied(snap);
        if (applied.length > 0) {
            await this.promo.record(tx, this.promoDoc(snap, refno), applied);
        }
        await this.assertCarriedSources(tx, bill.sbId, snap, opts.heldCarry);
        await this.takeOrderCharges(tx, snap, ctx.rights.override, opts.heldCarry?.amounts);
        const paid = (0, sales_doc_utils_1.round2)(settled + advanceAdjusted + noteAdjusted);
        const balance = (0, sales_doc_utils_1.round2)(snap.billAmt - paid);
        const revisionNo = opts.revisionNo ?? bill.sbRevisionNo;
        const posted = await tx.saleBill.update({
            where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
            data: {
                sbStatus: bill_api_types_1.BILL_STATUS_POSTED,
                sbPostedVoucherId: voucher?.voucherId ?? null,
                sbDocRegisterId: reg.gdrId,
                sbCogsAmt: (0, bill_snapshot_1.decimal)(cogsAmt),
                sbTotalCost: (0, bill_snapshot_1.decimal)(stock.cogsTotal),
                sbLoyaltyMemberId: snap.loyaltyMemberId,
                sbLoyaltyEarned: (0, bill_snapshot_1.decimal)(earned),
                sbLoyaltyRedeemed: (0, bill_snapshot_1.decimal)(redeemed),
                sbLoyaltyEarnPoints: new client_1.Prisma.Decimal(earnPoints),
                sbLoyaltyRedeemPoints: new client_1.Prisma.Decimal(redeemPoints),
                sbLscId: lscId,
                sbAdvanceAmt: (0, bill_snapshot_1.decimal)(advanceAdjusted),
                sbNoteAdjAmt: (0, bill_snapshot_1.decimal)(noteAdjusted),
                sbPaidAmt: (0, bill_snapshot_1.decimal)(paid),
                sbBalanceAmt: (0, bill_snapshot_1.decimal)(balance),
                sbPayStatus: balance <= 0.005 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
                sbRevisionNo: revisionNo,
                sbDraftCheques: client_1.Prisma.DbNull,
                sbHasDc: snap.items.some((i) => i.srcDocType === 'DELIVERY_CHALLAN'),
                sbModifiedOn: now,
                sbModifiedBy: ctx.actorName,
            },
        });
        await this.afterStatusChange(tx, posted, items, actor, now, opts.priorItems);
        await this.deliveryStatus.recompute(tx, [{ billId: bill.sbId, billAccYear: bill.sbAccYear }]);
        await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            tenantId: bill.sbTenantId,
            accYear: bill.sbAccYear,
            srcModule: bill_api_types_1.BILL_STATUS_SRC_MODULE,
            srcDocType: bill_api_types_1.BILL_STATUS_SRC_DOC_TYPE,
            srcDocId: bill.sbId,
            srcDocRefno: refno,
            event: txn_status_log_helper_1.TxnStatusEvent.POSTED,
            fromStatus: opts.fromStatus,
            toStatus: bill_api_types_1.BILL_STATUS_POSTED,
            changedOn: now,
            changedBy: actor,
            remarks: opts.revisionNo ? `Re-posted as revision ${opts.revisionNo}` : null,
            deviceId: bill.sbDeviceId,
            sessionId: bill.sbSessionId,
        });
        await this.audit.logEntityChange({
            action: 'update',
            tableName: 'sale_bill',
            screenName: 'Sale Bill',
            screenType: 'transaction',
            pk: bill.sbId,
            displayName: refno,
            originalRecord: { sbStatus: opts.fromStatus },
            modifiedRecord: {
                sbStatus: bill_api_types_1.BILL_STATUS_POSTED,
                sbPostedVoucherId: voucher?.voucherId ?? null,
                sbDocRegisterId: reg.gdrId,
                sbCogsAmt: cogsAmt,
            },
            userId: actor,
            notes: voucher
                ? `Bill posted (voucher ${voucher.voucherRefno})`
                : 'Bill posted (0.00: no voucher)',
        }, tx);
        await (0, books_reconcile_guard_1.assertBooksReconcile)(tx, {
            companyId: bill.sbCompanyId,
            accYear: bill.sbAccYear,
            ledgerIds: [partyId],
            vouchers: voucher ? [{ voucherId: voucher.voucherId, accYear: bill.sbAccYear }] : [],
        });
        return {
            bill: posted,
            gdrId: reg.gdrId,
            einvoice: reg.einvoiceApplicable,
            ewaybill: reg.ewaybillApplicable,
        };
    }
    async assertUnwindable(tx, bill, ctx, reason, verb, amend) {
        const docDate = (0, sales_doc_utils_1.isoDate)(bill.sbBillDate) ?? ctx.businessToday;
        await (0, sales_guards_1.assertAccYearWritable)(tx, bill.sbCompanyId, bill.sbAccYear, 'sbAccYear');
        if (await (0, sales_guards_1.loadDayClosed)(tx, bill.sbCompanyId, bill.sbBranchId, docDate)) {
            (0, sales_errors_1.throwSalesLocked)(`The books for ${docDate} are closed at this branch`, posting_types_1.SALES_ERROR_CODES.DAY_CLOSED, 'sbBillDate');
        }
        await (0, sales_guards_1.assertCancellable)(tx, {
            billId: bill.sbId,
            accYear: bill.sbAccYear,
            companyId: bill.sbCompanyId,
        });
        await (0, bill_pdc_posting_helper_1.assertBillPdcHeld)(tx, bill);
        await this.assertDeliveryUnwindable(tx, bill, verb, amend);
        const { irnLive, ewbLive } = await (0, sales_guards_1.loadDeclaredLocks)(tx, bill.sbDocRegisterId);
        if (irnLive || ewbLive) {
            const gst = await this.docBlocks.gstRows(tx, bill.sbDocRegisterId, bill.sbAccYear);
            if (irnLive) {
                const w = gst.irnGeneratedOn
                    ? await this.statutory.withinCancelWindow(bill.sbCompanyId, 'IRN', gst.irnGeneratedOn, docDate, new Date(), tx)
                    : { within: false };
                if (!w.within) {
                    (0, sales_errors_1.throwSalesLocked)(`The IRN's cancellation window has passed — a posted invoice is now corrected by a credit note, not by ${verb === 'cancel' ? 'cancelling it' : 'an amendment'}`, posting_types_1.SALES_ERROR_CODES.IRN_WINDOW_PASSED, 'posting.irn');
                }
                await this.gst.cancelIrn({
                    gdrId: bill.sbDocRegisterId,
                    accYear: bill.sbAccYear,
                    companyId: bill.sbCompanyId,
                    reason,
                });
            }
            if (ewbLive) {
                const w = gst.ewbGeneratedOn
                    ? await this.statutory.withinCancelWindow(bill.sbCompanyId, 'EWAYBILL', gst.ewbGeneratedOn, docDate, new Date(), tx)
                    : { within: false };
                if (!w.within) {
                    (0, sales_errors_1.throwSalesLocked)("The e-way bill's cancellation window has passed — cancel it at the portal or let it expire first", posting_types_1.SALES_ERROR_CODES.EWB_WINDOW_PASSED, 'posting.ewb');
                }
                await this.gst.cancelEwb({
                    gdrId: bill.sbDocRegisterId,
                    accYear: bill.sbAccYear,
                    companyId: bill.sbCompanyId,
                    reason,
                });
            }
        }
        void ctx;
    }
    async assertDeliveryUnwindable(tx, bill, verb, amend) {
        if (verb === 'amend') {
            const requested = amend?.sbDeliveryMode;
            const lines = await this.deliveryPending.linesOfBills(tx, [
                { billId: bill.sbId, billAccYear: bill.sbAccYear },
            ]);
            const evented = lines.filter((l) => !l.settledQty.isZero() || !l.givenQty.isZero());
            const names = await (0, bill_delivery_helper_1.deliveryLineNames)(tx, evented.map((l) => l.billItemId));
            (0, bill_delivery_helper_1.assertAmendKeepsDelivery)({ sbDeliveryMode: bill.sbDeliveryMode, sbBillRefno: bill.sbBillRefno }, requested, evented, (amend?.items ?? []), names);
            return;
        }
        if (bill.sbDeliveryMode === 'INSTANT' && bill.sbDeliveryStatus === 'NA') {
            const [any] = await tx.$queryRaw `
        SELECT count(*)::int AS n FROM sales.sale_delivery_event
         WHERE sde_bill_id = ${bill.sbId}::uuid AND sde_bill_acc_year = ${bill.sbAccYear}::bpchar`;
            if (!any || any.n === 0) {
                return;
            }
        }
        const lines = await this.deliveryPending.linesOfBills(tx, [
            { billId: bill.sbId, billAccYear: bill.sbAccYear },
        ]);
        if (lines.every((l) => l.givenQty.isZero())) {
            return;
        }
        const [last] = await tx.$queryRaw `
      SELECT e.sde_src_refno AS refno, e.sde_event_datetime AS at
        FROM sales.sale_delivery_event e
       WHERE e.sde_bill_id = ${bill.sbId}::uuid AND e.sde_bill_acc_year = ${bill.sbAccYear}::bpchar
         AND e.sde_kind IN ('GIVEN', 'CLEANUP')
       ORDER BY e.sde_event_datetime DESC LIMIT 1`;
        (0, bill_delivery_helper_1.assertNothingGiven)({ sbBillRefno: bill.sbBillRefno }, lines, last ? { refno: last.refno ?? 'go-live cleanup', date: (0, bill_delivery_helper_1.istDateText)(last.at) } : null);
    }
    async unwind(tx, bill, items, ctx, reason, now, mode = 'cancel') {
        const actor = ctx.actor;
        let reversalRefno = null;
        let reversalVoucherId = null;
        let restateVoucherId = null;
        if (bill.sbPostedVoucherId && mode === 'amend') {
            if (await this.legs.retireForRestate(tx, bill.sbPostedVoucherId, bill.sbAccYear, actor)) {
                restateVoucherId = bill.sbPostedVoucherId;
            }
        }
        else if (bill.sbPostedVoucherId) {
            const r = await this.legs.reverseLegs(tx, bill.sbPostedVoucherId, bill.sbAccYear, reason, actor);
            if (r) {
                const [row] = await tx.$queryRaw `
          SELECT avh_voucher_refno FROM accounts.acc_voucher_header
           WHERE avh_voucher_id = ${r.voucherId}::uuid AND avh_acc_year = ${bill.sbAccYear}::char(9)`;
                reversalRefno = row?.avh_voucher_refno ?? null;
                reversalVoucherId = r.voucherId;
            }
        }
        await this.stock.cancel(tx, {
            docType: 'SALE_BILL',
            docId: bill.sbId,
            accYear: bill.sbAccYear,
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            direction: 'OUT',
            txnType: 'SALE',
        }, actor, reason, now);
        if (bill.sbDocRegisterId && mode === 'amend') {
            await this.register.retire(tx, bill.sbDocRegisterId, bill.sbAccYear, actor);
        }
        else if (bill.sbDocRegisterId) {
            await this.register.cancel(tx, bill.sbDocRegisterId, bill.sbAccYear, reason, actor);
        }
        await this.loyalty.reverseForCancel(tx, {
            docId: bill.sbId,
            accYear: bill.sbAccYear,
            docType: 'SALE_BILL',
            docRefno: bill.sbBillRefno,
        }, { reason, createdBy: actor });
        await this.promo.reverse(tx, { docId: bill.sbId, accYear: bill.sbAccYear }, reason, actor);
        const charges = await this.prismaChargesOf(tx, bill);
        await this.chargeCarry.release(tx, charges, bill.sbId);
        const abl = await tx.accBillBalance.findFirst({
            where: {
                ablSrcDocId: bill.sbId,
                ablAccYear: bill.sbAccYear,
                ablSrcDocType: 'SALE_BILL',
                ablIsDeleted: false,
            },
            select: { ablId: true },
        });
        if (abl) {
            await (0, bill_counter_allocation_helper_1.retireCounterAllocations)(tx, bill, { ablId: abl.ablId, ablAccYear: bill.sbAccYear }, actor, now);
        }
        if (abl && bill.sbCustId) {
            await (0, bill_adjustment_helper_1.syncBillAdjustments)(tx, {
                billId: abl.ablId,
                billAccYear: bill.sbAccYear,
                billAmount: bill.sbBillAmt ?? new client_1.Prisma.Decimal(0),
                paidAmount: bill.sbPaidAmt ?? new client_1.Prisma.Decimal(0),
                companyId: bill.sbCompanyId,
                branchId: bill.sbBranchId,
                tenantId: bill.sbTenantId,
                accYear: bill.sbAccYear,
                partyId: bill.sbCustId,
                adjDate: bill.sbBillDate,
                userId: isUuid(bill.sbUserId) ? bill.sbUserId : actor,
                sessionId: bill.sbSessionId,
            }, [], actor, now);
            await tx.accBillBalance.update({
                where: { ablId_ablAccYear: { ablId: abl.ablId, ablAccYear: bill.sbAccYear } },
                data: {
                    ablIsActive: false,
                    ablIsDeleted: true,
                    ablNarration: reason,
                    ablModifiedOn: now,
                    ablModifiedBy: actor,
                },
            });
        }
        const credits = await tx.accTempCredit.findMany({
            where: {
                atcSrcDocId: bill.sbId,
                atcAccYear: bill.sbAccYear,
                atcIsDeleted: false,
                atcStatus: { not: 'CANCELLED' },
            },
            select: {
                atcId: true,
                atcStatus: true,
                atcBalanceAmount: true,
                atcBillRefno: true,
                atcTenantId: true,
            },
        });
        await tx.accTempCredit.updateMany({
            where: { atcSrcDocId: bill.sbId, atcAccYear: bill.sbAccYear, atcIsDeleted: false },
            data: {
                atcStatus: 'CANCELLED',
                atcBalanceAmount: 0,
                atcRemarks: reason,
                atcModifiedOn: now,
                atcModifiedBy: actor,
            },
        });
        for (const c of credits) {
            await (0, temp_credit_status_1.appendTempCreditStatus)(tx, {
                credit: {
                    atcId: c.atcId,
                    accYear: bill.sbAccYear,
                    companyId: bill.sbCompanyId,
                    branchId: bill.sbBranchId,
                    tenantId: c.atcTenantId,
                    billRefno: c.atcBillRefno,
                },
                event: txn_status_log_helper_1.TxnStatusEvent.CANCELLED,
                fromStatus: c.atcStatus,
                toStatus: 'CANCELLED',
                changedBy: actor,
                changedOn: now,
                remarks: `${mode === 'amend' ? 'Bill amended' : 'Bill cancelled'}: ${reason} — balance ${c.atcBalanceAmount.toFixed(2)} cleared`,
                deviceId: bill.sbDeviceId,
                sessionId: bill.sbSessionId,
            });
        }
        if (mode === 'cancel') {
            await (0, bill_pdc_posting_helper_1.cancelBillPdcRegister)(tx, bill, reason, actor, now);
        }
        void items;
        return { reversalRefno, reversalVoucherId, restateVoucherId };
    }
    async afterStatusChange(tx, bill, items, actor, now, priorItems = []) {
        const posted = bill.sbStatus === bill_api_types_1.BILL_STATUS_POSTED;
        const sign = posted ? 1 : -1;
        const stands = await (0, order_line_source_1.orderLineStandings)(tx, [...items, ...priorItems]
            .filter((i) => i.sbiSrcDocType === 'SALES_ORDER')
            .map((i) => i.sbiSrcItemId));
        const moves = (0, stock_reservation_service_1.netOrderLineMoves)([
            ...orderLineQtys(items, sign, stands),
            ...orderLineQtys(priorItems, -1, stands),
        ]);
        const givenBack = [];
        for (const m of moves) {
            const back = await this.reservations.consume(tx, { docId: m.docId, lineNo: m.lineNo, droppedItemId: m.droppedItemId }, m.baseQty, actor, now);
            givenBack.push(...(back ?? []));
        }
        const direct = new Map();
        for (const q of [
            ...orderLineQtys(items, 1, stands),
            ...orderLineQtys(priorItems, 1, stands),
        ].filter((l) => !l.droppedItemId)) {
            direct.set(q.docId, [...(direct.get(q.docId) ?? []), q.lineNo]);
        }
        for (const [soId, lineNos] of direct) {
            const back = await this.reservations.rederiveOrderLines(tx, soId, lineNos, actor, now);
            givenBack.push(...(back ?? []));
        }
        const dcLineIds = [...items, ...priorItems]
            .filter((i) => i.sbiSrcDocType === 'DELIVERY_CHALLAN' && !!i.sbiSrcItemId)
            .map((i) => i.sbiSrcItemId);
        const viaChallans = dcLineIds.length > 0 ? await this.dcFulfilment.orderRefsOfDcLines(tx, dcLineIds) : [];
        await this.saleOrders.syncOrderFulfilment(tx, {
            refs: [
                ...this.bills.orderRefsOf(bill, items, !posted),
                ...(priorItems.length > 0 ? this.bills.orderRefsOf(bill, priorItems, true) : []),
                ...viaChallans,
            ],
            reopenRemark: `Reopened: bill ${bill.sbBillRefno || bill.sbId} ${bill.sbStatus === bill_api_types_1.BILL_STATUS_CANCELLED ? 'cancelled' : bill.sbStatus.toLowerCase()}`,
        }, actor, now);
        if (givenBack.length > 0) {
            await this.reservations.rehold(tx, givenBack, actor, now);
        }
        const dcs = await this.dcFulfilment.dcRefsOfBill(tx, bill.sbId, bill.sbAccYear);
        const priorDcLines = priorItems
            .filter((i) => i.sbiSrcDocType === 'DELIVERY_CHALLAN' && !!i.sbiSrcItemId)
            .map((i) => i.sbiSrcItemId);
        const droppedDcs = priorDcLines.length > 0 ? await this.dcFulfilment.dcRefsOfLines(tx, priorDcLines) : [];
        await this.dcFulfilment.recompute(tx, [...dcs, ...droppedDcs], actor, now);
    }
    async resolveAdjustments(tx, snap, partyId, named) {
        if (named && named.length > 0) {
            return named;
        }
        const out = [];
        for (const [billType, field, asked] of [
            ['ADVANCE', 'sbAdvanceAmt', (0, sales_doc_utils_1.round2)(snap.advanceAmt)],
            ['SALES_RETURN', 'sbNoteAdjAmt', (0, sales_doc_utils_1.round2)(snap.noteAdjAmt)],
        ]) {
            let want = asked;
            if (want <= 0) {
                continue;
            }
            const credits = await tx.$queryRaw `
        SELECT abl_id, abl_acc_year, abl_pending_amount
          FROM accounts.acc_bill_balance
         WHERE abl_company_id = ${snap.companyId}::uuid AND abl_party_id = ${partyId}::uuid
           AND abl_dr_cr = 'CR' AND abl_pending_amount > 0 AND abl_is_deleted = false AND abl_is_active = true
           AND abl_bill_type = ${billType}
         ORDER BY (abl_src_doc_id = ${snap.srcDocId ?? '00000000-0000-0000-0000-000000000000'}::uuid) DESC,
                  abl_doc_date, abl_created_on
         FOR UPDATE`;
            for (const c of credits) {
                if (want <= 0.005) {
                    break;
                }
                const take = Math.min(want, (0, sales_doc_utils_1.num)(c.abl_pending_amount));
                if (take <= 0) {
                    continue;
                }
                out.push({
                    againstBillId: c.abl_id,
                    againstBillAccYear: c.abl_acc_year.trim(),
                    amount: (0, sales_doc_utils_1.round2)(take),
                });
                want = (0, sales_doc_utils_1.round2)(want - take);
            }
            if (want > 0.005) {
                (0, sales_guards_1.refuse)((0, posting_types_1.createGuardContext)(), posting_types_1.SALES_ERROR_CODES.AMOUNT_MISMATCH, `${field} asks to set off ${asked} but the customer holds only ${(0, sales_doc_utils_1.round2)(asked - want)} in open ${billType === 'ADVANCE' ? 'advances' : 'credit notes'}`, { field });
            }
        }
        return out;
    }
    registerDoc(bill, snap, voucherId, voucherNo, supplyNature, actor) {
        const lines = snap.items.map((i) => {
            const tax = i.cgstAmt + i.sgstAmt + i.igstAmt + i.cessAmt;
            const taxable = i.taxableAmt;
            return {
                rowNo: i.lineNo,
                itemId: i.itemId,
                hsnCode: i.hsnCode,
                unitId: i.itemUnitId,
                qty: i.qty,
                rate: i.rate,
                discount: i.itemDiscAmt + i.splDiscAmt + i.schDiscAmt + i.billSchAmt,
                isService: i.isService,
                taxableValue: taxable,
                taxId: i.taxId,
                totalTaxRate: i.taxPerc,
                cgstRate: i.cgstPerc,
                sgstRate: i.sgstPerc,
                igstRate: i.igstPerc,
                cessRate: i.cessPerc,
                cgstAmount: i.cgstAmt,
                sgstAmount: i.sgstAmt,
                igstAmount: i.igstAmt,
                cessAmount: i.cessAmt,
                otherAmount: 0,
                totalValue: (0, sales_doc_utils_1.round2)(taxable + tax),
                billValue: i.netAmt || (0, sales_doc_utils_1.round2)(taxable + tax),
                taxability: tax > 0 || i.taxPerc > 0 ? 'TAXABLE' : 'EXEMPT',
                supplyNature: supplyNature === 'INTER' ? 'INTER_STATE' : 'INTRA_STATE',
            };
        });
        const taxed = lines.filter((l) => l.taxability === 'TAXABLE').length;
        const services = snap.items.filter((i) => i.isService).length;
        const charges = (0, bill_snapshot_1.registerChargesOf)(snap);
        return {
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            accYear: bill.sbAccYear,
            voucherId,
            voucherTypeId: (0, bill_voucher_type_helper_1.billVoucherTypeOf)(bill),
            voucherNo: bill.sbBillSlno ?? (0, sales_doc_utils_1.numericTail)(bill.sbBillRefno, voucherNo),
            voucherDate: snap.billDate,
            voucherRefno: bill.sbBillRefno,
            sourceDocId: bill.sbId,
            docType: snap.docType === 'BILL_OF_SUPPLY' ? 'BILL_OF_SUPPLY' : 'INVOICE',
            tranNature: 'SALE',
            docFlow: 'OUTWARD',
            docSign: 1,
            docNo: bill.sbBillRefno ?? bill.sbId,
            docDate: snap.billDate,
            docRefNo: snap.usrRefno,
            taxability: taxed === 0 ? 'EXEMPT' : taxed === lines.length ? 'TAXABLE' : 'MIXED',
            supplyClass: services === 0 ? 'GOODS' : services === snap.items.length ? 'SERVICES' : 'MIXED',
            supplyNature: supplyNature === 'INTER' ? 'INTER_STATE' : 'INTRA_STATE',
            placeOfSupplyCode: snap.posStcd,
            placeOfSupplyName: snap.stateName,
            partyId: snap.custId,
            partyName: snap.custName,
            partyAddr1: snap.custAddr,
            partyLocation: snap.custPlace,
            partyPin: snap.custPin,
            partyStateCode: snap.custStcd,
            partyStateName: snap.stateName,
            partyGstType: snap.custGstType,
            partyGstin: snap.custGstin?.trim() || null,
            grossValue: snap.grossAmt,
            discountValue: (0, sales_doc_utils_1.round2)(snap.itemDisc +
                snap.splDisc +
                snap.schDisc +
                snap.billSchDisc +
                snap.cashDisc +
                charges.deduction),
            taxableValue: snap.taxableAmt,
            cgstValue: snap.cgstAmt,
            sgstValue: snap.sgstAmt,
            igstValue: snap.igstAmt,
            cessValue: snap.cessAmt,
            stateCessValue: 0,
            tcsValue: snap.tcsAmt,
            otherCharge: charges.other,
            roundOff: snap.roundOff,
            billValue: snap.billAmt,
            remarks: snap.remarks,
            createdBy: actor,
            lines,
        };
    }
    async writeBalanceRow(tx, bill, snap, partyId, voucherId, voucherNo, settled, actor, now) {
        const alloc = Math.min(settled, snap.billAmt);
        const created = await tx.accBillBalance.create({
            data: {
                ablCompanyId: bill.sbCompanyId,
                ablBranchId: bill.sbBranchId,
                ablTenantId: bill.sbTenantId,
                ablAccYear: bill.sbAccYear,
                ablPartyId: partyId,
                ablSalesmanId: snap.salesmanId[0] ?? null,
                ablAgentId: bill.sbAgentId,
                ablBillType: 'SALES',
                ablSrcModule: 'SALES',
                ablSrcDocType: 'SALE_BILL',
                ablSrcDocId: bill.sbId,
                ablSrcAccYear: bill.sbAccYear,
                ablVoucherId: voucherId,
                ablVoucherTypeId: (0, bill_voucher_type_helper_1.billVoucherTypeOf)(bill),
                ablVoucherNo: bill.sbBillSlno ?? voucherNo,
                ablVoucherDate: bill.sbBillDate,
                ablVoucherRefno: bill.sbBillRefno,
                ablDocRefno: bill.sbBillRefno ?? bill.sbId,
                ablDocDate: bill.sbBillDate,
                ablDueDate: bill.sbDueDate,
                ablCreditDays: bill.sbDueDays ?? 0,
                ablDrCr: 'DR',
                ablBillAmount: (0, bill_snapshot_1.decimal)(snap.billAmt),
                ablAllocAmount: (0, bill_snapshot_1.decimal)(alloc),
                ablTcsAmount: (0, bill_snapshot_1.decimal)(snap.tcsAmt),
                ablNarration: bill.sbRemarks,
                ablCreatedOn: now,
                ablCreatedBy: actor,
            },
            select: { ablId: true },
        });
        return created.ablId;
    }
    promoDoc(snap, refno) {
        return {
            docId: snap.sbId ?? '00000000-0000-0000-0000-000000000000',
            accYear: snap.accYear,
            companyId: snap.companyId,
            branchId: snap.branchId,
            custId: snap.custId,
            docDate: snap.billDate,
            docRefno: refno ?? snap.refno,
            docType: 'SALE_BILL',
            billType: snap.billType,
            srcModule: 'SALES',
            userId: isUuid(snap.userId) ? snap.userId : null,
            deviceId: snap.deviceId,
        };
    }
    priorOffers(items) {
        return this.promoApplied({
            items: items.map((i) => ({
                schemeId: i.sbiSchemeId,
                taxableAmt: (0, sales_doc_utils_1.num)(i.sbiTaxableAmt),
                qty: (0, sales_doc_utils_1.num)(i.sbiBillQty),
                schDiscAmt: (0, sales_doc_utils_1.num)(i.sbiSchDiscAmt),
                billSchAmt: (0, sales_doc_utils_1.num)(i.sbiBillSchAmt),
                isFree: i.sbiIsFree,
                freeType: i.sbiFreeType,
            })),
        });
    }
    promoApplied(snap) {
        const by = new Map();
        for (const i of snap.items) {
            if (!i.schemeId) {
                continue;
            }
            const a = by.get(i.schemeId) ?? {
                schemeId: i.schemeId,
                baseAmount: 0,
                baseQty: 0,
                benefitAmt: 0,
                freeQty: 0,
                lineCount: 0,
            };
            a.baseAmount = (0, sales_doc_utils_1.round2)(a.baseAmount + i.taxableAmt);
            a.baseQty += i.qty;
            a.benefitAmt = (0, sales_doc_utils_1.round2)(a.benefitAmt + i.schDiscAmt + i.billSchAmt);
            if (i.isFree && i.freeType === 'SCHEME') {
                a.freeQty += i.qty;
            }
            a.lineCount += 1;
            by.set(i.schemeId, a);
        }
        return [...by.values()];
    }
    async loyaltyLines(tx, snap) {
        const ids = [...new Set(snap.items.map((i) => i.itemId))];
        const rows = ids.length
            ? await tx.itemMaster.findMany({
                where: { itemId: { in: ids } },
                select: {
                    itemId: true,
                    itemAllowLoyalty: true,
                    itemGroupId: true,
                    itemCategoryId: true,
                    itemBrandId: true,
                    itemSectionId: true,
                },
            })
            : [];
        const by = new Map(rows.map((r) => [r.itemId, r]));
        return snap.items.map((i) => {
            const m = by.get(i.itemId);
            return {
                lineNo: i.lineNo,
                itemId: i.itemId,
                unitId: i.itemUnitId,
                qty: i.qty,
                grossAmt: i.grossAmt,
                netAmt: i.netAmt,
                taxableAmt: i.taxableAmt,
                isFree: i.isFree,
                allowLoyalty: m?.itemAllowLoyalty ?? false,
                groupId: m?.itemGroupId ?? null,
                categoryId: m?.itemCategoryId ?? null,
                brandId: m?.itemBrandId ?? null,
                sectionId: m?.itemSectionId ?? null,
            };
        });
    }
    async loyaltyParty(tx, snap, enabled) {
        if (!enabled) {
            return { off: 'Loyalty points are switched off for this company', custGroupId: null };
        }
        if (!snap.hasLoyalty) {
            return { off: 'The Loyalty tick is off on this bill', custGroupId: null };
        }
        const [cus] = snap.custId
            ? await tx.$queryRaw `
          SELECT cus_group_id, cus_allow_loyalty
            FROM sales.customers
           WHERE cus_id = ${snap.custId}::uuid`
            : [];
        return {
            off: cus?.cus_allow_loyalty ? null : 'This customer is not allowed loyalty points',
            custGroupId: cus?.cus_group_id ?? null,
        };
    }
    async ownRedeemed(tx, snap) {
        const [r] = await tx.$queryRaw `
      SELECT -SUM(lld_points) AS points
        FROM sales.loyalty_ledger
       WHERE lld_src_doc_type = 'SALE_BILL' AND lld_src_doc_id = ${snap.sbId}::uuid
         AND lld_src_acc_year = ${snap.accYear}::char(9)
         AND lld_member_id = ${snap.loyaltyMemberId}::uuid
         AND lld_txn_type = 'REDEEM' AND lld_is_deleted = false`;
        return Math.max(0, (0, sales_doc_utils_1.num)(r?.points));
    }
    loyaltySource(snap, lines, memberId, custGroupId) {
        return {
            docId: snap.sbId ?? '00000000-0000-0000-0000-000000000000',
            accYear: snap.accYear,
            companyId: snap.companyId,
            branchId: snap.branchId,
            custId: snap.custId ?? '00000000-0000-0000-0000-000000000000',
            docDate: snap.billDate,
            docRefno: snap.refno,
            docType: 'SALE_BILL',
            billType: snap.billType,
            memberId,
            custGroupId,
            chargesAmt: (0, sales_doc_utils_1.round2)(snap.charges.reduce((t, c) => t + c.amount, 0)),
            redeemedAmount: (0, sales_doc_utils_1.round2)(snap.tenders
                .filter((t) => t.tenderTypeId === sales_doc_utils_1.TENDER_TYPE.LOYALTY)
                .reduce((t, x) => t + x.amount, 0)),
            lines,
        };
    }
    async assertCarriedSources(tx, sbId, snap, held) {
        if (!snap.charges.some((c) => c.srcChargeId && c.amount !== 0)) {
            return;
        }
        const refusals = await (0, bill_carried_rows_1.billCarriedRowRefusals)(tx, sbId, {
            srcDocType: snap.srcDocType,
            srcDocId: snap.srcDocId,
            lines: snap.items.map((i) => ({
                srcDocType: i.srcDocType ?? null,
                srcDocId: i.srcDocId ?? null,
                srcItemId: i.srcItemId ?? null,
            })),
        }, { held: held?.amounts, heldTypes: held?.types, lock: true });
        if (refusals.length > 0) {
            (0, sales_errors_1.throwSalesRefusals)('Bill cannot be posted', refusals);
        }
    }
    async takeOrderCharges(tx, snap, canOverride, held) {
        await this.chargeCarry.consume(tx, snap.charges.map((c) => ({
            srcChargeId: c.srcChargeId,
            srcAccYear: c.srcAccYear,
            amount: Math.abs(c.amount),
            basis: (c.carryBasis ?? undefined),
        })), { canOverride, held });
    }
    async prismaChargesOf(tx, bill) {
        const rows = await tx.$queryRaw `
      SELECT cd_src_cd_id, cd_src_acc_year, cd_amount, cd_carry_basis FROM public.txn_charge_detail
       WHERE cd_doc_type = 'INVOICE' AND cd_doc_id = ${bill.sbId}::uuid AND cd_is_deleted = false`;
        return rows.map((r) => ({
            srcChargeId: r.cd_src_cd_id,
            srcAccYear: r.cd_src_acc_year?.trim() ?? null,
            amount: (0, sales_doc_utils_1.num)(r.cd_amount),
            basis: (r.cd_carry_basis ?? undefined),
        }));
    }
    async tenderMasters(c, ids) {
        const uniq = [...new Set(ids.filter((x) => !!x))];
        if (uniq.length === 0) {
            return new Map();
        }
        const rows = await c.$queryRaw `
      SELECT tnd_id, tnd_name, tnd_type_id, tnd_ledger_id, tnd_min_amount, tnd_max_amount, tnd_daily_limit
        FROM accounts.acc_tender_master WHERE tnd_id = ANY(${uniq}::uuid[])`;
        return new Map(rows.map((r) => [r.tnd_id, r]));
    }
    async company(tx, companyId) {
        const [row] = await tx.$queryRaw `
      SELECT comp_state_code, comp_einvoice_applicable, comp_dc_purposes FROM public.companys WHERE comp_id = ${companyId}::uuid`;
        return row ?? null;
    }
    async proposals(snap, ctx) {
        const out = {
            charges: [],
            advances: [],
            creditNotes: [],
            loyalty: null,
            tempCredit: { openOnMobile: [] },
        };
        await this.prisma.$transaction(async (tx) => {
            const orders = await (0, bill_auto_charges_reader_1.readCarryOrders)(tx, snap);
            const stored = orders.length > 0 && snap.sbId ? await (0, bill_auto_charges_reader_1.readStoredBill)(tx, { sbId: snap.sbId }) : null;
            const own = (0, bill_auto_charges_reader_1.ownCarried)(stored);
            const zero = (0, bill_auto_charges_reader_1.postedZeroRoles)(stored?.status === bill_api_types_1.BILL_STATUS_POSTED ? stored : null);
            const offered = (role, amount) => [...zero].some((r) => r === role) ? 0 : amount;
            const held = new Set((stored?.charges ?? []).map((c) => c.srcCdId).filter(Boolean));
            const isAuto = (role) => bill_auto_charges_1.AUTO_ROLES.some((r) => r === role);
            const charges = [];
            for (const order of orders) {
                const props = await this.chargeCarry.propose(tx, order, order.lines, {
                    own,
                    ownBillId: stored?.status === bill_api_types_1.BILL_STATUS_POSTED ? snap.sbId : null,
                });
                charges.push(...props
                    .filter((p) => (isAuto(p.role) ? held.has(p.srcChargeId) : order.isHeader))
                    .map((p) => ({
                    cdSrcCdId: p.srcChargeId,
                    cdSrcAccYear: p.srcAccYear,
                    cdChgId: p.chargeId,
                    chgName: p.chargeName,
                    cdRole: p.role,
                    orderId: order.orderId,
                    orderRefno: order.refno,
                    orderAmount: p.amount,
                    carriedSoFar: p.alreadyCarried,
                    proposed: offered(p.role, p.proposed),
                    basis: p.basis,
                    isFinalBill: p.completesOrder,
                })));
            }
            out.charges = charges;
            if (snap.custId) {
                const credits = await tx.$queryRaw `
          SELECT abl_id, abl_acc_year, abl_doc_refno, abl_pending_amount, abl_bill_type, abl_src_doc_id
            FROM accounts.acc_bill_balance
           WHERE abl_company_id = ${snap.companyId}::uuid AND abl_party_id = ${snap.custId}::uuid
             AND abl_dr_cr = 'CR' AND abl_pending_amount > 0 AND abl_is_deleted = false AND abl_is_active = true
             AND abl_bill_type IN ('ADVANCE', 'SALES_RETURN')
           ORDER BY (abl_src_doc_id = ${snap.srcDocId ?? '00000000-0000-0000-0000-000000000000'}::uuid) DESC, abl_doc_date`;
                let want = snap.advanceAmt;
                out.advances = credits
                    .filter((c) => c.abl_bill_type === 'ADVANCE')
                    .map((c) => {
                    const proposed = Math.min(Math.max(want, 0), (0, sales_doc_utils_1.num)(c.abl_pending_amount));
                    want = (0, sales_doc_utils_1.round2)(want - proposed);
                    return {
                        ablId: c.abl_id,
                        ablAccYear: c.abl_acc_year.trim(),
                        refno: c.abl_doc_refno,
                        pending: (0, sales_doc_utils_1.num)(c.abl_pending_amount),
                        proposed: (0, sales_doc_utils_1.round2)(proposed),
                    };
                });
                let wantNote = snap.noteAdjAmt;
                out.creditNotes = credits
                    .filter((c) => c.abl_bill_type === 'SALES_RETURN')
                    .map((c) => {
                    const proposed = Math.min(Math.max(wantNote, 0), (0, sales_doc_utils_1.num)(c.abl_pending_amount));
                    wantNote = (0, sales_doc_utils_1.round2)(wantNote - proposed);
                    return {
                        ablId: c.abl_id,
                        ablAccYear: c.abl_acc_year.trim(),
                        refno: c.abl_doc_refno,
                        pending: (0, sales_doc_utils_1.num)(c.abl_pending_amount),
                        proposed: (0, sales_doc_utils_1.round2)(proposed),
                    };
                });
                const party = await this.loyaltyParty(tx, snap, ctx.settings.loyaltyEnabled);
                if (!party.off &&
                    (snap.loyaltyMemberId || snap.custId !== ctx.settings.defaultCustomerId)) {
                    const lines = await this.loyaltyLines(tx, snap);
                    const source = this.loyaltySource(snap, lines, snap.loyaltyMemberId, party.custGroupId);
                    const memberId = snap.loyaltyMemberId ??
                        (await this.loyalty.resolveMember(tx, source, {
                            autoEnrol: false,
                            isWalkIn: snap.custId === ctx.settings.defaultCustomerId,
                        }));
                    if (memberId) {
                        const p = await this.loyalty.preview({ ...source, memberId }, tx);
                        out.loyalty = {
                            memberId,
                            balance: p.balance,
                            redeemable: p.redeemable,
                            rate: p.rate,
                            minPoints: p.minPoints,
                            maxPoints: p.maxPoints,
                            maxRedeemPerc: p.maxRedeemPerc,
                            maxRedeemAmount: p.maxRedeemAmount,
                            multiple: p.multiple,
                            earnPreview: p.earnPreview,
                            schemeId: p.schemeId,
                        };
                    }
                }
            }
            const mobiles = snap.tenders.map((t) => t.tempCredit?.mobile).filter((m) => !!m);
            if (mobiles.length > 0) {
                const rows = await tx.$queryRaw `
          SELECT atc_id, atc_bill_refno, atc_balance_amount, atc_due_date, atc_mobile FROM accounts.acc_temp_credit
           WHERE atc_company_id = ${snap.companyId}::uuid AND atc_mobile = ANY(${mobiles}::text[])
             AND atc_status IN ('OPEN', 'PARTIAL') AND atc_is_deleted = false ORDER BY atc_due_date`;
                out.tempCredit = {
                    openOnMobile: rows.map((r) => ({
                        atcId: r.atc_id,
                        billRefno: r.atc_bill_refno,
                        balance: (0, sales_doc_utils_1.num)(r.atc_balance_amount),
                        dueDate: (0, sales_doc_utils_1.isoDate)(r.atc_due_date),
                        mobile: r.atc_mobile,
                    })),
                };
            }
        });
        return out;
    }
};
exports.BillLifecycleService = BillLifecycleService;
exports.BillLifecycleService = BillLifecycleService = BillLifecycleService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        bill_service_1.BillService,
        sales_context_service_1.SalesContextService,
        statutory_service_1.StatutoryService,
        voucher_posting_service_1.VoucherPostingService,
        doc_register_service_1.DocRegisterService,
        sales_stock_service_1.SalesStockService,
        stock_reservation_service_1.StockReservationService,
        loyalty_ledger_service_1.LoyaltyLedgerService,
        promotion_usage_service_1.PromotionUsageService,
        charge_carry_service_1.ChargeCarryService,
        dc_fulfilment_service_1.DcFulfilmentService,
        sale_order_service_1.SaleOrderService,
        transport_band_service_1.TransportBandService,
        sales_doc_blocks_service_1.SalesDocBlocksService,
        gst_gateway_service_1.GstGatewayService,
        audit_log_service_1.AuditLogService,
        till_session_service_1.TillSessionService,
        config_1.ConfigService,
        delivery_status_service_1.DeliveryStatusService,
        delivery_pending_service_1.DeliveryPendingService,
        bill_auto_charges_service_1.BillAutoChargesService])
], BillLifecycleService);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
function isUuid(v) {
    return !!v && UUID.test(v);
}
function refuseFreeMismatch(g, lines, sourceFree, source) {
    for (const l of lines) {
        const srcFree = l.srcItemId ? sourceFree.get(l.srcItemId) : undefined;
        if (srcFree === undefined || srcFree === (l.isFree === true)) {
            continue;
        }
        (0, sales_guards_1.refuse)(g, posting_types_1.SALES_ERROR_CODES.AMOUNT_MISMATCH, srcFree
            ? `Line ${l.lineNo}: its ${source} line is free, so the bill line must be free too`
            : `Line ${l.lineNo}: its ${source} line is not free, so the bill line cannot be free`, { field: 'items', line: l.lineNo, rule: 'FREE_LINE_BILL', params: { n: l.lineNo } });
    }
}
void sales_guards_1.assertBandWritable;
function orderLineQtys(items, sign, stands = new Map()) {
    const out = [];
    for (const i of items) {
        if (i.sbiSrcDocType !== 'SALES_ORDER' || !i.sbiSrcDocId || i.sbiSrcDocLineNo === null) {
            continue;
        }
        const at = i.sbiSrcItemId ? stands.get(i.sbiSrcItemId) : undefined;
        const factor = new client_1.Prisma.Decimal(i.sbiToBaseFactor ?? 0);
        out.push({
            docId: at?.soId ?? i.sbiSrcDocId,
            lineNo: at?.lineNo ?? i.sbiSrcDocLineNo,
            ...(at?.dropped ? { droppedItemId: at.itemId } : {}),
            baseQty: new client_1.Prisma.Decimal(i.sbiBillQty ?? 0)
                .times(factor.isZero() ? 1 : factor)
                .times(sign),
        });
    }
    return out;
}
function snapshotDraws(snap) {
    return snap.items
        .filter((i) => i.srcDocType === 'SALES_ORDER')
        .map((i) => ({
        soId: i.srcDocId,
        soiId: i.srcItemId,
        baseQty: new client_1.Prisma.Decimal(i.qty).times(new client_1.Prisma.Decimal(i.toBaseFactor || 1)),
    }));
}
function billItemDraws(items) {
    return items
        .filter((i) => i.sbiSrcDocType === 'SALES_ORDER')
        .map((i) => {
        const factor = new client_1.Prisma.Decimal(i.sbiToBaseFactor ?? 0);
        return {
            soId: i.sbiSrcDocId,
            soiId: i.sbiSrcItemId,
            baseQty: new client_1.Prisma.Decimal(i.sbiBillQty ?? 0).times(factor.isZero() ? 1 : factor),
        };
    });
}
async function ordersOfBillItems(tx, items) {
    const ofOrder = items.filter((i) => i.sbiSrcDocType === 'SALES_ORDER');
    const ids = new Set(ofOrder.map((i) => i.sbiSrcDocId).filter((id) => !!id));
    const lineIds = ofOrder.map((i) => i.sbiSrcItemId).filter((id) => !!id);
    if (lineIds.length > 0) {
        const rows = await tx.$queryRaw `
      SELECT DISTINCT i.soi_order_id FROM sales.sale_order_item i
       WHERE i.soi_id = ANY(${lineIds}::uuid[])`;
        rows.forEach((r) => ids.add(r.soi_order_id));
    }
    return ids;
}
async function lockBillOrders(tx, headers, lineSets) {
    const lines = lineSets.flat();
    const ids = new Set();
    const lineIds = new Set();
    for (const h of headers) {
        if (h.sbSrcDocType === 'SALES_ORDER' && h.sbSrcDocId) {
            ids.add(h.sbSrcDocId);
        }
    }
    for (const l of lines) {
        if (l.sbiSrcDocType !== 'SALES_ORDER') {
            continue;
        }
        if (l.sbiSrcDocId) {
            ids.add(l.sbiSrcDocId);
        }
        if (l.sbiSrcItemId) {
            lineIds.add(l.sbiSrcItemId);
        }
    }
    const dcLineIds = lines
        .filter((l) => l.sbiSrcDocType === 'DELIVERY_CHALLAN' && !!l.sbiSrcItemId)
        .map((l) => l.sbiSrcItemId);
    const viaLineIds = new Set();
    for (const h of headers) {
        for (const set of lineSets) {
            const from = set.map((l) => ({
                srcDocType: l.sbiSrcDocType ?? null,
                srcDocId: l.sbiSrcDocId ?? null,
                srcItemId: l.sbiSrcItemId ?? null,
            }));
            for (const id of await (0, bill_auto_charges_reader_1.readChallanLineIds)(tx, h.sbSrcDocType, h.sbSrcDocId, from)) {
                viaLineIds.add(id);
            }
        }
    }
    const viaChallans = await (0, dc_common_1.dcSourceOrdersOfLines)(tx, [...viaLineIds]);
    await (0, sales_guards_1.lockSourceOrders)(tx, [...ids, ...viaChallans.orderIds], [...lineIds, ...viaChallans.orderLineIds]);
    await lockChallanLines(tx, dcLineIds);
}
async function lockChallanLines(tx, sdiIds) {
    const ids = [...new Set(sdiIds)].filter((id) => isUuid(id)).sort();
    if (ids.length === 0) {
        return;
    }
    await (0, dc_common_1.lockChallansOfLines)(tx, ids);
    const again = await (0, dc_common_1.dcSourceOrdersOfLines)(tx, ids);
    await (0, sales_guards_1.lockSourceOrders)(tx, again.orderIds, again.orderLineIds);
}
//# sourceMappingURL=bill-lifecycle.service.js.map