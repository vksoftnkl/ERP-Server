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
exports.ReceiptPostingService = exports.POST_TRANSACTION_OPTIONS = void 0;
exports.rethrowAllocationError = rethrowAllocationError;
const common_1 = require("@nestjs/common");
const money_lines_1 = require("../../../common/posting/money-lines");
const tender_detail_api_types_1 = require("../tenderDetail/types/tender-detail-api.types");
const voucher_books_helper_1 = require("../vouchers/voucher-books.helper");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const bill_balance_recompute_service_1 = require("../billBalance/bill-balance-recompute.service");
const voucher_totals_helper_1 = require("../accountVoucherHeader/voucher-totals.helper");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const open_items_service_1 = require("./open-items.service");
const receipt_service_1 = require("./receipt.service");
const receipt_ledger_roles_1 = require("./receipt-ledger-roles");
const receipt_draft_lines_1 = require("./receipt-draft-lines");
const receipt_lines_1 = require("./receipt-lines");
const receipt_guards_1 = require("./receipt.guards");
const allocation_engine_1 = require("./allocation-engine");
const receipt_utils_1 = require("./receipt.utils");
const receipt_enum_1 = require("./types/receipt-enum");
const till_session_service_1 = require("../../till/services/till-session.service");
const till_enum_1 = require("../../till/types/till-enum");
const acc_error_codes_1 = require("./types/acc-error-codes");
const vouchers_errors_1 = require("../vouchers/vouchers.errors");
const document_lines_guard_1 = require("./document-lines.guard");
exports.POST_TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 120_000 };
function requireOnAccount(dto) {
    if (dto.onAccount === undefined || dto.onAccount === null) {
        (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
            {
                field: 'onAccount',
                code: acc_error_codes_1.ACC.INVALID,
                message: 'onAccount is required when post is true — it is the figure that proves the client and the server read the same receipt',
            },
        ]);
    }
}
let ReceiptPostingService = class ReceiptPostingService {
    prisma;
    requestContext;
    receiptService;
    openItemsService;
    recompute;
    till;
    constructor(prisma, requestContext, receiptService, openItemsService, recompute, till) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.receiptService = receiptService;
        this.openItemsService = openItemsService;
        this.recompute = recompute;
        this.till = till;
    }
    async post(dto) {
        const actor = this.requestContext.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
        try {
            return await this.prisma.$transaction((tx) => this.postInTransaction(tx, dto, actor), exports.POST_TRANSACTION_OPTIONS);
        }
        catch (error) {
            throw rethrowAllocationError(error);
        }
    }
    async saveAndPost(dto) {
        requireOnAccount(dto);
        try {
            return await this.prisma.$transaction((tx) => this.saveAndPostInTransaction(tx, dto), exports.POST_TRANSACTION_OPTIONS);
        }
        catch (error) {
            throw rethrowAllocationError(error);
        }
    }
    async saveAndPostInTransaction(tx, dto, settle) {
        if (!settle) {
            requireOnAccount(dto);
        }
        const userId = this.requestContext.getUserId();
        const draftActor = (0, module_service_utils_1.resolveActor)(dto.avhUserId, userId) ?? module_service_utils_1.DEFAULT_ACTOR;
        const postActor = userId ?? module_service_utils_1.DEFAULT_ACTOR;
        const { post: _post, onAccount, otherLineBills, ...draft } = dto;
        void _post;
        const saved = await this.receiptService.saveInTransaction(tx, draft, draftActor);
        const settlement = settle
            ? await settle(tx, saved)
            : { allocations: dto.allocations ?? [], onAccount: onAccount };
        return this.postInTransaction(tx, {
            avhVoucherId: saved.header.avhVoucherId,
            avhCompanyId: dto.avhCompanyId,
            avhBranchId: dto.avhBranchId,
            avhAccYear: dto.avhAccYear,
            allocations: settlement.allocations,
            creditsApplied: settlement.creditsApplied ?? dto.creditsApplied ?? [],
            otherLineBills: otherLineBills ?? [],
            onAccount: settlement.onAccount,
        }, postActor);
    }
    async postInTransaction(tx, dto, actor) {
        await this.lockHeader(tx, dto.avhVoucherId, dto.avhAccYear);
        const header = await this.receiptService.loadHeaderOrThrow(tx, dto.avhVoucherId, dto.avhAccYear);
        (0, receipt_guards_1.assertHeaderScope)(header, {
            companyId: dto.avhCompanyId,
            branchId: dto.avhBranchId,
            accYear: dto.avhAccYear,
            voucherId: dto.avhVoucherId,
        });
        const settings = await this.openItemsService.loadSettings(header.avhCompanyId, header.avhBranchId);
        this.assertStatusMayPost(header);
        await (0, receipt_guards_1.assertAccYearWritable)(tx, header.avhCompanyId, header.avhAccYear, 'avhAccYear');
        await (0, receipt_guards_1.assertVoucherPartitionExists)(tx, header.avhAccYear, 'avhAccYear');
        await this.receiptService.assertPostable(tx, header, settings);
        const party = await (0, receipt_guards_1.loadParty)(tx, header.avhCompanyId, header.avhPartyId);
        const receiptDate = startOfDay(header.avhVoucherDate);
        const { tenders, otherLines } = await this.rebuildLines(tx, header, receiptDate, settings, party);
        const till = await this.till.routeMoneyDoc(tx, {
            companyId: header.avhCompanyId,
            branchId: header.avhBranchId,
            sessionId: header.avhSessionId,
            field: 'avhSessionId',
            hasCash: tenders.some((tender) => tender.tenderTypeId === till_enum_1.CASH_TENDER_TYPE_ID),
            cashIn: true,
        });
        if (till.ref) {
            await this.till.stampVoucher(tx, till.ref, { voucherId: header.avhVoucherId, accYear: header.avhAccYear, srcDocType: 'RECEIPT' }, actor);
            header.avhSessionId = till.ref.tssId;
        }
        if (till.cashLedgerId) {
            await this.till.routeCashToLedger(tx, {
                srcDocType: 'RECEIPT',
                srcDocId: header.avhVoucherId,
                accYear: header.avhAccYear,
                ledgerId: till.cashLedgerId,
                actor,
            });
            for (const tender of tenders.filter((row) => row.tenderTypeId === till_enum_1.CASH_TENDER_TYPE_ID)) {
                tender.tenderLedgerId = till.cashLedgerId;
                tender.clearingLedgerId = null;
            }
        }
        const locked = await (0, receipt_guards_1.lockBills)(tx, [
            ...dto.allocations.map((row) => ({ billId: row.billId, billAccYear: row.billAccYear })),
            ...dto.creditsApplied.map((row) => ({ billId: row.billId, billAccYear: row.billAccYear })),
        ]);
        const bills = dto.allocations.map((row, index) => {
            const bill = (0, receipt_guards_1.assertBillUsable)(locked.get(`${row.billId}|${row.billAccYear}`), {
                billId: row.billId,
                partyId: header.avhPartyId,
                companyId: header.avhCompanyId,
                kind: 'RECEIVABLE',
                field: `allocations.${index}.billId`,
            });
            return {
                billId: bill.ablId,
                billAccYear: bill.ablAccYear,
                docRefno: bill.ablDocRefno,
                amount: (0, receipt_utils_1.money)(row.amount),
                discount: (0, receipt_utils_1.money)(row.discount ?? 0),
                writeoff: (0, receipt_utils_1.money)(row.writeoff ?? 0),
                roundoff: (0, receipt_utils_1.money)(row.roundoff ?? 0),
                pendingAmount: bill.ablPendingAmount,
                writeoffApprovedBy: row.writeoffApprovedBy ?? null,
            };
        });
        const credits = dto.creditsApplied.map((row, index) => {
            const bill = (0, receipt_guards_1.assertBillUsable)(locked.get(`${row.billId}|${row.billAccYear}`), {
                billId: row.billId,
                partyId: header.avhPartyId,
                companyId: header.avhCompanyId,
                kind: 'CREDIT',
                field: `creditsApplied.${index}.billId`,
            });
            const routing = (0, open_items_service_1.creditRouting)(bill.ablBillType);
            return {
                billId: bill.ablId,
                billAccYear: bill.ablAccYear,
                billType: bill.ablBillType,
                docRefno: bill.ablDocRefno,
                amount: (0, receipt_utils_1.money)(row.amount),
                pendingAmount: bill.ablPendingAmount,
                adjType: routing.adjType,
                settlementMode: routing.settlementMode,
            };
        });
        this.assertWriteoffsApproved(bills, settings.writeoffApprovalAbove);
        const plan = (0, allocation_engine_1.allocate)({
            receiptDate,
            bills,
            credits,
            otherLines: otherLines.map((line) => ({
                lineNo: line.lineNo,
                role: line.role,
                ledgerId: line.ledgerId,
                drCr: line.drCr,
                amount: line.amount,
                settlesBill: line.settlesBill,
                settlementMode: line.settlementMode,
                isInstrumentSplit: line.isInstrumentSplit,
            })),
            tenders: tenders.map((tender) => ({
                tenderRowNo: tender.rowNo,
                amount: tender.amount,
                isCheque: tender.isCheque,
                isPostDated: tender.isPdc,
                instrumentDate: tender.instrumentDate,
                settlementMode: tender.settlementMode,
            })),
            pins: dto.otherLineBills.map((pin) => ({
                lineNo: pin.lineNo,
                billId: pin.billId,
                billAccYear: pin.billAccYear,
                amount: (0, receipt_utils_1.money)(pin.amount),
            })),
            claimedOnAccount: (0, receipt_utils_1.money)(dto.onAccount),
        });
        const vouchers = await this.planVouchers(tx, header, tenders, plan, actor);
        const byKey = new Map(vouchers.map((voucher) => [voucher.key, voucher]));
        const registerByTenderRow = await this.writeRegisterRows(tx, {
            header,
            party: header.avhPartyId,
            tenders,
            vouchers: byKey,
            receiptDate,
            actor,
            postingMode: settings.pdcPostingMode,
        });
        await this.writeLegs(tx, { header, tenders, otherLines, bills, plan, vouchers: byKey, actor });
        const tenderIdByRow = await this.tenderIdsByRow(tx, header.avhVoucherId);
        await this.writeAdjustments(tx, {
            header,
            plan,
            vouchers: byKey,
            tenderIdByRow,
            registerByTenderRow,
            otherLines,
            actor,
        });
        await this.writeAdvanceBills(tx, { header, plan, vouchers: byKey, actor });
        await this.linkInstruments(tx, {
            header,
            tenders,
            vouchers: byKey,
            tenderIdByRow,
            registerByTenderRow,
        });
        for (const v of byKey.values()) {
            await (0, money_lines_1.coverPostedVoucher)(tx, { voucherId: v.voucherId, accYear: v.accYear }, { createdBy: actor });
        }
        const touched = [
            ...bills.map((bill) => ({ billId: bill.billId, accYear: bill.billAccYear })),
            ...credits.map((credit) => ({ billId: credit.billId, accYear: credit.billAccYear })),
        ];
        const recomputed = await this.recompute.recomputeBills(tx, touched, (0, receipt_utils_1.todayUtc)());
        if (bills.length > 0) {
            await tx.$executeRaw `
        UPDATE accounts.acc_temp_credit
           SET atc_last_receipt_id = ${header.avhVoucherId}::uuid, atc_modified_on = now()
         WHERE atc_is_deleted = false
           AND (atc_abl_id, atc_abl_acc_year) IN (${client_1.Prisma.join(bills.map((b) => client_1.Prisma.sql `(${b.billId}::uuid, ${b.billAccYear}::char(9))`))})`;
        }
        await this.postHeaders(tx, { header, vouchers, plan, tenders, otherLines, actor });
        await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
            companyId: header.avhCompanyId,
            branchId: header.avhBranchId,
            tenantId: header.avhTenantId,
            accYear: header.avhAccYear,
            srcModule: txn_status_log_helper_1.TxnStatusSrcModule.ACCOUNTS,
            srcDocType: txn_status_log_helper_1.TxnStatusDocType.RECEIPT,
            srcDocId: header.avhVoucherId,
            srcDocRefno: byKey.get(allocation_engine_1.RECEIPT_VOUCHER_KEY)?.voucherRefno ?? header.avhVoucherRefno,
            event: txn_status_log_helper_1.TxnStatusEvent.POSTED,
            fromStatus: header.avhVoucherStatus,
            toStatus: receipt_enum_1.VoucherStatus.POSTED,
            changedBy: actor,
            deviceId: this.requestContext.getDeviceId() ?? header.avhDeviceId,
            sessionId: header.avhSessionId,
        });
        if (till.ref) {
            await this.till.logMoneyDoc(tx, {
                sessionId: till.ref.tssId,
                code: till_enum_1.TillEventCode.RECEIPT_POSTED,
                srcDocType: 'RECEIPT',
                srcDocId: header.avhVoucherId,
                srcRefno: byKey.get(allocation_engine_1.RECEIPT_VOUCHER_KEY)?.voucherRefno ?? header.avhVoucherRefno,
                amount: (0, receipt_utils_1.sum)(tenders.map((tender) => tender.amount)),
            });
        }
        const movedLedgers = await tx.accVoucher.findMany({
            where: {
                avVoucherId: { in: vouchers.map((voucher) => voucher.voucherId) },
                avIsDeleted: false,
            },
            select: { avLedgerId: true },
            distinct: ['avLedgerId'],
        });
        await (0, voucher_books_helper_1.assertVoucherBooksReconcile)(tx, {
            companyId: header.avhCompanyId,
            accYear: header.avhAccYear,
            ledgerIds: [header.avhPartyId, ...movedLedgers.map((leg) => leg.avLedgerId)],
        });
        const posted = await this.receiptService.loadHeaderOrThrow(tx, header.avhVoucherId, header.avhAccYear);
        const full = await this.receiptService.loadFullReceipt(tx, posted);
        const held = await this.postDatedHeldByBill(tx, touched);
        return {
            ...full,
            numberedVouchers: vouchers.map((voucher) => ({
                voucherId: voucher.voucherId,
                accYear: voucher.accYear,
                voucherRefno: voucher.voucherRefno,
                voucherDate: (0, receipt_utils_1.toDateString)(voucher.voucherDate),
                docAmount: (0, receipt_utils_1.toAmount)(voucher.docAmount),
                adjustAmount: (0, receipt_utils_1.toAmount)(plan.adjustAmountByVoucher.get(voucher.key) ?? receipt_utils_1.ZERO),
                isPdcVoucher: voucher.tenderRowNo !== null,
            })),
            billsAfter: recomputed.map((bill) => ({
                billId: bill.billId,
                billAccYear: bill.accYear,
                docRefno: bills.find((row) => row.billId === bill.billId)?.docRefno ??
                    credits.find((row) => row.billId === bill.billId)?.docRefno ??
                    '',
                billAmount: (0, receipt_utils_1.toAmount)(bill.billAmount),
                pendingAmount: (0, receipt_utils_1.toAmount)(bill.pendingAmount),
                postDatedHeld: (0, receipt_utils_1.toAmount)(held.get(`${bill.billId}|${bill.accYear}`) ?? receipt_utils_1.ZERO),
            })),
            totalOnAccount: (0, receipt_utils_1.toAmount)(plan.totalOnAccount),
        };
    }
    async lockHeader(tx, voucherId, accYear) {
        await tx.$queryRaw `
      SELECT avh_voucher_id
        FROM accounts.acc_voucher_header
       WHERE avh_voucher_id = ${voucherId}::uuid
         AND avh_acc_year   = ${accYear}::bpchar
         FOR UPDATE`;
    }
    assertStatusMayPost(header) {
        const status = (0, receipt_service_1.statusOf)(header);
        if (status === receipt_enum_1.VoucherStatus.DRAFT) {
            return;
        }
        (0, module_service_utils_1.throwAccountsConflict)('Receipt cannot be posted', [
            {
                field: 'avhVoucherId',
                code: status === receipt_enum_1.VoucherStatus.CANCELLED ? vouchers_errors_1.VCH.CANCELLED : vouchers_errors_1.VCH.NOT_DRAFT,
                message: `${header.avhVoucherRefno ?? header.avhVoucherId} is ${status}, and only a DRAFT may be ` +
                    'posted.' +
                    (status === receipt_enum_1.VoucherStatus.POSTED
                        ? ' It has already been posted — cancel it and re-enter if the money was wrong.'
                        : ''),
            },
        ]);
    }
    assertWriteoffsApproved(bills, threshold) {
        bills.forEach((bill, index) => {
            if (bill.writeoff.lessThanOrEqualTo(0)) {
                return;
            }
            if (bill.writeoff.greaterThan(threshold) && !bill.writeoffApprovedBy) {
                (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
                    {
                        field: `allocations.${index}.writeoffApprovedBy`,
                        code: acc_error_codes_1.ACC.WRITEOFF_APPROVER,
                        message: `Writing off ${bill.writeoff.toFixed(2)} on ${bill.docRefno} needs an approver ` +
                            `(accounts.writeoff_approval_above is ${threshold.toFixed(2)})`,
                    },
                ]);
            }
        });
    }
    async rebuildLines(tx, header, receiptDate, settings, party) {
        const draft = (0, receipt_draft_lines_1.rehydrateDraft)(header.avhDraftLines);
        const stored = await tx.accTenderDetail.findMany({
            where: {
                tdSrcDocId: header.avhVoucherId,
                tdSrcDocType: tender_detail_api_types_1.TenderSrcDocType.RECEIPT,
                tdIsDeleted: false,
            },
            orderBy: { tdRowNo: 'asc' },
        });
        const tenders = await (0, receipt_lines_1.normaliseTenders)(tx, {
            tenders: stored.map((row) => ({
                tdId: row.tdId,
                tdRowNo: row.tdRowNo,
                tdTenderId: row.tdTenderId,
                tdTenderTypeId: row.tdTenderTypeId,
                tdTenderLedgerId: row.tdTenderLedgerId,
                tdAmount: Number(row.tdAmount),
                tdReceivedAmt: Number(row.tdReceivedAmt),
                tdChangeAmt: Number(row.tdChangeAmt),
                tdMdrAmt: Number(row.tdMdrAmt),
                tdSurchargePerc: Number(row.tdSurchargePerc),
                tdSurchargeAmt: Number(row.tdSurchargeAmt),
                tdRefNo: row.tdRefNo,
                tdAuthCode: row.tdAuthCode,
                tdCardLast4: row.tdCardLast4,
                tdBankName: row.tdBankName,
                tdPayerVpa: row.tdPayerVpa,
                tdInstrumentDate: (0, receipt_utils_1.toDateString)(row.tdInstrumentDate),
                tdNotes: row.tdNotes,
                cheque: draft.cheques[row.tdRowNo],
            })),
            companyId: header.avhCompanyId,
            branchId: header.avhBranchId,
            receiptDate,
        });
        const roles = new Set(draft.otherLines.map((line) => line.role).filter((role) => role !== null));
        roles.add(receipt_enum_1.ReceiptLedgerRole.BANK_CHARGES);
        roles.add(receipt_enum_1.ReceiptLedgerRole.SURCHARGE_RECOVERED);
        roles.add(receipt_enum_1.ReceiptLedgerRole.DISCOUNT_ALLOWED);
        roles.add(receipt_enum_1.ReceiptLedgerRole.WRITE_OFF);
        roles.add(receipt_enum_1.ReceiptLedgerRole.ROUND_OFF);
        const roleLedgers = await (0, receipt_ledger_roles_1.requireReceiptRoleLedgers)(tx, [...roles], {
            companyId: header.avhCompanyId,
            branchId: header.avhBranchId,
        });
        const { lines } = await (0, receipt_lines_1.normaliseOtherLines)(tx, {
            lines: draft.otherLines.map((line) => ({
                role: line.role ?? undefined,
                ledgerId: line.role ? undefined : line.ledgerId,
                drCr: line.drCr,
                amount: line.amount,
                settlesBill: line.settlesBill,
                narration: line.narration,
            })),
            tenders,
            companyId: header.avhCompanyId,
            branchId: header.avhBranchId,
            party,
            partyId: header.avhPartyId,
            settings,
            ledgerForRole: (role) => {
                const resolved = (0, receipt_ledger_roles_1.ledgerForRole)(roleLedgers, role);
                return resolved ? { ledgerId: resolved.ledgerId, ledgerName: resolved.ledgerName } : null;
            },
        });
        return { tenders, otherLines: lines };
    }
    async planVouchers(tx, header, tenders, plan, actor) {
        const vouchers = [];
        const receiptNumber = header.avhVoucherRefno
            ? {
                voucherNo: header.avhVoucherNo,
                voucherSlno: header.avhVoucherSlno,
                voucherRefno: header.avhVoucherRefno,
            }
            : await this.receiptService.allocateNumber(tx, {
                companyId: header.avhCompanyId,
                branchId: header.avhBranchId,
                accYear: header.avhAccYear,
                voucherTypeId: header.avhVoucherTypeId,
                voucherDate: header.avhVoucherDate,
            });
        if (!header.avhVoucherRefno) {
            await tx.accVoucherHeader.update({
                where: {
                    avhVoucherId_avhAccYear: {
                        avhVoucherId: header.avhVoucherId,
                        avhAccYear: header.avhAccYear,
                    },
                },
                data: {
                    avhVoucherNo: receiptNumber.voucherNo,
                    avhVoucherSlno: receiptNumber.voucherSlno,
                    avhVoucherRefno: receiptNumber.voucherRefno,
                },
            });
        }
        const instantTotal = (0, receipt_utils_1.sum)(tenders.filter((tender) => !tender.isPdc).map((tender) => tender.amount));
        vouchers.push({
            key: allocation_engine_1.RECEIPT_VOUCHER_KEY,
            tenderRowNo: null,
            voucherDate: header.avhVoucherDate,
            accYear: header.avhAccYear,
            docAmount: instantTotal,
            voucherId: header.avhVoucherId,
            voucherNo: receiptNumber.voucherNo,
            voucherRefno: receiptNumber.voucherRefno,
        });
        for (const tender of tenders.filter((row) => row.isPdc)) {
            const voucherDate = tender.instrumentDate;
            const accYear = (0, receipt_guards_1.accYearOf)(voucherDate);
            await (0, receipt_guards_1.assertAccYearWritable)(tx, header.avhCompanyId, accYear, 'tenders.tdInstrumentDate');
            await (0, receipt_guards_1.assertVoucherPartitionExists)(tx, accYear, 'tenders.tdInstrumentDate');
            const number = await this.receiptService.allocateNumber(tx, {
                companyId: header.avhCompanyId,
                branchId: header.avhBranchId,
                accYear,
                voucherTypeId: header.avhVoucherTypeId,
                voucherDate,
            });
            const created = await tx.accVoucherHeader.create({
                data: {
                    avhCompanyId: header.avhCompanyId,
                    avhBranchId: header.avhBranchId,
                    avhTenantId: header.avhTenantId,
                    avhAccYear: accYear,
                    avhVoucherTypeId: header.avhVoucherTypeId,
                    avhVoucherNo: number.voucherNo,
                    avhVoucherSlno: number.voucherSlno,
                    avhVoucherRefno: number.voucherRefno,
                    avhVoucherDate: voucherDate,
                    avhPartyId: header.avhPartyId,
                    avhEmployeeId: header.avhEmployeeId,
                    avhDocAmount: tender.amount,
                    avhUsrRefno: header.avhUsrRefno,
                    avhRemarks: `Post-dated ${tender.tenderName} ${tender.refNo ?? ''} on receipt ` +
                        `${receiptNumber.voucherRefno}`.trim(),
                    avhAgainstVoucherId: header.avhVoucherId,
                    avhAgainstAccYear: header.avhAccYear,
                    avhDeviceType: header.avhDeviceType,
                    avhDeviceId: header.avhDeviceId,
                    avhSessionId: header.avhSessionId,
                    avhUserId: header.avhUserId,
                    avhVoucherStatus: receipt_enum_1.VoucherStatus.DRAFT,
                    avhCreatedBy: actor,
                },
                select: { avhVoucherId: true },
            });
            vouchers.push({
                key: (0, allocation_engine_1.pdcVoucherKey)(tender.rowNo),
                tenderRowNo: tender.rowNo,
                voucherDate,
                accYear,
                docAmount: tender.amount,
                voucherId: created.avhVoucherId,
                voucherNo: number.voucherNo,
                voucherRefno: number.voucherRefno,
            });
        }
        for (const key of plan.partyCreditByVoucher.keys()) {
            if (!vouchers.some((voucher) => voucher.key === key)) {
                (0, module_service_utils_1.throwAccountsBadRequest)('Allocation could not be completed', [
                    {
                        field: 'tenders',
                        code: acc_error_codes_1.ACC.INVALID,
                        message: `The allocation names a voucher "${key}" that has no instrument`,
                    },
                ]);
            }
        }
        return vouchers;
    }
    async writeRegisterRows(tx, params) {
        const written = new Map();
        for (const tender of params.tenders.filter((row) => row.isCheque)) {
            const voucher = tender.isPdc
                ? params.vouchers.get((0, allocation_engine_1.pdcVoucherKey)(tender.rowNo))
                : params.vouchers.get(allocation_engine_1.RECEIPT_VOUCHER_KEY);
            const created = await tx.accPdcRegister.create({
                data: {
                    apdCompanyId: params.header.avhCompanyId,
                    apdBranchId: params.header.avhBranchId,
                    apdTenantId: params.header.avhTenantId,
                    apdAccYear: voucher.accYear,
                    apdTraType: receipt_enum_1.PdcTraType.RECEIVED,
                    apdPartyId: params.party,
                    apdSalesmanId: params.header.avhEmployeeId[0] ?? null,
                    apdInstrumentType: receipt_enum_1.PdcInstrumentType.CHEQUE,
                    apdInstrumentNo: tender.refNo,
                    apdInstrumentDate: tender.instrumentDate,
                    apdAmount: tender.amount,
                    apdBankName: tender.bankName,
                    apdBankBranch: tender.cheque?.bankBranch ?? null,
                    apdIfsc: tender.cheque?.ifsc ?? null,
                    apdMicr: tender.cheque?.micr ?? null,
                    apdDrawerName: tender.cheque?.drawerName ?? null,
                    apdReceivedOn: params.receiptDate,
                    apdBankLedgerId: tender.cheque?.bankLedgerId ?? null,
                    apdPostingMode: params.postingMode,
                    apdVoucherId: voucher.voucherId,
                    apdVoucherAccYear: voucher.accYear,
                    apdStatus: receipt_enum_1.PdcStatus.HELD,
                    apdStatusOn: new Date(),
                    apdStatusBy: params.actor,
                    apdCreatedBy: params.actor,
                },
                select: { apdId: true, apdAccYear: true },
            });
            written.set(tender.rowNo, created);
        }
        return written;
    }
    async writeLegs(tx, params) {
        const { header, plan, vouchers } = params;
        for (const voucher of vouchers.values()) {
            const rows = [];
            let rowNo = 1;
            const push = (drCr, ledgerId, amount, role, remarks) => {
                if (amount.lessThanOrEqualTo(0)) {
                    return;
                }
                rows.push({
                    avVoucherId: voucher.voucherId,
                    avCompanyId: header.avhCompanyId,
                    avBranchId: header.avhBranchId,
                    avTenantId: header.avhTenantId,
                    avAccYear: voucher.accYear,
                    avVoucherTypeId: header.avhVoucherTypeId,
                    avVoucherNo: voucher.voucherNo,
                    avRowNo: rowNo++,
                    avVoucherDate: voucher.voucherDate,
                    avVoucherRefno: voucher.voucherRefno,
                    avDrCr: drCr,
                    avLedgerId: ledgerId,
                    avAmount: amount,
                    avRole: role,
                    avRemarks: remarks,
                    avSessionId: header.avhSessionId,
                    avUserId: header.avhUserId,
                    avCreatedBy: params.actor,
                });
            };
            const tendersHere = params.tenders.filter((tender) => voucher.tenderRowNo === null ? !tender.isPdc : tender.rowNo === voucher.tenderRowNo);
            for (const tender of tendersHere) {
                push(receipt_enum_1.DrCr.DR, tender.clearingLedgerId ?? tender.tenderLedgerId, tender.amount.minus(tender.mdrAmt), null, tender.refNo ? `${tender.tenderName} ${tender.refNo}` : tender.tenderName);
            }
            if (voucher.tenderRowNo === null) {
                for (const line of params.otherLines) {
                    push(line.drCr, line.ledgerId, line.amount, line.role, line.narration);
                }
                await this.pushReduction(tx, push, params, receipt_enum_1.ReceiptLedgerRole.DISCOUNT_ALLOWED, (bill) => bill.discount);
                await this.pushReduction(tx, push, params, receipt_enum_1.ReceiptLedgerRole.WRITE_OFF, (bill) => bill.writeoff);
                await this.pushReduction(tx, push, params, receipt_enum_1.ReceiptLedgerRole.ROUND_OFF, (bill) => bill.roundoff);
            }
            push(receipt_enum_1.DrCr.CR, header.avhPartyId, plan.partyCreditByVoucher.get(voucher.key) ?? receipt_utils_1.ZERO, null, null);
            if (rows.length > 0) {
                await tx.accVoucher.createMany({ data: rows });
            }
        }
    }
    async pushReduction(tx, push, params, role, pick) {
        const total = (0, receipt_utils_1.sum)(params.bills.map(pick));
        if (total.lessThanOrEqualTo(0)) {
            return;
        }
        const resolved = await (0, receipt_ledger_roles_1.requireReceiptRoleLedgers)(tx, [role], {
            companyId: params.header.avhCompanyId,
            branchId: params.header.avhBranchId,
        });
        const ledger = (0, receipt_ledger_roles_1.ledgerForRole)(resolved, role);
        push(receipt_enum_1.DrCr.DR, ledger.ledgerId, total, role, null);
    }
    async writeAdjustments(tx, params) {
        const { header, plan } = params;
        const ledgerByLineNo = new Map(params.otherLines.map((line) => [line.lineNo, line.ledgerId]));
        const rowNoByVoucher = new Map();
        const rows = plan.adjustments.map((adjustment) => {
            const voucher = params.vouchers.get(adjustment.voucherKey);
            const rowNo = (rowNoByVoucher.get(adjustment.voucherKey) ?? 0) + 1;
            rowNoByVoucher.set(adjustment.voucherKey, rowNo);
            const register = adjustment.tenderRowNo === null
                ? undefined
                : params.registerByTenderRow.get(adjustment.tenderRowNo);
            return {
                abjCompanyId: header.avhCompanyId,
                abjBranchId: header.avhBranchId,
                abjTenantId: header.avhTenantId,
                abjAccYear: voucher.accYear,
                abjBillId: adjustment.billId,
                abjBillAccYear: adjustment.billAccYear,
                abjPartyId: header.avhPartyId,
                abjRowNo: rowNo,
                abjAgainstBillId: adjustment.againstBill?.billId ?? null,
                abjAgainstBillAccYear: adjustment.againstBill?.billAccYear ?? null,
                abjVoucherId: voucher.voucherId,
                abjVoucherAccYear: voucher.accYear,
                abjAdjType: adjustment.adjType,
                abjAdjDate: adjustment.adjDate,
                abjDrCr: adjustment.drCr,
                abjAmount: adjustment.amount,
                abjSettlementMode: adjustment.settlementMode,
                abjSettlementLedgerId: adjustment.otherLineNo === null
                    ? null
                    : (ledgerByLineNo.get(adjustment.otherLineNo) ?? null),
                abjTenderId: adjustment.tenderRowNo === null
                    ? null
                    : (params.tenderIdByRow.get(adjustment.tenderRowNo) ?? null),
                abjTenderAccYear: adjustment.tenderRowNo === null ? null : header.avhAccYear,
                abjChequeId: register?.apdId ?? null,
                abjChequeAccYear: register?.apdAccYear ?? null,
                abjIsPostDated: adjustment.isPostDated,
                abjApprovedBy: adjustment.approvedBy,
                abjRemarks: adjustment.remarks,
                abjUserId: header.avhUserId,
                abjSessionId: header.avhSessionId,
                abjCreatedBy: params.actor,
            };
        });
        if (rows.length > 0) {
            await tx.accBillAdjustment.createMany({ data: rows });
        }
    }
    async writeAdvanceBills(tx, params) {
        for (const entry of params.plan.onAccount) {
            if (entry.amount.lessThanOrEqualTo(0)) {
                continue;
            }
            const voucher = params.vouchers.get(entry.voucherKey);
            await tx.accBillBalance.create({
                data: {
                    ablCompanyId: params.header.avhCompanyId,
                    ablBranchId: params.header.avhBranchId,
                    ablTenantId: params.header.avhTenantId,
                    ablAccYear: voucher.accYear,
                    ablPartyId: params.header.avhPartyId,
                    ablSalesmanId: params.header.avhEmployeeId[0] ?? null,
                    ablBillType: receipt_enum_1.BillType.ADVANCE,
                    ablSrcModule: receipt_enum_1.RECEIPT_SRC_MODULE,
                    ablSrcDocType: receipt_enum_1.ADVANCE_SRC_DOC_TYPE,
                    ablSrcDocId: voucher.voucherId,
                    ablSrcAccYear: voucher.accYear,
                    ablVoucherId: voucher.voucherId,
                    ablVoucherTypeId: params.header.avhVoucherTypeId,
                    ablVoucherNo: voucher.voucherNo,
                    ablVoucherDate: voucher.voucherDate,
                    ablVoucherRefno: voucher.voucherRefno,
                    ablDocRefno: voucher.voucherRefno,
                    ablDocDate: voucher.voucherDate,
                    ablDueDate: null,
                    ablDrCr: receipt_enum_1.DrCr.CR,
                    ablBillAmount: entry.amount,
                    ablNarration: `On account from receipt ${voucher.voucherRefno}`,
                    ablCreatedBy: params.actor,
                },
            });
        }
    }
    async linkInstruments(tx, params) {
        for (const tender of params.tenders) {
            const voucher = tender.isPdc
                ? params.vouchers.get((0, allocation_engine_1.pdcVoucherKey)(tender.rowNo))
                : params.vouchers.get(allocation_engine_1.RECEIPT_VOUCHER_KEY);
            const tenderId = params.tenderIdByRow.get(tender.rowNo);
            if (!tenderId) {
                continue;
            }
            await tx.accTenderDetail.update({
                where: { tdId_tdAccYear: { tdId: tenderId, tdAccYear: params.header.avhAccYear } },
                data: { tdVoucherId: voucher.voucherId },
            });
            const register = params.registerByTenderRow.get(tender.rowNo);
            if (register) {
                await tx.accPdcRegister.update({
                    where: { apdId_apdAccYear: { apdId: register.apdId, apdAccYear: register.apdAccYear } },
                    data: { apdTenderId: tenderId },
                });
            }
        }
    }
    async tenderIdsByRow(tx, voucherId) {
        const rows = await tx.accTenderDetail.findMany({
            where: { tdSrcDocId: voucherId, tdSrcDocType: tender_detail_api_types_1.TenderSrcDocType.RECEIPT, tdIsDeleted: false },
            select: { tdId: true, tdRowNo: true },
        });
        return new Map(rows.map((row) => [row.tdRowNo, row.tdId]));
    }
    async postHeaders(tx, params) {
        const now = new Date();
        const totalsByKey = new Map();
        for (const voucher of params.vouchers) {
            totalsByKey.set(voucher.key, await (0, voucher_totals_helper_1.deriveVoucherTotals)(tx, voucher.voucherId, voucher.accYear));
        }
        (0, document_lines_guard_1.assertDocumentHasLines)('receipt', params.vouchers[0]?.voucherRefno ?? params.header.avhVoucherRefno ?? null, params.vouchers.map((voucher) => ({ voucherRefno: voucher.voucherRefno, ...totalsByKey.get(voucher.key) })));
        for (const voucher of params.vouchers) {
            const totals = totalsByKey.get(voucher.key);
            if (!totals.difference.isZero()) {
                (0, module_service_utils_1.throwAccountsBadRequest)('The voucher does not balance', [
                    {
                        field: 'avhVoucherId',
                        code: vouchers_errors_1.VCH.UNBALANCED,
                        message: `${voucher.voucherRefno} is out by ${totals.difference.toFixed(2)} ` +
                            `(debit ${totals.totalDebit.toFixed(2)}, credit ${totals.totalCredit.toFixed(2)})`,
                    },
                ]);
            }
            const instrumentLedgers = new Set(params.tenders
                .filter((tender) => voucher.tenderRowNo === null ? !tender.isPdc : tender.rowNo === voucher.tenderRowNo)
                .map((tender) => tender.clearingLedgerId ?? tender.tenderLedgerId));
            await tx.accVoucherHeader.update({
                where: {
                    avhVoucherId_avhAccYear: {
                        avhVoucherId: voucher.voucherId,
                        avhAccYear: voucher.accYear,
                    },
                },
                data: {
                    avhDocAmount: voucher.docAmount,
                    avhAdjustAmount: params.plan.adjustAmountByVoucher.get(voucher.key) ?? receipt_utils_1.ZERO,
                    avhOppositeLedgerId: instrumentLedgers.size === 1 ? [...instrumentLedgers][0] : null,
                    avhRoundOff: receipt_utils_1.ZERO,
                    avhVoucherStatus: receipt_enum_1.VoucherStatus.POSTED,
                    avhStatusOn: now,
                    avhStatusBy: params.actor,
                    avhPostedOn: now,
                    avhDraftLines: client_1.Prisma.DbNull,
                    avhModifiedOn: now,
                    avhModifiedBy: params.actor,
                },
            });
        }
    }
    async postDatedHeldByBill(tx, bills) {
        if (bills.length === 0) {
            return new Map();
        }
        const rows = await tx.accBillAdjustment.findMany({
            where: {
                abjIsDeleted: false,
                abjIsPostDated: true,
                abjAdjDate: { gt: (0, receipt_utils_1.todayUtc)() },
                OR: bills.map((bill) => ({ abjBillId: bill.billId, abjBillAccYear: bill.accYear })),
            },
            select: { abjBillId: true, abjBillAccYear: true, abjAmount: true },
        });
        const held = new Map();
        for (const row of rows) {
            const key = `${row.abjBillId}|${row.abjBillAccYear}`;
            held.set(key, (held.get(key) ?? receipt_utils_1.ZERO).plus(row.abjAmount));
        }
        return held;
    }
};
exports.ReceiptPostingService = ReceiptPostingService;
exports.ReceiptPostingService = ReceiptPostingService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        receipt_service_1.ReceiptService,
        open_items_service_1.OpenItemsService,
        bill_balance_recompute_service_1.BillBalanceRecomputeService,
        till_session_service_1.TillSessionService])
], ReceiptPostingService);
function rethrowAllocationError(error) {
    if (error instanceof allocation_engine_1.AllocationError) {
        if (error.kind === 'CONFLICT') {
            (0, module_service_utils_1.throwAccountsConflict)(error.message, error.details);
        }
        (0, module_service_utils_1.throwAccountsBadRequest)(error.message, error.details);
    }
    return error;
}
function startOfDay(value) {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 0, 0, 0, 0));
}
//# sourceMappingURL=receipt-posting.service.js.map