import type { CancelRefusal } from 'src/common/posting/cancel-question';
import type { FixKind } from '../payload/gst-bill';
import type { FaultGroup } from '../payload/gst-check';
import type { GstPaper } from '../dto/gst-documents.dto';
import type { DocCan, EinvoiceState, EwayState, PaperCan, StatusLine } from './gst-doc-state';

/** The answers of /gst/documents/*, /gst/einvoice/manual and /gst/ewaybill/manual. Money is text, times are ISO (UTC). */
export interface GstPaperPayload {
  /** The stored status, 'NA' when it has none. */
  status: string;
  madeVia: string | null;
  environment: string | null;
  amountDiffers: boolean;
  portalValue: string | null;
  lastCode: string | null;
  lastMessage: string | null;
  /** The card a failed one is corrected in. Always null until bills are sent (phase 3). */
  fix: { kind: FixKind; id: string } | null;
  tries: number;
  lastTryOn: string | null;
  nextTryOn: string | null;
  leftReason: string | null;
  /** The portal's own cancel is open until then; null when it is not alive. */
  cancelUntil: string | null;
  cancelledOn: string | null;
  cancelledVia: string | null;
  cancelReason: string | null;
  /** The JSON file it is in (phase 6). */
  file: { id: string } | null;
  /** Its part of the status line on the document's own screen; null = no line and no button. */
  line: StatusLine | null;
  can: PaperCan;
}

export interface GstEinvoicePayload extends GstPaperPayload {
  state: EinvoiceState;
  irn: string | null;
  ackNo: string | null;
  ackOn: string | null;
  qr: string | null;
  lastDay: string | null;
  daysLeft: number | null;
}

export interface GstEwaybillPayload extends GstPaperPayload {
  state: EwayState;
  no: string | null;
  madeOn: string | null;
  validUpto: string | null;
  extendFrom: string | null;
  extendTo: string | null;
  vehicleNo: string | null;
  /** The vehicle (or transporter) and the distance are filled in Shipping. */
  transportFilled: boolean;
}

export interface GstDocumentPayload {
  doc: {
    gdrId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    branchName: string;
    menuId: number | null;
    typeName: string;
    sourceDocId: string;
    voucherId: string;
    docNo: string;
    docDate: string;
    partyId: string;
    partyName: string | null;
    partyGstin: string | null;
    billValue: string;
    status: 'POSTED' | 'CANCELLED';
    /** Which way the goods go: a sales return and a challan return bring them in. null: a voucher moves none. */
    goods: 'OUT' | 'IN' | null;
  };
  einvoice: GstEinvoicePayload;
  ewaybill: GstEwaybillPayload;
  can: DocCan;
}

/** GET gst/documents/cancel-question. */
export interface GstCancelAnswer {
  gdrId: string;
  accYear: string;
  docNo: string;
  /** False: nobody answers for this kind of document (accounts vouchers), or it is cancelled already. */
  asked: boolean;
  /** Null: not asked. */
  possible: boolean | null;
  /** VOID: the bill of an open till session, through /bills/void. */
  by: 'CANCEL' | 'VOID';
  /** Why not: the refusal the cancel itself gives, worded. */
  refusals: CancelRefusal[];
  /** What the cancel then says about the living number. Empty: none alive. */
  warnings: CancelRefusal[];
}

/** POST gst/documents/cancelled-by-hand: the document, and why the bill stays (empty: it can be cancelled now). */
export interface GstCancelledByHandPayload extends GstDocumentPayload {
  refusals: CancelRefusal[];
}

export interface GstDocRef {
  gdrId: string;
  accYear: string;
  docNo: string | null;
}

export interface GstDocRefusal extends GstDocRef {
  code: string;
  message: string;
  params?: Record<string, string>;
}

export interface GstCheckPayload {
  /** Nothing to correct: these papers can be sent. */
  ready: (GstDocRef & { papers: GstPaper[] })[];
  tooLate: (GstDocRef & { lastDay: string })[];
  faults: FaultGroup[];
  needVehicle: GstDocRef[];
  /** Not looked at, each with its reason: no right, not needed, made already, in a file … */
  refusals: GstDocRefusal[];
}

export interface GstChangedPayload {
  changed: (GstDocRef & { kind: GstPaper; state: string })[];
  refusals: GstDocRefusal[];
}

export interface GstPreviewPayload {
  gdrId: string;
  accYear: string;
  docNo: string;
  kind: GstPaper;
  payload: Record<string, unknown>;
  /** What the check finds in it; the JSON is shown all the same. */
  faults: FaultGroup[];
}

export interface GstCountsPayload {
  allBills: number;
  toDo: number;
  notMade: number;
  failed: number;
  waiting: number;
  inFile: number;
  tooLate: number;
  lastDayToday: number;
  lastDaySoon: number;
  ewayEndsToday: number;
  einvoiceDone: number;
  ewayDone: number;
  leftOut: number;
  cancelled: number;
  notNeeded: number;
  /** Days before the last day a bill counts as "soon" (setting sales.gst_warn_days). */
  warnDays: number;
}

export interface GstReminderPayload {
  /** Show the box: the counter's setting is on, and a bill is failed, waiting or near its last day. */
  show: boolean;
  lastDayToday: number;
  soon: number;
  tooLate: number;
  waiting: number;
  failed: number;
  warnDays: number;
}

export interface GstListPayload {
  items: Record<string, unknown>[];
  meta: { page: number; limit: number; total: number };
}

export interface GstExportPayload {
  items: Record<string, unknown>[];
  totalRows: number;
  truncated: boolean;
}
