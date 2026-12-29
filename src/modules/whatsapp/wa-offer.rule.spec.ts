import {
  type OfferCustomer,
  type OfferLog,
  type OfferSite,
  consentBlock,
  couponBlock,
  customerBlock,
  sentBlock,
} from './wa-offer.rule';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000);
const T = 'nex_coupon_general_v1';
const template = (name: string, lang: string, status = 'APPROVED') =>
  ({ name, lang, status, purpose: 'COUPON', params: [] }) as never;
const site = (over: Partial<OfferSite> = {}): OfferSite => ({
  companyId: 'co',
  today: '2026-12-27',
  block: null,
  templates: [template(T, 'en')],
  defaultLanguage: 'en',
  limit: null,
  phonesToday: new Set(),
  offersOff: new Map(),
  ...over,
});
const customer = (over: Partial<OfferCustomer> = {}): OfferCustomer => ({
  custId: 'k',
  name: 'ZT',
  agreed: true,
  agreedOn: hoursAgo(100),
  stopped: false,
  numberStopped: false,
  whatsapp: null,
  phone1: '9843011223',
  phone2: null,
  lang: null,
  offersOffOn: null,
  heldBackOn: null,
  ...over,
});
const check = (c: OfferCustomer | null, s = site()) => customerBlock(s, c, [T], NOW)?.code ?? null;

describe('the customer', () => {
  it.each<[string, OfferCustomer | null, string | null]>([
    ['agreed, with a number', customer(), null],
    ['not there', null, 'WA_PARTY_NOT_FOUND'],
    ['said STOP, agreed or not', customer({ stopped: true, agreed: false }), 'WA_OPTED_OUT'],
    ['his number typed STOP, agreed or not', customer({ numberStopped: true, agreed: false }), 'WA_OPTED_OUT'],
    ['has not agreed', customer({ agreed: false }), 'WA_OFFER_NOT_AGREED'],
    ['switched offers off after his yes', customer({ offersOffOn: hoursAgo(1) }), 'WA_META_131050'],
    ['said yes again since', customer({ offersOffOn: hoursAgo(200) }), null],
    [
      'a tick without a day does not beat the log',
      customer({ agreedOn: null, offersOffOn: hoursAgo(200) }),
      'WA_META_131050',
    ],
    ['no number', customer({ phone1: null }), 'WA_NO_NUMBER'],
    ['no mobile number', customer({ phone1: '04222322154' }), 'WA_BAD_NUMBER'],
    ['held back 23 hours ago', customer({ heldBackOn: hoursAgo(23) }), 'WA_META_131049'],
    ['held back 25 hours ago', customer({ heldBackOn: hoursAgo(25) }), null],
  ])('%s', (_, c, code) => expect(check(c)).toBe(code));

  it('the wording must be approved', () => {
    const s = site({ templates: [template(T, 'en', 'PENDING')] });
    expect(check(customer(), s)).toBe('WA_TEMPLATE_NOT_APPROVED');
    expect(check(customer(), site({ templates: [] }))).not.toBeNull();
  });

  it('131050 counts for the number, whoever had it then', () => {
    const own = '919843011223';
    const other = '919800000001';
    const offAt = (phone: string, h: number) =>
      site({ offersOff: new Map([[phone, hoursAgo(h)]]) });
    expect(check(customer(), offAt(own, 1))).toBe('WA_META_131050');
    expect(check(customer({ agreedOn: null }), offAt(own, 1))).toBe('WA_META_131050');
    expect(check(customer({ agreedOn: hoursAgo(0) }), offAt(own, 1))).toBeNull();
    expect(check(customer(), offAt(other, 1))).toBeNull();
  });

  it('the daily limit counts new customers only', () => {
    const phonesToday = new Set(['919800000001', '919843011223']);
    expect(check(customer(), site({ limit: 2, phonesToday }))).toBeNull();
    expect(check(customer({ phone1: '9843099999' }), site({ limit: 2, phonesToday }))).toBe(
      'WA_DAILY_LIMIT',
    );
    expect(check(customer({ phone1: '9843099999' }), site({ limit: 3, phonesToday }))).toBeNull();
    expect(consentBlock(customer())).toBeNull();
  });
});

it.each<[string, string | null, string | null]>([
  ['ISSUED', '2026-12-27', null],
  ['ISSUED', null, null],
  ['ISSUED', '2026-12-26', 'WA_OFFER_COUPON_CLOSED'],
  ['REDEEMED', '2027-01-10', 'WA_OFFER_COUPON_CLOSED'],
  ['BLOCKED', '2027-01-10', 'WA_OFFER_COUPON_CLOSED'],
  ['CANCELLED', '2027-01-10', 'WA_OFFER_COUPON_CLOSED'],
  ['EXPIRED', '2027-01-10', 'WA_OFFER_COUPON_CLOSED'],
])('a coupon %s until %s', (status, validUpto, code) => {
  expect(couponBlock({ status, validUpto }, '2026-12-27')?.code ?? null).toBe(code);
});

describe('one coupon goes once', () => {
  const log = (status: string, errorCode: string | null = null) =>
    ({ wmlId: 'w', status, errorCode }) as OfferLog;
  it.each([
    ['SENDING', 'WA_RETRY_NOT_ALLOWED'],
    ['SENT', 'WA_OFFER_ALREADY_SENT'],
    ['DELIVERED', 'WA_OFFER_ALREADY_SENT'],
    ['READ', 'WA_OFFER_ALREADY_SENT'],
  ])('%s: not again, also with a failed try after it (%s)', (status, code) => {
    expect(sentBlock([log(status), log('FAILED', 'WA_META_OTHER')])?.code).toBe(code);
    expect(sentBlock([log('SENDING'), log(status)])?.code).toBe(code);
  });
  it('a clear failure may go again; one nobody is sure of may not', () => {
    expect(sentBlock([])).toBeNull();
    expect(
      sentBlock([log('FAILED', 'WA_RELAY_UNREACHABLE'), log('FAILED', 'WA_SEND_INTERRUPTED')]),
    ).toBeNull();
    expect(sentBlock([log('FAILED', 'WA_OFFER_NOT_SURE')])?.code).toBe('WA_OFFER_NOT_SURE');
  });
});
