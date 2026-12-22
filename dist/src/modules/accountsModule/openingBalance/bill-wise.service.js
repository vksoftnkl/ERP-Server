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
exports.BillWiseService = void 0;
const common_1 = require("@nestjs/common");
const books_reconcile_guard_1 = require("../reconcile/books-reconcile.guard");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const opening_balance_guards_1 = require("./opening-balance.guards");
const opening_balance_utils_1 = require("./opening-balance.utils");
const opening_balance_api_types_1 = require("./types/opening-balance-api.types");
const opening_balance_error_codes_1 = require("./types/opening-balance-error-codes");
const purchase_unknown_supplier_1 = require("../../purchase/common/purchase-unknown-supplier");
const txn_date_service_1 = require("../../txn-date/txn-date.service");
const txn_date_errors_1 = require("../../txn-date/txn-date.errors");
const opening_balance_rights_1 = require("./opening-balance.rights");
const BILL_SELECT = {
    ablId: true,
    ablDocRefno: true,
    ablDocDate: true,
    ablDueDate: true,
    ablCreditDays: true,
    ablGraceDays: true,
    ablDrCr: true,
    ablBillAmount: true,
    ablAllocAmount: true,
    ablDiscAmount: true,
    ablWriteoffAmount: true,
    ablPendingAmount: true,
    ablStatus: true,
    ablNarration: true,
};
let BillWiseService = class BillWiseService {
    prisma;
    requestContextService;
    txnDate;
    constructor(prisma, requestContextService, txnDate) {
        this.prisma = prisma;
        this.requestContextService = requestContextService;
        this.txnDate = txnDate;
    }
    async list(query) {
        const accYear = this.requireAccYear(query.accYear);
        const party = await this.requireParty(this.prisma, query.companyId, query.partyId);
        const opening = await this.findOpening(this.prisma, query.companyId, query.branchId, accYear, query.partyId);
        const bills = opening
            ? await this.prisma.accBillBalance.findMany({
                where: this.billScope(opening.opId, accYear),
                select: BILL_SELECT,
                orderBy: [{ ablDocDate: 'asc' }, { ablDocRefno: 'asc' }],
            })
            : [];
        return this.toPayload(query, party.ledName, opening, bills);
    }
    async save(dto) {
        const accYear = this.requireAccYear(dto.accYear);
        const replace = dto.replace ?? false;
        const actor = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
        return this.prisma.$transaction(async (tx) => {
            await (0, opening_balance_guards_1.assertAccYearWritable)(tx, dto.companyId, accYear, 'accYear');
            const current = await this.peekOpening(tx, dto, accYear);
            const storedBefore = current
                ? await tx.accBillBalance.findMany({ where: this.billScope(current.opId, accYear), select: BILL_SELECT })
                : [];
            const storedBeforeById = new Map(storedBefore.map((bill) => [bill.ablId, bill]));
            const sentIdSet = new Set(dto.bills.map((row) => row.ablId).filter((id) => !!id));
            await (0, opening_balance_rights_1.assertOpeningSaveRights)(tx, this.requestContextService.getUserId(), (0, opening_balance_rights_1.tallyEffect)(dto.bills.map((row) => (0, opening_balance_rights_1.openingBillEffect)(row, row.ablId ? storedBeforeById.get(row.ablId) : null)), replace ? storedBefore.filter((bill) => !sentIdSet.has(bill.ablId)).length : 0), 'opening bills');
            const { booksBegin, refusals } = await (0, opening_balance_guards_1.openingDateRefusals)(this.txnDate, tx, {
                companyId: dto.companyId, branchId: dto.branchId, accYear, field: 'accYear', userId: this.requestContextService.getUserId() ?? '',
            });
            const sentIds = dto.bills.map((row) => row.ablId).filter((id) => !!id);
            const frozenAsStored = new Set((sentIds.length > 0
                ? await tx.accBillBalance.findMany({ where: { ablId: { in: sentIds }, ablAccYear: accYear }, select: BILL_SELECT })
                : [])
                .filter((bill) => (0, opening_balance_utils_1.isBillFrozen)(bill))
                .map((bill) => `${bill.ablId}|${(0, opening_balance_utils_1.toDateString)(bill.ablDocDate)}`));
            dto.bills.forEach((row, index) => {
                if (row.ablId && frozenAsStored.has(`${row.ablId}|${row.ablDocDate}`)) {
                    return;
                }
                for (const r of this.txnDate.checkPartyDate({ docDate: booksBegin, partyDate: row.ablDocDate, field: `bills.${index}.ablDocDate`, label: 'bill date' })) {
                    refusals.push({ ...r, source: opening_balance_guards_1.OPENING_BILL_SOURCE });
                }
            });
            if (refusals.length > 0) {
                (0, txn_date_errors_1.throwTxnDate)(refusals);
            }
            await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(tx, [{ id: dto.partyId, field: 'partyId' }]);
            const party = await this.requireParty(tx, dto.companyId, dto.partyId);
            if (!party.ledIsBillByBill) {
                (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
                    {
                        field: 'partyId',
                        message: `"${party.ledName}" is not a bill-by-bill ledger — open it with a figure on the opening balances screen instead`,
                        code: opening_balance_error_codes_1.OpeningBalanceErrorCode.NOT_BILL_WISE,
                    },
                ]);
            }
            const opening = await this.resolveOpening(tx, dto, accYear, actor);
            const stored = current?.opId === opening.opId
                ? storedBefore
                : await tx.accBillBalance.findMany({
                    where: this.billScope(opening.opId, accYear),
                    select: BILL_SELECT,
                });
            const storedById = new Map(stored.map((bill) => [bill.ablId, bill]));
            this.assertBillsAreWritable(dto.bills, storedById);
            const now = new Date();
            const seen = new Set();
            let created = 0;
            let updated = 0;
            let frozenUnchanged = 0;
            let frozenWritten = 0;
            for (const [index, row] of dto.bills.entries()) {
                const existing = row.ablId ? (storedById.get(row.ablId) ?? null) : null;
                const unchanged = existing !== null && (0, opening_balance_rights_1.openingBillEffect)(row, existing) === 'SAME';
                if (existing && (0, opening_balance_utils_1.isBillFrozen)(existing)) {
                    if (!unchanged) {
                        await tx.accBillBalance.update({
                            where: { ablId_ablAccYear: { ablId: existing.ablId, ablAccYear: accYear } },
                            data: {
                                ablDueDate: row.ablDueDate === undefined ? undefined : this.toNullableDate(row.ablDueDate),
                                ablCreditDays: row.ablCreditDays ?? undefined,
                                ablGraceDays: row.ablGraceDays ?? undefined,
                                ablNarration: (0, module_service_utils_1.normalizeNullableString)(row.ablNarration),
                                ablModifiedOn: now,
                                ablModifiedBy: actor,
                            },
                        });
                        frozenWritten += 1;
                    }
                    seen.add(existing.ablId);
                    frozenUnchanged += 1;
                    continue;
                }
                if (existing && unchanged) {
                    seen.add(existing.ablId);
                    continue;
                }
                if (existing) {
                    await tx.accBillBalance.update({
                        where: { ablId_ablAccYear: { ablId: existing.ablId, ablAccYear: accYear } },
                        data: {
                            ablDocRefno: row.ablDocRefno.trim(),
                            ablDocDate: (0, opening_balance_utils_1.toDateOnly)(row.ablDocDate),
                            ablDueDate: this.toNullableDate(row.ablDueDate),
                            ablCreditDays: row.ablCreditDays ?? 0,
                            ablGraceDays: row.ablGraceDays ?? 0,
                            ablDrCr: row.ablDrCr,
                            ablBillAmount: (0, opening_balance_utils_1.money)(row.ablBillAmount),
                            ablNarration: (0, module_service_utils_1.normalizeNullableString)(row.ablNarration),
                            ablModifiedOn: now,
                            ablModifiedBy: actor,
                        },
                    });
                    seen.add(existing.ablId);
                    updated += 1;
                    continue;
                }
                const inserted = await this.insertBill(tx, index, {
                    data: {
                        ablCompanyId: dto.companyId,
                        ablBranchId: dto.branchId,
                        ablTenantId: dto.tenantId ?? null,
                        ablAccYear: accYear,
                        ablPartyId: dto.partyId,
                        ablBillType: opening_balance_api_types_1.OPENING_BILL_TYPE,
                        ablVoucherId: null,
                        ablVoucherTypeId: null,
                        ablSrcModule: opening_balance_api_types_1.OPENING_SRC_MODULE,
                        ablSrcDocType: opening_balance_api_types_1.OPENING_SRC_DOC_TYPE,
                        ablSrcDocId: opening.opId,
                        ablSrcAccYear: accYear,
                        ablParentBillId: null,
                        ablParentAccYear: null,
                        ablDocRefno: row.ablDocRefno.trim(),
                        ablDocDate: (0, opening_balance_utils_1.toDateOnly)(row.ablDocDate),
                        ablDueDate: this.toNullableDate(row.ablDueDate),
                        ablCreditDays: row.ablCreditDays ?? 0,
                        ablGraceDays: row.ablGraceDays ?? 0,
                        ablDrCr: row.ablDrCr,
                        ablBillAmount: (0, opening_balance_utils_1.money)(row.ablBillAmount),
                        ablNarration: (0, module_service_utils_1.normalizeNullableString)(row.ablNarration) ?? null,
                        ablCreatedOn: now,
                        ablCreatedBy: actor,
                    },
                    select: { ablId: true },
                });
                seen.add(inserted.ablId);
                created += 1;
            }
            const deleted = replace
                ? await this.deleteAbsentBills(tx, stored, seen, accYear, actor, now)
                : 0;
            const after = await tx.accBillBalance.findMany({
                where: this.billScope(opening.opId, accYear),
                select: BILL_SELECT,
                orderBy: [{ ablDocDate: 'asc' }, { ablDocRefno: 'asc' }],
            });
            const wroteBills = created > 0 || updated > 0 || deleted > 0 || frozenWritten > 0 || opening.created;
            const tiedBefore = current !== null && current.opId === opening.opId && this.tiesToBills(current, storedBefore);
            let staledAccYears = [];
            if (wroteBills || !tiedBefore) {
                await this.syncOpeningFromBills(tx, opening.opId, accYear, after, actor, now);
                staledAccYears = await (0, opening_balance_guards_1.staleLaterYears)(tx, {
                    companyId: dto.companyId,
                    branchId: dto.branchId,
                    accYear,
                    reason: opening_balance_api_types_1.OpeningStaleReason.SOURCE_OPENING_EDITED,
                    refId: opening.opId,
                });
            }
            await (0, books_reconcile_guard_1.assertBooksReconcile)(tx, {
                companyId: dto.companyId,
                accYear,
                ledgerIds: [dto.partyId],
            });
            const refreshed = await tx.accOpeningBalance.findFirst({
                where: { opId: opening.opId, opAccYear: accYear },
                select: { opId: true, opAmount: true, opDrCr: true, opIsDeleted: true },
            });
            return {
                ...this.toPayload({ ...dto, accYear }, party.ledName, refreshed && !refreshed.opIsDeleted ? refreshed : null, after),
                created,
                updated,
                deleted,
                frozenUnchanged,
                staledAccYears,
            };
        });
    }
    async syncOpeningFromBills(client, opId, accYear, bills, actor, now) {
        let signed = opening_balance_utils_1.ZERO;
        for (const bill of bills) {
            signed = signed.plus((0, opening_balance_utils_1.signedBill)(bill.ablBillAmount, bill.ablDrCr));
        }
        const total = (0, opening_balance_utils_1.money)(signed);
        if (total.isZero()) {
            await client.accOpeningBalance.update({
                where: { opId_opAccYear: { opId, opAccYear: accYear } },
                data: { opIsDeleted: true, opModifiedAt: now, opModifiedBy: actor },
            });
            return;
        }
        const split = (0, opening_balance_utils_1.splitSigned)(total);
        await client.accOpeningBalance.update({
            where: { opId_opAccYear: { opId, opAccYear: accYear } },
            data: {
                opAmount: split.amount,
                opDrCr: split.drCr,
                opIsDeleted: false,
                opModifiedAt: now,
                opModifiedBy: actor,
            },
        });
    }
    async resolveOpening(client, dto, accYear, actor) {
        if (dto.opId) {
            const named = await client.accOpeningBalance.findFirst({
                where: { opId: dto.opId, opAccYear: accYear, opIsDeleted: false },
                select: { opId: true, opCompanyId: true, opBranchId: true, opLedgerId: true },
            });
            if (!named ||
                named.opCompanyId !== dto.companyId ||
                named.opLedgerId !== dto.partyId ||
                named.opBranchId !== dto.branchId) {
                (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
                    {
                        field: 'opId',
                        message: `opId ${dto.opId} is not this party's opening for ${accYear} at this branch`,
                        code: opening_balance_error_codes_1.OpeningBalanceErrorCode.OPENING_MISMATCH,
                    },
                ]);
            }
            return { opId: named.opId, created: false };
        }
        const existing = await this.findOpening(client, dto.companyId, dto.branchId, accYear, dto.partyId);
        if (existing) {
            return { opId: existing.opId, created: false };
        }
        const created = await client.accOpeningBalance.create({
            data: {
                opCompanyId: dto.companyId,
                opBranchId: dto.branchId,
                opAccYear: accYear,
                opTenantId: dto.tenantId ?? null,
                opLedgerId: dto.partyId,
                opAmount: new client_1.Prisma.Decimal(0),
                opDrCr: opening_balance_api_types_1.OpeningDrCr.DEBIT,
                opSource: opening_balance_api_types_1.OpeningSource.MANUAL,
                opCreatedAt: new Date(),
                opCreatedBy: actor,
            },
            select: { opId: true },
        });
        return { opId: created.opId, created: true };
    }
    async peekOpening(client, dto, accYear) {
        if (!dto.opId) {
            return this.findOpening(client, dto.companyId, dto.branchId, accYear, dto.partyId);
        }
        const named = await client.accOpeningBalance.findFirst({
            where: { opId: dto.opId, opAccYear: accYear, opIsDeleted: false },
            select: { opId: true, opCompanyId: true, opBranchId: true, opLedgerId: true, opAmount: true, opDrCr: true },
        });
        if (!named ||
            named.opCompanyId !== dto.companyId ||
            named.opLedgerId !== dto.partyId ||
            named.opBranchId !== dto.branchId) {
            return null;
        }
        return { opId: named.opId, opAmount: named.opAmount, opDrCr: named.opDrCr };
    }
    tiesToBills(opening, bills) {
        let signed = opening_balance_utils_1.ZERO;
        for (const bill of bills) {
            signed = signed.plus((0, opening_balance_utils_1.signedBill)(bill.ablBillAmount, bill.ablDrCr));
        }
        const total = (0, opening_balance_utils_1.money)(signed);
        return !total.isZero() && total.equals((0, opening_balance_utils_1.money)((0, opening_balance_utils_1.signedOpening)(opening.opAmount, opening.opDrCr)));
    }
    findOpening(client, companyId, branchId, accYear, partyId) {
        return client.accOpeningBalance.findFirst({
            where: {
                opCompanyId: companyId,
                opBranchId: branchId,
                opAccYear: accYear,
                opLedgerId: partyId,
                opIsDeleted: false,
            },
            select: { opId: true, opAmount: true, opDrCr: true },
        });
    }
    billScope(opId, accYear) {
        return {
            ablSrcDocType: opening_balance_api_types_1.OPENING_SRC_DOC_TYPE,
            ablSrcDocId: opId,
            ablAccYear: accYear,
            ablIsDeleted: false,
        };
    }
    assertBillsAreWritable(rows, storedById) {
        const errors = [];
        const seenRefnos = new Map();
        for (const [index, row] of rows.entries()) {
            const refno = row.ablDocRefno.trim();
            if (refno.length === 0) {
                errors.push({
                    field: `bills.${index}.ablDocRefno`,
                    message: 'A bill reference is required — it is the original invoice number',
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_REF_REQUIRED,
                });
            }
            const firstIndex = seenRefnos.get(refno.toUpperCase());
            if (firstIndex !== undefined) {
                errors.push({
                    field: `bills.${index}.ablDocRefno`,
                    message: `"${refno}" appears twice in this breakup (rows ${firstIndex} and ${index}) — one bill per reference per year`,
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_REF_REPEATED,
                });
            }
            else {
                seenRefnos.set(refno.toUpperCase(), index);
            }
            if (!(row.ablBillAmount > 0)) {
                errors.push({
                    field: `bills.${index}.ablBillAmount`,
                    message: 'A bill amount must be greater than zero — put the side in ablDrCr',
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_AMOUNT_NOT_POSITIVE,
                });
            }
            if (row.ablDueDate && row.ablDueDate < row.ablDocDate) {
                errors.push({
                    field: `bills.${index}.ablDueDate`,
                    message: `Due date ${row.ablDueDate} is before the bill date ${row.ablDocDate}`,
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_DUE_BEFORE_DATE,
                });
            }
            if (!row.ablId) {
                continue;
            }
            const existing = storedById.get(row.ablId);
            if (!existing) {
                errors.push({
                    field: `bills.${index}.ablId`,
                    message: `Bill ${row.ablId} is not an opening bill of this party for this year`,
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_NOT_FOUND,
                });
                continue;
            }
            if (!(0, opening_balance_utils_1.isBillFrozen)(existing)) {
                continue;
            }
            const settled = (0, opening_balance_utils_1.settledTotal)(existing);
            const amountChanged = !(0, opening_balance_utils_1.money)(row.ablBillAmount).equals((0, opening_balance_utils_1.money)(existing.ablBillAmount));
            const sideChanged = row.ablDrCr !== existing.ablDrCr;
            const refnoChanged = refno !== existing.ablDocRefno;
            const dateChanged = row.ablDocDate !== (0, opening_balance_utils_1.toDateString)(existing.ablDocDate);
            if (amountChanged || sideChanged || refnoChanged || dateChanged) {
                errors.push({
                    field: `bills.${index}.ablBillAmount`,
                    message: `"${existing.ablDocRefno}" has ${settled.toFixed(2)} settled against it, so its amount, side, ` +
                        'reference and date are fixed. Either add a correcting opening bill for the difference, ' +
                        'or reverse the allocation in the receipt screen first and then edit this one.',
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_SETTLED_EDIT,
                });
            }
        }
        if (errors.length > 0) {
            (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', errors);
        }
    }
    async insertBill(client, index, args) {
        try {
            return await client.accBillBalance.create(args);
        }
        catch (error) {
            if ((0, module_service_utils_1.isUniqueConstraintError)(error)) {
                (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
                    {
                        field: `bills.${index}.ablDocRefno`,
                        message: `"${args.data.ablDocRefno}" is already an opening bill of this party for this year. ` +
                            'Send its ablId to update it, or use a different reference.',
                        code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_REF_EXISTS,
                    },
                ]);
            }
            throw error;
        }
    }
    async deleteAbsentBills(client, stored, seen, accYear, actor, now) {
        const absent = stored.filter((bill) => !seen.has(bill.ablId));
        const frozen = absent.filter((bill) => (0, opening_balance_utils_1.isBillFrozen)(bill));
        if (frozen.length > 0) {
            (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', frozen.map((bill) => ({
                field: 'bills',
                message: `"${bill.ablDocRefno}" has ${(0, opening_balance_utils_1.settledTotal)(bill).toFixed(2)} settled against it and cannot be ` +
                    'removed from the breakup. Reverse the allocation in the receipt screen first.',
                code: opening_balance_error_codes_1.OpeningBalanceErrorCode.BILL_SETTLED_REMOVE,
            })));
        }
        const deletable = absent.map((bill) => bill.ablId);
        if (deletable.length === 0) {
            return 0;
        }
        await client.accBillBalance.updateMany({
            where: { ablId: { in: deletable }, ablAccYear: accYear },
            data: { ablIsDeleted: true, ablModifiedOn: now, ablModifiedBy: actor },
        });
        return deletable.length;
    }
    async requireParty(client, companyId, partyId) {
        const ledgers = await (0, opening_balance_guards_1.loadVisibleLedgers)(client, companyId);
        const party = ledgers.get(partyId);
        if (!party) {
            (0, module_service_utils_1.throwAccountsNotFound)('Party not found', 'partyId', `Ledger ${partyId} does not exist or does not belong to this company`, opening_balance_error_codes_1.OpeningBalanceErrorCode.PARTY_NOT_FOUND);
        }
        return { ledName: party.ledName, ledIsBillByBill: party.ledIsBillByBill };
    }
    toPayload(scope, partyName, opening, bills) {
        let signed = opening_balance_utils_1.ZERO;
        for (const bill of bills) {
            signed = signed.plus((0, opening_balance_utils_1.signedBill)(bill.ablBillAmount, bill.ablDrCr));
        }
        const billTotal = (0, opening_balance_utils_1.money)(signed);
        const billSplit = billTotal.isZero() ? null : (0, opening_balance_utils_1.splitSigned)(billTotal);
        const openingSigned = opening ? (0, opening_balance_utils_1.money)((0, opening_balance_utils_1.signedOpening)(opening.opAmount, opening.opDrCr)) : opening_balance_utils_1.ZERO;
        return {
            companyId: scope.companyId,
            branchId: scope.branchId,
            accYear: scope.accYear,
            partyId: scope.partyId,
            partyName,
            opId: opening?.opId ?? null,
            bills: bills.map((bill) => this.toBillRow(bill)),
            billTotalAmount: (0, opening_balance_utils_1.toAmount)(billSplit?.amount ?? opening_balance_utils_1.ZERO),
            billTotalDrCr: billSplit?.drCr ?? null,
            openingAmount: (0, opening_balance_utils_1.toAmount)(opening?.opAmount ?? opening_balance_utils_1.ZERO),
            openingDrCr: opening?.opDrCr ?? null,
            isTied: billTotal.equals(openingSigned),
        };
    }
    toBillRow(bill) {
        return {
            ablId: bill.ablId,
            ablDocRefno: bill.ablDocRefno,
            ablDocDate: (0, opening_balance_utils_1.toDateString)(bill.ablDocDate) ?? '',
            ablDueDate: (0, opening_balance_utils_1.toDateString)(bill.ablDueDate),
            ablCreditDays: bill.ablCreditDays,
            ablGraceDays: bill.ablGraceDays,
            ablDrCr: bill.ablDrCr,
            ablBillAmount: (0, opening_balance_utils_1.toAmount)(bill.ablBillAmount),
            ablAllocAmount: (0, opening_balance_utils_1.toAmount)(bill.ablAllocAmount),
            ablDiscAmount: (0, opening_balance_utils_1.toAmount)(bill.ablDiscAmount),
            ablWriteoffAmount: (0, opening_balance_utils_1.toAmount)(bill.ablWriteoffAmount),
            ablPendingAmount: (0, opening_balance_utils_1.toAmount)(bill.ablPendingAmount),
            ablStatus: bill.ablStatus,
            ablNarration: bill.ablNarration,
            isFrozen: (0, opening_balance_utils_1.isBillFrozen)(bill),
        };
    }
    toNullableDate(value) {
        return value ? (0, opening_balance_utils_1.toDateOnly)(value) : null;
    }
    requireAccYear(accYear) {
        const trimmed = accYear.trim();
        if (!(0, opening_balance_utils_1.isValidAccYear)(trimmed)) {
            (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
                {
                    field: 'accYear',
                    message: `"${accYear}" is not an accounting year — expected YYYY-YYYY with the second half one greater than the first`,
                    code: opening_balance_error_codes_1.OpeningBalanceErrorCode.ACC_YEAR_INVALID,
                },
            ]);
        }
        return trimmed;
    }
};
exports.BillWiseService = BillWiseService;
exports.BillWiseService = BillWiseService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        txn_date_service_1.TxnDateService])
], BillWiseService);
//# sourceMappingURL=bill-wise.service.js.map