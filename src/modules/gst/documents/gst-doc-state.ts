import type { MenuRights } from 'src/common/posting/rights';

/**
 * The word of a paper (picture 6) and what may be done in it (picture 16). Grid 264 works the same
 * words out in SQL for the list; test/gst-documents-http.e2e-spec.ts holds the two together.
 */
export const EINVOICE_STATES = [
  'NONE',
  'NOT_NEEDED',
  'NOT_MADE',
  'WAITING',
  'BEING_SENT',
  'FAILED',
  'TOO_LATE',
  'IN_FILE',
  'LEFT_OUT',
  'DONE',
  'BY_HAND',
  'CANCELLED',
  'PORTAL_ONLY',
] as const;
export const EWAY_STATES = [
  'NONE',
  'NOT_NEEDED',
  'NOT_MADE',
  'WAITING',
  'BEING_SENT',
  'FAILED',
  'IN_FILE',
  'LEFT_OUT',
  'DONE',
  'BY_HAND',
  'ENDS_TODAY',
  'ENDED',
  'CANCELLED',
] as const;
export type EinvoiceState = (typeof EINVOICE_STATES)[number];
export type EwayState = (typeof EWAY_STATES)[number];
export type PaperState = EinvoiceState | EwayState;

/** The facts of one paper that its word depends on. `status` null: it has no row. */
export interface PaperFacts {
  status: string | null;
  /** By hand, whatever column says it. */
  byHand: boolean;
  nextTryOn: Date | null;
  askFirst: boolean;
  claimUpto: Date | null;
}

export function einvoiceStateOf(
  p: PaperFacts,
  doc: { billCancelled: boolean; never: boolean; lastDay: string | null },
  now: Date,
  today: string,
): EinvoiceState {
  const open = openWordOf(p, doc.billCancelled, doc.never, now);
  if (
    open === 'NONE' ||
    open === 'NOT_NEEDED' ||
    open === 'IN_FILE' ||
    open === 'LEFT_OUT' ||
    open === 'BEING_SENT'
  ) {
    return open;
  }
  if (p.status === 'GENERATED') return p.byHand ? 'BY_HAND' : 'DONE';
  if (p.status === 'CANCELED') return doc.billCancelled ? 'CANCELLED' : 'PORTAL_ONLY';
  return doc.lastDay !== null && doc.lastDay < today ? 'TOO_LATE' : (open ?? 'NOT_MADE');
}

export function ewayStateOf(
  p: PaperFacts & { validUpto: Date | null },
  doc: { billCancelled: boolean; never: boolean },
  now: Date,
  istDay: (d: Date) => string,
): EwayState {
  const open = openWordOf(p, doc.billCancelled, doc.never, now);
  if (open !== null) return open;
  if (
    p.status === 'EXPIRED' ||
    (p.status === 'GENERATED' && p.validUpto !== null && p.validUpto < now)
  )
    return 'ENDED';
  if (p.status === 'CANCELED') return 'CANCELLED';
  if (p.validUpto !== null && istDay(p.validUpto) === istDay(now)) return 'ENDS_TODAY';
  return p.byHand ? 'BY_HAND' : 'DONE';
}

/** null = the paper was made (GENERATED, EXPIRED or CANCELED): each paper has its own words for that. */
function openWordOf(p: PaperFacts, billCancelled: boolean, never: boolean, now: Date) {
  const status = p.status;
  if (status === null || status === 'NA') return never ? 'NONE' : 'NOT_NEEDED';
  if (billCancelled && (status === 'PENDING' || status === 'FAILED' || status === 'LEFT_OUT'))
    return 'NOT_NEEDED';
  if (status === 'LEFT_OUT') return 'LEFT_OUT';
  if (status === 'IN_FILE') return 'IN_FILE';
  if (status !== 'PENDING' && status !== 'FAILED') return null;
  if (p.claimUpto !== null && p.claimUpto > now) return 'BEING_SENT';
  if (status === 'FAILED') return 'FAILED';
  return p.nextTryOn !== null || p.askFirst ? 'WAITING' : 'NOT_MADE';
}

export type LineTone = 'GREEN' | 'AMBER' | 'RED' | 'GREY';
/** One paper in the status line of a saved document: "E-invoice done" (picture 2). */
export interface StatusLine {
  text: string;
  tone: LineTone;
}

const LINE_WORDS: Readonly<
  Record<Exclude<PaperState, 'NONE' | 'DONE' | 'BY_HAND' | 'ENDS_TODAY'>, [string, LineTone]>
> = {
  NOT_NEEDED: ['not needed', 'GREY'],
  NOT_MADE: ['not made', 'AMBER'],
  WAITING: ['waiting', 'AMBER'],
  BEING_SENT: ['waiting', 'AMBER'],
  IN_FILE: ['in file', 'AMBER'],
  FAILED: ['failed', 'RED'],
  TOO_LATE: ['too late', 'RED'],
  ENDED: ['ended', 'RED'],
  LEFT_OUT: ['left out', 'GREY'],
  CANCELLED: ['cancelled', 'GREY'],
  PORTAL_ONLY: ['cancelled', 'GREY'],
};

/**
 * The words of picture 2, the same on all four screens. null: this kind of document never has the
 * paper, so no line and no button. A number of the portal's TEST side says so: it never prints.
 */
export function statusLineOf(
  paper:
    | { kind: 'EINVOICE'; state: EinvoiceState; test: boolean }
    | {
        kind: 'EWAYBILL';
        state: EwayState;
        test: boolean;
        /** DD-MM-YYYY hh:mm AM, null while its time has not started. */
        validUpto: string | null;
        vehicleNo: string | null;
      },
): StatusLine | null {
  const { kind, state } = paper;
  if (state === 'NONE') return null;
  const [word, tone] =
    state === 'DONE' || state === 'BY_HAND' || state === 'ENDS_TODAY'
      ? madeWordOf(paper)
      : LINE_WORDS[state];
  const name = kind === 'EINVOICE' ? 'E-invoice' : 'E-way bill';
  return paper.test && isMade(state)
    ? { text: `${name} ${word} (test)`, tone: 'AMBER' }
    : { text: `${name} ${word}`, tone };
}

function madeWordOf(paper: Parameters<typeof statusLineOf>[0]): [string, LineTone] {
  if (paper.kind === 'EINVOICE') return ['done', 'GREEN'];
  if (paper.validUpto !== null) return [`valid until ${paper.validUpto}`, 'GREEN'];
  return paper.vehicleNo ? ['done', 'GREEN'] : ['vehicle missing', 'AMBER'];
}

/** Nothing made, nothing on its way: it can be sent, typed or left out. */
export const isOpen = (s: PaperState): boolean =>
  s === 'NOT_MADE' || s === 'FAILED' || s === 'TOO_LATE' || s === 'WAITING';
export const isMade = (s: PaperState): boolean =>
  s === 'DONE' || s === 'BY_HAND' || s === 'ENDS_TODAY' || s === 'ENDED';
/** Made, and a cancel of the bill must wait for it. */
export const isAlive = (s: PaperState): boolean =>
  s === 'DONE' || s === 'BY_HAND' || s === 'ENDS_TODAY';

export interface PaperCan {
  byHand: boolean;
  leaveOut: boolean;
  putBack: boolean;
  /** "It was cancelled on the portal": /gst/documents/cancelled-by-hand. */
  cancelledByHand: boolean;
}

export function paperCanOf(
  state: PaperState,
  kind: 'EINVOICE' | 'EWAYBILL',
  rights: MenuRights,
  mayWrite: boolean,
): PaperCan {
  // A cancelled e-way bill may be made again; an e-invoice never a second time.
  const typeable =
    isOpen(state) || state === 'IN_FILE' || (kind === 'EWAYBILL' && state === 'CANCELLED');
  return {
    byHand: mayWrite && rights.post && rights.override && typeable,
    leaveOut: mayWrite && rights.override && isOpen(state) && state !== 'WAITING',
    putBack: mayWrite && rights.override && state === 'LEFT_OUT',
    cancelledByHand: mayWrite && rights.cancel && rights.override && isAlive(state),
  };
}

export interface DocCan {
  make: boolean;
  byHand: boolean;
  file: boolean;
  takeOut: boolean;
  leaveOut: boolean;
  putBack: boolean;
  edit: boolean;
  cancel: boolean;
  print: boolean;
}

export function docCanOf(input: {
  billCancelled: boolean;
  einvoice: EinvoiceState;
  ewaybill: EwayState;
  rights: MenuRights;
  einvoiceCan: PaperCan;
  ewaybillCan: PaperCan;
  /** A LIVE number and the signed QR behind it, or a LIVE e-way bill. */
  printable: boolean;
}): DocCan {
  const { einvoice: e, ewaybill: w, rights } = input;
  const either = (...states: PaperState[]) => states.includes(e) || states.includes(w);
  const held = either('IN_FILE', 'BEING_SENT');
  return {
    // Sending (phase 3) and JSON files (phase 6) have no route yet: grey until they do.
    make: false,
    file: false,
    takeOut: false,
    byHand: input.einvoiceCan.byHand || input.ewaybillCan.byHand,
    leaveOut: input.einvoiceCan.leaveOut || input.ewaybillCan.leaveOut,
    putBack: input.einvoiceCan.putBack || input.ewaybillCan.putBack,
    // The GST side only: returns, receipts, a closed day … are the document's own checks.
    edit:
      !input.billCancelled &&
      rights.amend &&
      !held &&
      !either('LEFT_OUT', 'WAITING') &&
      !isMade(e) &&
      !isMade(w) &&
      e !== 'PORTAL_ONLY',
    cancel: !input.billCancelled && rights.cancel && !held && !isAlive(e) && !isAlive(w),
    print: rights.print && input.printable,
  };
}
