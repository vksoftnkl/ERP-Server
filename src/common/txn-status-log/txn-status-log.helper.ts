import { Prisma, TxnStatusLog } from '@prisma/client';
import { DEFAULT_ACTOR } from '../utils/module-shared.utils';
/// Appends one row to public.txn_status_log — the append-only status trail every
/// transactional document (quotation, order, challan, bill, return, voucher)
/// shares. A row is written once and never edited: correcting history means
/// appending another row, which is why there is no update/delete counterpart
/// here.
///
/// The table is LIST-partitioned by tsl_acc_year, so `accYear` must be the
/// SOURCE DOCUMENT's year and its partition must exist — a fiscal year that
/// never had public.ensure_acc_year_partitions('YYYY-YYYY') run against it fails
/// every insert with "no partition of relation \"txn_status_log\" found for
/// row".
///
/// Everything here is written inside the CALLER'S transaction, so a status step
/// commits with the document write that caused it: a bill that says CANCELLED
/// with no row saying who cancelled it is exactly what this prevents.
// ck_tsl_src_module. Same vocabulary as accounts.acc_tender_detail's
// ck_td_src_module and public.txn_hold's ck_txh_src_module.
export enum TxnStatusSrcModule {
  SALES = 'SALES',
  PURCHASE = 'PURCHASE',
  INVENTORY = 'INVENTORY',
  ACCOUNTS = 'ACCOUNTS',
  POS = 'POS',
  SERVICE = 'SERVICE',
  OTHER = 'OTHER',
}
// ck_tsl_src_doc_type. 'OTHER' is a legitimate member, so a new document type
// never forces an ALTER on the table.
export enum TxnStatusDocType {
  QUOTATION = 'QUOTATION',
  SALES_ORDER = 'SALES_ORDER',
  DELIVERY_CHALLAN = 'DELIVERY_CHALLAN',
  DC_RETURN = 'DC_RETURN',
  SALE_BILL = 'SALE_BILL',
  SALE_RETURN = 'SALE_RETURN',
  PURCHASE_ORDER = 'PURCHASE_ORDER',
  PURCHASE_BILL = 'PURCHASE_BILL',
  PURCHASE_RETURN = 'PURCHASE_RETURN',
  GRN = 'GRN',
  SHORTAGE_RECEIPT = 'SHORTAGE_RECEIPT',
  CLAIM_SETTLEMENT = 'CLAIM_SETTLEMENT',
  STOCK_TRANSFER = 'STOCK_TRANSFER',
  // The adjustment family (ADJUSTMENT, ISSUE, DAMAGE, EXPIRY_WRITEOFF, re-lot,
  // move). Openings and counts used to file here too, until notes 80 C gave
  // them their own values (20261002160000): a report filtering the trail by
  // doc type could not tell an opening from an adjustment.
  STOCK_ADJUSTMENT = 'STOCK_ADJUSTMENT',
  OPENING_STOCK = 'OPENING_STOCK',
  PHYSICAL_STOCK = 'PHYSICAL_STOCK',
  RECEIPT = 'RECEIPT',
  PAYMENT = 'PAYMENT',
  JOURNAL = 'JOURNAL',
  // 20261008160000: the expense voucher (ExpV, /expenses/*).
  EXPENSE = 'EXPENSE',
  // 20260928100000: the two cheque registers used to file as OTHER, which a
  // day-end "what is still unposted" query cannot tell from anything else.
  CHEQUE_RECEIVED = 'CHEQUE_RECEIVED',
  CHEQUE_ISSUED = 'CHEQUE_ISSUED',
  // Notes 90 (20261005140000): a temporary credit's own life — created with
  // the bill, moved by every receipt (PARTIAL / SETTLED / REOPENED /
  // WRITTEN_OFF), cancelled with the bill or a voided tender. Keyed by atc_id.
  TEMP_CREDIT = 'TEMP_CREDIT',
  // Delivery tracking (20261117100000, ck_tsl_src_doc_type): the Delivery
  // Note / gate pass (menu 305) — CREATED, POSTED, GOODS_BACK, CANCELLED.
  DELIVERY_NOTE = 'DELIVERY_NOTE',
  // Sticker printing S-P1 (20261126100000, ck_tsl_src_doc_type): a sticker job
  // (inventory.label_job, menu 32) — SENT, then PRINTED or PRINT_FAILED.
  LABEL_JOB = 'LABEL_JOB',
  // Kit phase 1 B1 (20261130100000, ck_tsl_src_doc_type): a Stock Conversion Make / Break
  // (stock.stock_conversion, menu 43) — CREATED, POSTED, CANCELLED; module INVENTORY.
  STOCK_CONVERSION = 'STOCK_CONVERSION',
  // Vehicle Load (menu 336), phase 8 of the e-invoice plan: 20261231141000 opened the CHECK for it.
  VEHICLE_LOAD = 'VEHICLE_LOAD',
  OTHER = 'OTHER',
}
// tsl_event has no value CHECK of its own — ck_tsl_event_shape only demands a
// non-blank upper-case token — so this is the APPLICATION's vocabulary, kept in
// one place so every module's trail reads the same way.
export enum TxnStatusEvent {
  // First row of a document's trail; tslToStatus says what it was created as.
  CREATED = 'CREATED',
  SUBMITTED = 'SUBMITTED',
  // Issued to the party (a quotation mailed out, an order acknowledged).
  SENT = 'SENT',
  APPROVED = 'APPROVED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  // Ran out of validity on its own — nobody did this to it.
  EXPIRED = 'EXPIRED',
  // Became the next document in the chain (quotation → order → bill).
  CONVERTED = 'CONVERTED',
  // Put into the books (a voucher now stands behind the document).
  POSTED = 'POSTED',
  // Taken back out of them, the document itself staying alive.
  UNPOSTED = 'UNPOSTED',
  // Restated in place: the document was POSTED, its money was unwound and
  // re-applied from a new payload, and it is POSTED again — same id, same
  // number, one higher revision. Distinct from CANCELLED (which unmakes the
  // document and leaves a reversal voucher) and from UNPOSTED (which takes it
  // out of the books and leaves it out). The trail reads POSTED -> AMENDED ->
  // POSTED, because both halves really happened and a single row would hide
  // the fact that the old money left before the new money arrived.
  AMENDED = 'AMENDED',
  CANCELLED = 'CANCELLED',
  CLOSED = 'CLOSED',
  REOPENED = 'REOPENED',
  // Soft-deleted. Distinct from CANCELLED, which is a status the document
  // itself carries: this one is for documents whose delete leaves their status
  // column alone, so the trail says the row left play without claiming it says
  // something it does not.
  DELETED = 'DELETED',
  // A status move none of the above names.
  STATUS_CHANGED = 'STATUS_CHANGED',
  // Notes 90 — the temporary credit's settlement steps.
  PARTIAL = 'PARTIAL',
  SETTLED = 'SETTLED',
  WRITTEN_OFF = 'WRITTEN_OFF',
  // Purchase R19 — a bill's payment hold: put on, released, paid over it with the right.
  HOLD = 'HOLD',
  RELEASED = 'RELEASED',
  HOLD_OVERRIDE = 'HOLD_OVERRIDE',
  // Purchase — Post went past WARN items that need a right (overrideWarnings + Override on menu 24); remarks list what.
  WARN_OVERRIDE = 'WARN_OVERRIDE',
  // Sales Order Management (menu 299). An order's delivery hold put on / taken
  // off (from = to = the order's status, remarks = the reason). Named apart
  // from HOLD / RELEASED, which are a purchase bill's payment hold, and from
  // txn_hold, which parks a draft.
  DELIVERY_HOLD = 'DELIVERY_HOLD',
  DELIVERY_RELEASED = 'DELIVERY_RELEASED',
  // The order's so_priority moved (Quick delivery on / off). Not a status.
  PRIORITY_CHANGED = 'PRIORITY_CHANGED',
  // Orders merged on the desk: on each old order ("Merged into …") and on the
  // new one ("Made from …").
  MERGED = 'MERGED',
  // Delivery tracking: goods refused at the door came back on a posted
  // Delivery Note (the note stays POSTED; remarks = the reason).
  GOODS_BACK = 'GOODS_BACK',
  // Delivery tracking: a posted bill's Pickup ↔ Dispatch switch
  // (/deliveries/mode; from / to = the modes, remarks = the reason).
  DELIVERY_MODE = 'DELIVERY_MODE',
  // WhatsApp (plan whatsapp-plan-v1 §5.2 step 9): a bill / order / receipt was
  // sent (or failed to send) on WhatsApp. from = to = the document's status,
  // unchanged; tsl_notify_channel WHATSAPP, tsl_notify_ref = the wa_message_log
  // wml_id.
  WHATSAPP_SENT = 'WHATSAPP_SENT',
  WHATSAPP_FAILED = 'WHATSAPP_FAILED',
  // Sticker printing S-P1: the counter that printed a sticker job reports what
  // its printer did with it (seq 2 after SENT). to = PRINTED / FAILED,
  // remarks = the printer's message on a failure.
  PRINTED = 'PRINTED',
  PRINT_FAILED = 'PRINT_FAILED',
  // Change Selling Price P2 (plan 2026-11-24 §5): a save on menu 30 from a posted purchase
  // bill's view (POST /stock/price-bulk fromPurchase). from = to = POSTED; remarks = how many
  // price lines were saved. The bill reads its review state from this trail.
  PRICES_REVIEWED = 'PRICES_REVIEWED',
  // Pending GRNs (plan 2026-12-02 §4.3 S-D): a GRN posted under the placeholder supplier ("SUPPLIER NOT KNOWN") was
  // re-pointed to the real supplier by the post of the bill that took it. from = to = POSTED; remarks =
  // "SUPPLIER NOT KNOWN → {supplier} by bill {PUR refno}". A later cancel of that bill does not undo it.
  SUPPLIER_SET = 'SUPPLIER_SET',
  // E-invoice and e-way bill (plan-einvoice-ewaybill-2026-12-31 E5), on the trail of the bill, return, challan
  // or voucher itself. from = to = the document's own status; remarks = the number, or the reason.
  EINV_MADE = 'EINV_MADE',
  EINV_FAILED = 'EINV_FAILED',
  EINV_BY_HAND = 'EINV_BY_HAND',
  EINV_CANCELED = 'EINV_CANCELED',
  EINV_LEFT_OUT = 'EINV_LEFT_OUT',
  EINV_PUT_BACK = 'EINV_PUT_BACK',
  EWB_MADE = 'EWB_MADE',
  EWB_FAILED = 'EWB_FAILED',
  EWB_BY_HAND = 'EWB_BY_HAND',
  EWB_CANCELED = 'EWB_CANCELED',
  EWB_LEFT_OUT = 'EWB_LEFT_OUT',
  EWB_PUT_BACK = 'EWB_PUT_BACK',
}
// ck_tsl_notify_channel.
export enum TxnStatusNotifyChannel {
  SMS = 'SMS',
  WHATSAPP = 'WHATSAPP',
  EMAIL = 'EMAIL',
  NONE = 'NONE',
}
// ck_tsl_reason_required: these three must say why. A caller that leaves the
// remark blank gets REASON_FALLBACK rather than a 23514 that would roll back the
// document write itself — the step is worth recording even when the screen
// failed to collect a reason.
const REASON_REQUIRED_EVENTS: readonly string[] = [
  TxnStatusEvent.CANCELLED,
  TxnStatusEvent.CLOSED,
  TxnStatusEvent.REJECTED,
];
const REASON_FALLBACK = 'No reason recorded';
// Column widths, so an over-long value is trimmed here instead of coming back as
// a 22001 from Postgres.
const EVENT_MAX_LENGTH = 30;
const STATUS_MAX_LENGTH = 20;
const DOC_REFNO_MAX_LENGTH = 100;
const REMARKS_MAX_LENGTH = 500;
const CREATED_BY_MAX_LENGTH = 50;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface TxnStatusLogEntry {
  companyId: string;
  branchId: string;
  tenantId?: string | null;
  // The SOURCE DOCUMENT's accounting year — the partition key.
  accYear: string;
  srcModule: TxnStatusSrcModule;
  srcDocType: TxnStatusDocType;
  srcDocId: string;
  // Snapshot of the document's printable number, so a trail reads on its own.
  srcDocRefno?: string | null;
  event: TxnStatusEvent;
  // NULL on the first row of a document's trail.
  fromStatus?: string | null;
  toStatus: string;
  // Defaults to now(). Pass the caller's timestamp so every row written by one
  // save carries the same instant.
  changedOn?: Date;
  // tsl_changed_by is a uuid column while most sb_*/sq_* created_by columns are
  // free text, so a non-uuid actor is recorded as DEFAULT_ACTOR here and kept
  // verbatim in tsl_created_by (VarChar(50)).
  changedBy: string;
  remarks?: string | null;
  // Either a fixed.device_master uuid or a dev_device_uid — sale_bill.sb_device_id
  // and friends hold the CODE, not the id. Resolved to the master's uuid, and
  // left NULL when it matches no device, because tsl_device_id carries an FK.
  deviceId?: string | null;
  sessionId?: string | null;
  notifyChannel?: TxnStatusNotifyChannel | null;
  notifiedOn?: Date | null;
  notifyRef?: string | null;
}

/// The actor a status step is filed under (notes 80 A). tsl_changed_by is a
/// uuid, but some sales paths carry the client's login NAME as their actor —
/// sb_created_by / sq_created_by are text and store the name the client sent —
/// and appendTxnStatusLog files a non-uuid as DEFAULT_ACTOR, which lost the
/// user on every bill's and quotation's CREATED step. A uuid actor is kept; a
/// name gives way to the request's user id when there is one.
export function statusActorOf(actor: string, requestUserId: string | null | undefined): string {
  return UUID_PATTERN.test(actor) || !requestUserId ? actor : requestUserId;
}

export async function appendTxnStatusLog(
  tx: Prisma.TransactionClient,
  entry: TxnStatusLogEntry,
): Promise<TxnStatusLog> {
  const changedOn = entry.changedOn ?? new Date();
  const event = normalizeToken(entry.event, EVENT_MAX_LENGTH);
  const remarks = resolveRemarks(event, entry.remarks);
  const [seqNo, deviceId] = await Promise.all([
    nextSeqNo(tx, entry.srcDocType, entry.srcDocId, entry.accYear),
    resolveDeviceId(tx, entry.deviceId),
  ]);
  return tx.txnStatusLog.create({
    data: {
      tslCompanyId: entry.companyId,
      tslBranchId: entry.branchId,
      tslTenantId: entry.tenantId ?? null,
      tslAccYear: entry.accYear,
      tslSrcModule: entry.srcModule,
      tslSrcDocType: entry.srcDocType,
      tslSrcDocId: entry.srcDocId,
      tslSrcDocRefno: truncate(entry.srcDocRefno, DOC_REFNO_MAX_LENGTH),
      tslSeqNo: seqNo,
      tslEvent: event,
      // ck_tsl_from_status_shape allows NULL but not a blank string.
      tslFromStatus: entry.fromStatus ? normalizeToken(entry.fromStatus, STATUS_MAX_LENGTH) : null,
      tslToStatus: normalizeToken(entry.toStatus, STATUS_MAX_LENGTH),
      tslChangedOn: changedOn,
      tslChangedBy: UUID_PATTERN.test(entry.changedBy) ? entry.changedBy : DEFAULT_ACTOR,
      tslRemarks: remarks,
      tslDeviceId: deviceId,
      tslSessionId: entry.sessionId && UUID_PATTERN.test(entry.sessionId) ? entry.sessionId : null,
      tslNotifyChannel: entry.notifyChannel ?? null,
      // ck_tsl_notified: a notification timestamp needs a channel to belong to.
      tslNotifiedOn: entry.notifyChannel ? (entry.notifiedOn ?? null) : null,
      tslNotifyRef: truncate(entry.notifyRef, DOC_REFNO_MAX_LENGTH),
      tslCreatedOn: changedOn,
      tslCreatedBy: truncate(entry.changedBy, CREATED_BY_MAX_LENGTH) ?? DEFAULT_ACTOR,
    },
  });
}

/// 1..n within the document, as ux_tsl_doc_seq (docType, docId, accYear, seqNo)
/// demands. Read inside the caller's transaction: two concurrent status steps on
/// ONE document would otherwise pick the same number, and the unique index —
/// not this read — is what stops the second one committing.
async function nextSeqNo(
  tx: Prisma.TransactionClient,
  srcDocType: string,
  srcDocId: string,
  accYear: string,
): Promise<number> {
  const last = await tx.txnStatusLog.findFirst({
    where: { tslSrcDocType: srcDocType, tslSrcDocId: srcDocId, tslAccYear: accYear },
    orderBy: { tslSeqNo: 'desc' },
    select: { tslSeqNo: true },
  });
  return (last?.tslSeqNo ?? 0) + 1;
}

/// tsl_device_id is a uuid with an FK to fixed.device_master, but the documents
/// feeding this table carry sb_device_id / sq_device_id as free TEXT — a device
/// code in practice. So the value is looked up either way round, and an
/// unrecognised one becomes NULL rather than a foreign-key violation that would
/// take the whole save down: the device is already recorded on the document.
async function resolveDeviceId(
  tx: Prisma.TransactionClient,
  deviceId: string | null | undefined,
): Promise<string | null> {
  const value = deviceId?.trim();
  if (!value) {
    return null;
  }
  const device = await tx.deviceMaster.findFirst({
    where: UUID_PATTERN.test(value) ? { devId: value } : { devDeviceUid: value },
    select: { devId: true },
  });
  return device?.devId ?? null;
}

// ck_tsl_event_shape / ck_tsl_to_status_shape / ck_tsl_from_status_shape: upper
// case, no surrounding blanks, non-empty — so the same status always compares
// equal.
function normalizeToken(value: string, maxLength: number): string {
  return value.trim().toUpperCase().slice(0, maxLength);
}

function resolveRemarks(event: string, remarks: string | null | undefined): string | null {
  const trimmed = remarks?.trim();
  if (trimmed) {
    return trimmed.slice(0, REMARKS_MAX_LENGTH);
  }
  return REASON_REQUIRED_EVENTS.includes(event) ? REASON_FALLBACK : null;
}

function truncate(value: string | null | undefined, maxLength: number): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}
