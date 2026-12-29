import { HttpException } from '@nestjs/common';
import type { RelayMessageState } from './wa-relay.client';
import { WaOfferService } from './wa-offer.service';

/** Every SQL text with its values, in the order it ran. */
type Sql = { text: string; values: unknown[] };
type Answer = (sql: Sql) => unknown;

function db(log: Sql[], answer: Answer) {
  const run = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const parts = strings.map((s, i) => {
      const v = values[i] as { sql?: string } | undefined;
      return s + (i < values.length ? (v?.sql ?? '?') : '');
    });
    const sql = { text: parts.join(''), values };
    log.push(sql);
    return Promise.resolve(answer(sql));
  };
  return { $queryRaw: jest.fn(run), $executeRaw: jest.fn(run) };
}

const none: RelayMessageState = {
  found: false,
  state: null,
  wamid: null,
  metaErrorCode: null,
  metaErrorTitle: null,
};
const open = (n: number, notSure = false) => ({
  wmlId: `w${n}`,
  accYear: '2026-2027',
  custId: `k${n}`,
  phone: '919843011223',
  sendingOn: new Date('2026-12-27T10:00:00Z'),
  notSure,
});

function harness(rows: unknown[], byRef: jest.Mock) {
  const log: Sql[] = [];
  const client = db(log, ({ text }) => {
    if (text.includes('wac_key_issued_on')) return rows;
    return text.trimStart().startsWith('UPDATE public') ? 1 : [];
  });
  const prisma = { ...client, $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(client)) };
  const store = {
    prisma,
    row: jest.fn().mockResolvedValue({ wacRelayUrl: 'http://relay' }),
    keyOf: () => 'key',
  };
  const sends = { inFlight: new Set(['live']) };
  const service = new WaOfferService(
    store as never,
    {} as never,
    sends as never,
    { logEntityChange: jest.fn() } as never,
    { byRef } as never,
  );
  const updates = () => log.filter((s) => s.text.trimStart().startsWith('UPDATE'));
  return { service, log, updates, prisma, store, sends };
}

describe('a coupon nobody answered for: the relay is asked', () => {
  const settle = async (answer: Partial<RelayMessageState> | null, row = open(1)) => {
    const byRef = answer
      ? jest.fn().mockResolvedValue({ ...none, ...answer })
      : jest.fn().mockRejectedValue(new Error('404'));
    const h = harness([row], byRef);
    const settled = await h.service.settle('co', ['c1']);
    return { ...h, settled, byRef };
  };

  it('never started there: clearly failed, so it may go again', async () => {
    const { settled, updates } = await settle({ found: false });
    expect(settled).toBe(1);
    expect(updates()).toHaveLength(1);
    expect(updates()[0].text).toContain("wml_status = 'FAILED'");
    expect(updates()[0].values).toContain('WA_RELAY_ERROR');
  });

  it('accepted: sent', async () => {
    const { settled, updates } = await settle({ found: true, state: 'ACCEPTED', wamid: 'wamid.1' });
    expect(settled).toBe(1);
    expect(updates()[0].text).toContain("wml_status = 'SENT'");
    expect(updates()[0].values).toContain('wamid.1');
  });

  it('refused: the reason of Meta, and 131050 takes the yes of the number off as well', async () => {
    const held = await settle({ found: true, state: 'REFUSED', metaErrorCode: 131066 });
    expect(held.updates()).toHaveLength(1);
    expect(held.updates()[0].values).toEqual(expect.arrayContaining(['WA_META_131049', 131066]));
    const off = await settle({ found: true, state: 'REFUSED', metaErrorCode: 131050 });
    expect(off.updates()[1].text).toContain('UPDATE sales.customers');
    expect(off.updates()[1].values).toEqual(expect.arrayContaining([['k1'], open(1).sendingOn]));
  });

  it('the relay does not know, cannot be asked, or is an older one: nothing changes', async () => {
    const answers = [{ found: true, state: 'UNCONFIRMED' as const }, { found: true }, null];
    for (const answer of answers) {
      const { settled, updates } = await settle(answer);
      expect([settled, updates().length]).toEqual([0, 0]);
    }
  });

  it('asks only when the call has surely ended, and never about one on its way here', async () => {
    const { log } = await settle({ found: false });
    const query = log[0];
    expect(query.text).toContain('w.wml_sending_on < now() -');
    expect(query.values).toEqual(expect.arrayContaining([2, ['live']]));
  });

  it('the sweeper stops when the relay is away, and asks once about one it does not know', async () => {
    const away = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const h = harness(
      Array.from({ length: 12 }, (_, i) => open(i)),
      away,
    );
    await h.service.settle('co');
    expect(away).toHaveBeenCalledTimes(5);

    const unknown = jest.fn().mockResolvedValue({ ...none, found: true, state: 'UNCONFIRMED' });
    const k = harness([open(1, true), open(2)], unknown);
    await k.service.settle('co');
    await k.service.settle('co');
    const asked = k.log.filter((s) => s.text.includes('wac_key_issued_on'));
    // The one already given up is left out; the one still SENDING is asked again.
    expect(asked[1].values).toContainEqual(['live', 'w1']);
  });
});

describe('the same request again', () => {
  const COUPONS = ['c1', 'c2', 'c3'].map((couponId) => ({
    couponId,
    messageKey: 'GENERAL' as const,
  }));
  const list = (
    block: { code: string; text: string } | null,
    done: string[],
    unsent: string[] = [],
  ) => {
    const h = harness([], jest.fn());
    h.prisma.$queryRaw.mockImplementation(() =>
      Promise.resolve(done.map((id) => ({ id, wmlId: `row-${id}`, unsent: unsent.includes(id) }))),
    );
    const service = h.service as unknown as Record<string, jest.Mock>;
    service.settle = jest.fn();
    service.ready = jest.fn().mockResolvedValue({ site: { block } });
    service.queue = jest.fn();
    service.prepareCoupon = jest.fn((_: unknown, p: { couponId: string }) =>
      Promise.resolve({ wmlId: p.couponId }),
    );
    const send = () =>
      h.service.sendMany({ companyId: 'co', batchId: 'b', items: COUPONS, trigger: 'BULK' });
    const tried = () => service.prepareCoupon.mock.calls.map(([, p]) => (p as OfferLike).couponId);
    const tookOver = () =>
      service.prepareCoupon.mock.calls.map(([, p]) => (p as OfferLike).leftWaiting);
    return { ...h, service, send, tried, tookOver };
  };
  type OfferLike = { couponId: string; leftWaiting?: string };

  it('goes on where it broke: only coupons without a row in it are done', async () => {
    const { send, tried, service } = list(null, ['c1', 'c2']);
    const { repeated, results } = await send();
    expect([repeated, results.every((r) => r.started), tried()]).toEqual([true, true, ['c3']]);
    expect(service.settle).toHaveBeenCalledWith('co', ['c3']);
  });

  it('nothing left: answered from the log, also when WhatsApp is off now', async () => {
    const { send, tried, service } = list({ code: 'WA_NOT_CONNECTED', text: 'x' }, [
      'c1',
      'c2',
      'c3',
    ]);
    expect((await send()).results.map((r) => r.started)).toEqual([true, true, true]);
    expect(tried()).toEqual([]);
    expect(service.settle).not.toHaveBeenCalled();
  });

  it('a message a stopped server left waiting is done anew, one on its way here is not', async () => {
    const { send, tried, tookOver, sends } = list(null, ['c1', 'c2', 'c3'], ['c2', 'c3']);
    sends.inFlight.add('row-c3');
    const { repeated, results } = await send();
    expect([repeated, results.every((r) => r.started)]).toEqual([true, true]);
    expect([tried(), tookOver()]).toEqual([['c2'], ['row-c2']]);
  });

  it('a first request with WhatsApp off is refused as a whole', async () => {
    const { send } = list({ code: 'WA_NOT_CONNECTED', text: 'x' }, []);
    await expect(send()).rejects.toBeInstanceOf(HttpException);
  });
});

describe('the right of the coupon itself', () => {
  it.each([
    ['BIRTHDAY', 329, 'create', 'OCC_RIGHT_CREATE'],
    ['WEDDING', 329, 'create', 'OCC_RIGHT_CREATE'],
    ['QUICK', 328, 'print', 'WA_RIGHT_PRINT'],
    [undefined, 328, 'print', 'WA_RIGHT_PRINT'],
  ])('%s: menu %s, %s', async (giveBy, menuId, right, code) => {
    const h = harness([], jest.fn());
    h.prisma.$queryRaw.mockImplementation(() => Promise.resolve(giveBy ? [{ giveBy }] : []));
    const rights = jest.fn().mockResolvedValue({ create: false, print: false });
    Object.assign(h.store, { rights });
    expect(await h.service.missingRight('co', 'c1')).toBe(code);
    expect(rights).toHaveBeenCalledWith(menuId);
    rights.mockResolvedValue({ create: false, print: false, [right]: true });
    expect(await h.service.missingRight('co', 'c1')).toBeNull();
  });
});
