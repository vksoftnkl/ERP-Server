import { NO_RIGHTS, type MenuRights } from 'src/common/posting/rights';
import {
  docCanOf,
  einvoiceStateOf,
  ewayStateOf,
  paperCanOf,
  statusLineOf,
  type PaperFacts,
  type EinvoiceState,
  type EwayState,
} from './gst-doc-state';

const NOW = new Date('2026-12-31T06:00:00Z');
const paper = (o: Partial<PaperFacts> = {}): PaperFacts => ({
  status: 'PENDING',
  byHand: false,
  nextTryOn: null,
  askFirst: false,
  claimUpto: null,
  ...o,
});
const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const e = (
  o: Partial<PaperFacts>,
  d: Partial<{ billCancelled: boolean; never: boolean; lastDay: string | null }> = {},
) =>
  einvoiceStateOf(
    paper(o),
    { billCancelled: false, never: false, lastDay: null, ...d },
    NOW,
    '2026-12-31',
  );
const w = (o: Partial<PaperFacts> & { validUpto?: Date | null }, d = {}) =>
  ewayStateOf(
    { ...paper(o), validUpto: o.validUpto ?? null },
    { billCancelled: false, never: false, ...d },
    NOW,
    istDay,
  );

describe('gst-doc-state', () => {
  it('says the words of picture 6 for an e-invoice', () => {
    expect(e({ status: null })).toBe('NOT_NEEDED');
    expect(e({ status: 'NA' }, { never: true })).toBe('NONE');
    expect(e({})).toBe('NOT_MADE');
    expect(e({ nextTryOn: NOW })).toBe('WAITING');
    expect(e({ askFirst: true })).toBe('WAITING');
    expect(e({ claimUpto: new Date(NOW.getTime() + 1000) }, { lastDay: '2026-12-01' })).toBe(
      'BEING_SENT',
    );
    expect(e({ claimUpto: new Date(NOW.getTime() - 1000) })).toBe('NOT_MADE');
    expect(e({ status: 'FAILED' })).toBe('FAILED');
    expect(e({ status: 'FAILED' }, { lastDay: '2026-12-30' })).toBe('TOO_LATE');
    expect(e({}, { lastDay: '2026-12-31' })).toBe('NOT_MADE');
    expect(e({}, { billCancelled: true })).toBe('NOT_NEEDED');
    expect(e({ status: 'GENERATED' })).toBe('DONE');
    expect(e({ status: 'GENERATED', byHand: true })).toBe('BY_HAND');
    expect(e({ status: 'CANCELED' })).toBe('PORTAL_ONLY');
    expect(e({ status: 'CANCELED' }, { billCancelled: true })).toBe('CANCELLED');
  });

  it('says the words of an e-way bill by its time', () => {
    expect(w({ status: 'GENERATED', validUpto: new Date('2026-12-31T05:59:00Z') })).toBe('ENDED');
    // 23:59 IST today.
    expect(w({ status: 'GENERATED', validUpto: new Date('2026-12-31T18:29:00Z') })).toBe(
      'ENDS_TODAY',
    );
    expect(w({ status: 'GENERATED', validUpto: new Date('2026-12-31T18:31:00Z') })).toBe('DONE');
    expect(w({ status: 'GENERATED', byHand: true })).toBe('BY_HAND');
    expect(w({ status: 'EXPIRED' })).toBe('ENDED');
    expect(w({ status: 'CANCELED' })).toBe('CANCELLED');
  });

  const all: MenuRights = Object.fromEntries(
    Object.keys(NO_RIGHTS).map((k) => [k, true]),
  ) as MenuRights;
  const can = (einvoice: EinvoiceState, ewaybill: EwayState, rights = all, billCancelled = false) =>
    docCanOf({
      billCancelled,
      einvoice,
      ewaybill,
      rights,
      printable: false,
      einvoiceCan: paperCanOf(einvoice, 'EINVOICE', rights, !billCancelled),
      ewaybillCan: paperCanOf(ewaybill, 'EWAYBILL', rights, !billCancelled),
    });

  it('lets an ended e-way bill go with a cancel, not with an edit', () => {
    expect(can('NOT_NEEDED', 'ENDED')).toMatchObject({ edit: false, cancel: true });
    expect(can('NOT_NEEDED', 'DONE')).toMatchObject({ edit: false, cancel: false });
  });

  it('holds both while in a file or being sent, and the edit while left out or cancelled there', () => {
    expect(can('IN_FILE', 'NOT_NEEDED')).toMatchObject({
      edit: false,
      cancel: false,
      byHand: true,
      leaveOut: false,
    });
    expect(can('BEING_SENT', 'NOT_NEEDED')).toMatchObject({
      edit: false,
      cancel: false,
      byHand: false,
    });
    expect(can('LEFT_OUT', 'NOT_NEEDED')).toMatchObject({
      edit: false,
      cancel: true,
      putBack: true,
    });
    expect(can('PORTAL_ONLY', 'NOT_NEEDED')).toMatchObject({
      edit: false,
      cancel: true,
      byHand: false,
    });
  });

  it('leaves an ordinary bill free, and offers nothing without the rights', () => {
    expect(can('NOT_NEEDED', 'NOT_NEEDED')).toMatchObject({
      edit: true,
      cancel: true,
      byHand: false,
      leaveOut: false,
    });
    expect(
      Object.values(can('NOT_MADE', 'NOT_MADE', { ...NO_RIGHTS, view: true })).some(Boolean),
    ).toBe(false);
    expect(can('NOT_MADE', 'NOT_NEEDED', { ...all, override: false })).toMatchObject({
      byHand: false,
      leaveOut: false,
      edit: true,
    });
  });
});

describe('statusLineOf: the words of picture 2', () => {
  const inv = (state: EinvoiceState, test = false) =>
    statusLineOf({ kind: 'EINVOICE', state, test });
  const way = (
    state: EwayState,
    o: Partial<{ validUpto: string | null; vehicleNo: string | null; test: boolean }> = {},
  ) =>
    statusLineOf({ kind: 'EWAYBILL', state, test: false, validUpto: null, vehicleNo: null, ...o });

  it.each([
    ['NOT_NEEDED', 'not needed', 'GREY'],
    ['NOT_MADE', 'not made', 'AMBER'],
    ['WAITING', 'waiting', 'AMBER'],
    ['BEING_SENT', 'waiting', 'AMBER'],
    ['IN_FILE', 'in file', 'AMBER'],
    ['FAILED', 'failed', 'RED'],
    ['LEFT_OUT', 'left out', 'GREY'],
    ['CANCELLED', 'cancelled', 'GREY'],
  ] as const)('%s', (state, word, tone) => {
    expect(inv(state)).toEqual({ text: `E-invoice ${word}`, tone });
    expect(way(state)).toEqual({ text: `E-way bill ${word}`, tone });
  });

  it('e-invoice done, by hand too, too late, and one cancelled on the portal only', () => {
    expect(inv('PORTAL_ONLY')).toEqual({ text: 'E-invoice cancelled', tone: 'GREY' });
    expect(inv('DONE')).toEqual({ text: 'E-invoice done', tone: 'GREEN' });
    expect(inv('BY_HAND')).toEqual({ text: 'E-invoice done', tone: 'GREEN' });
    expect(inv('TOO_LATE')).toEqual({ text: 'E-invoice too late', tone: 'RED' });
  });

  it('an e-way bill says until when it is valid, or that its vehicle is missing', () => {
    const validUpto = '02-01-2027 11:59 PM';
    for (const state of ['DONE', 'BY_HAND', 'ENDS_TODAY'] as const) {
      expect(way(state, { validUpto })).toEqual({
        text: `E-way bill valid until ${validUpto}`,
        tone: 'GREEN',
      });
    }
    expect(way('DONE')).toEqual({ text: 'E-way bill vehicle missing', tone: 'AMBER' });
    expect(way('ENDED', { validUpto })).toEqual({ text: 'E-way bill ended', tone: 'RED' });
  });

  it('a document that never has the paper has no line, and a TEST number says so', () => {
    expect(inv('NONE')).toBeNull();
    expect(inv('DONE', true)).toEqual({ text: 'E-invoice done (test)', tone: 'AMBER' });
    expect(inv('NOT_MADE', true)).toEqual({ text: 'E-invoice not made', tone: 'AMBER' });
  });
});
