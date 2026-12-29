import { createHash } from 'node:crypto';
import { ddmmyyyy } from '../../txn-date/business-day';
import { type OfferView, offerWords } from '../../whatsapp/wa-offer.rule';
import type { DueCoupon, DueCustomer } from './occasion-coupon.sql';
import type { OccasionRow, OccasionSettings, OccasionStatus } from './occasion-coupon.types';

const dayMonth = (iso: string): string => ddmmyyyy(iso).slice(0, 5);

// ─── one person, entered twice ────────────────────────────────────────────────

/** `sameAs`: the name of the other record of this person, the one that has or gets the coupon. */
export type DuePerson = DueCustomer & { sameAs: string | null };

/** Same mobile and same full date = same person. Null: no 10-digit mobile, so nobody is the same. */
function personKey(c: DueCustomer): string | null {
  const mobile = (c.mobile ?? '').replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(mobile) ? `${c.occasion}|${c.firstDay}|${mobile}` : null;
}

function twins(customers: DueCustomer[]): DueCustomer[][] {
  const groups = new Map<string, DueCustomer[]>();
  for (const c of customers) {
    const key = personKey(c);
    if (key) groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/** The records entered twice of which none has a coupon: their last bills decide. */
export function undecided(customers: DueCustomer[]): string[] {
  return twins(customers)
    .filter((g) => g.every((c) => !c.hadOn))
    .flatMap((g) => g.map((c) => c.custId));
}

/**
 * Of a person entered twice only one record gets a coupon: the one that has it already, else the one billed last, else
 * the oldest. A record that has a coupon keeps it.
 */
export function markSamePerson(
  customers: DueCustomer[],
  lastBill: Map<string, string>,
): DuePerson[] {
  const sameAs = new Map<DueCustomer, string>();
  for (const group of twins(customers)) {
    const bill = (c: DueCustomer) => lastBill.get(c.custId) ?? '';
    const [keeper] = [...group].sort(
      (a, b) =>
        (b.hadOn ?? '').localeCompare(a.hadOn ?? '') ||
        bill(b).localeCompare(bill(a)) ||
        a.createdOn.getTime() - b.createdOn.getTime() ||
        a.custId.localeCompare(b.custId),
    );
    for (const c of group) if (c !== keeper && !c.hadOn) sameAs.set(c, keeper.name);
  }
  return customers.map((c) => ({ ...c, sameAs: sameAs.get(c) ?? null }));
}

// ─── who gets one ─────────────────────────────────────────────────────────────

/** Those for whom a coupon is to be made today. */
export function toGive(people: DuePerson[], today: string): DuePerson[] {
  return people.filter((c) => c.isActive && !c.hadOn && !c.sameAs && c.occasionOn >= today);
}

/** Stands for everything the user is asked to confirm: who gets what, for which day, usable where and until when. */
export function giveToken(
  companyId: string,
  today: string,
  { birthday, wedding, usedAt }: OccasionSettings,
  give: DuePerson[],
): string {
  const terms = [birthday, wedding].map((t) => [t.amount, t.minBill, t.daysAfter]);
  const who = give.map((c) => [c.custId, c.occasion, c.occasionOn, c.branchId].join('|')).sort();
  return createHash('sha256')
    .update(JSON.stringify([companyId, today, terms, usedAt, who]))
    .digest('hex');
}

// ─── the list ─────────────────────────────────────────────────────────────────

type State = Pick<OccasionRow, 'status' | 'statusText'>;
const say = (status: OccasionStatus, statusText: string): State => ({ status, statusText });

function stateOfCoupon(c: DueCoupon, today: string, offer?: OfferView): State {
  if (c.state === 'REDEEMED') {
    const on = c.usedOn ? ` ${dayMonth(c.usedOn)}` : '';
    return say('USED', `Used${on}${c.billNo ? `, bill ${c.billNo}` : ''}`);
  }
  if (c.state === 'BLOCKED' || c.state === 'CANCELLED') return say('BLOCKED', 'Blocked');
  if (c.state === 'EXPIRED' || c.validUpto < today) {
    return say('ENDED', `Not used, ended ${dayMonth(c.validUpto)}`);
  }
  return say('GIVEN', (offer && offerWords(offer)) ?? 'Tell the code at the counter');
}

function stateOfCustomer(c: DuePerson, today: string): State {
  if (c.hadOn) return say('HAD_ONE', `Already got one for ${ddmmyyyy(c.hadOn)}`);
  if (c.sameAs !== null) return say('SAME_PERSON', `Same person as ${c.sameAs}`);
  return c.occasionOn < today ? say('MISSED', 'Missed') : say('NOT_MADE', 'No coupon made yet');
}

/** The list: every coupon, and every customer who has none for his day. The day furthest ahead is on top. */
export function dueRows(
  coupons: DueCoupon[],
  customers: DuePerson[],
  today: string,
  offers: Map<string, OfferView> = new Map(),
  maySend = false,
): OccasionRow[] {
  const key = (r: { custId: string; occasion: string }) => `${r.custId}|${r.occasion}`;
  const row = (
    c: DueCoupon | DueCustomer,
    state: State,
    coupon: DueCoupon | null,
  ): OccasionRow => ({
    couponId: coupon?.couponId ?? null,
    custId: c.custId,
    name: c.name,
    mobile: c.mobile,
    occasion: c.occasion,
    occasionOn: c.occasionOn,
    agreed: c.agreed,
    code: coupon?.code ?? null,
    validUpto: coupon?.validUpto ?? null,
    ...state,
    canSend: maySend && coupon !== null && offers.get(coupon.couponId)?.block === null,
    waStatus: (coupon && offers.get(coupon.couponId)?.last?.status) ?? null,
  });
  const listed = new Set(coupons.map(key));
  const rows = [
    ...coupons.map((c) => row(c, stateOfCoupon(c, today, offers.get(c.couponId)), c)),
    ...customers
      .filter((c) => c.isActive && c.atBranch && !listed.has(key(c)))
      .map((c) => row(c, stateOfCustomer(c, today), null)),
  ];
  return rows.sort(
    (a, b) =>
      b.occasionOn.localeCompare(a.occasionOn) ||
      a.name.localeCompare(b.name) ||
      a.occasion.localeCompare(b.occasion),
  );
}
