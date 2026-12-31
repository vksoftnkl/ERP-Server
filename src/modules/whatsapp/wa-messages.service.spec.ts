import { HttpException } from '@nestjs/common';
import { WaMessagesService, typedInPopup } from './wa-messages.service';
import { WaStore } from './wa-store.service';

/**
 * Review S4 / S5 / N9 — POST /messages/retry: one transaction that locks the document (a test: its chain's first
 * try), judges every try and every message to the same number, and writes the new one.
 */
type Row = Record<string, unknown>;
const row = (over: Row = {}): Row => ({
  wml_id: 'a',
  wml_acc_year: '2026-2027',
  wml_company_id: 'co',
  wml_kind: 'ORDER',
  wml_trigger: 'MANUAL',
  wml_src_doc_type: 'SALES_ORDER',
  wml_src_doc_id: 'so',
  wml_src_acc_year: '2026-2027',
  wml_phone: '919800099999',
  wml_phone_source: 'PHONE1',
  wml_params: {},
  wml_lang_wanted: 'en',
  wml_status: 'FAILED',
  wml_try_no: 1,
  wml_retry_of: null,
  wml_created_on: new Date('2026-11-17T10:00:00Z'),
  ...over,
});

/** `doc`: the other messages of the same document, by number. */
function harness(loaded: Row, chain: Row[], doc: Record<string, Row[]> = {}) {
  const sqls: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (strings: string[], ...values: unknown[]) => {
      const sql = strings.join('?');
      sqls.push(sql);
      if (sql.includes('pg_advisory_xact_lock')) return [{ locked: 1 }];
      if (sql.includes('wml_src_doc_type = ?')) return (doc[String(values[4])] ?? []).filter((r) => r.wml_id !== values[5]);
      if (sql.includes('FOR UPDATE')) return [{ wml_id: 'root' }];
      if (sql.includes('down AS')) return chain;
      return [loaded];
    }),
  };
  const store = {
    prisma: { $queryRaw: jest.fn(async () => [loaded]), $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
    right: jest.fn(),
    assertMainServer: jest.fn(),
    loginCompanyId: () => 'co',
    assertCompany: WaStore.prototype.assertCompany,
    actor: jest.fn().mockResolvedValue({ userId: null, userName: 'VKPOS', deviceId: null, branchId: null }),
  };
  const sends = {
    prepareDocument: jest.fn().mockResolvedValue({ wmlId: 'new', status: 'SENDING' }),
    prepareTest: jest.fn().mockResolvedValue({ wmlId: 'new', status: 'SENDING', kind: 'TEST' }),
    deliverForAnswer: jest.fn().mockResolvedValue({ wmlId: 'new', status: 'SENT' }),
  };
  const offers = {
    assertRight: jest.fn(),
    settle: jest.fn(),
    ready: jest.fn().mockResolvedValue('ready'),
    prepareCoupon: jest.fn().mockResolvedValue({ wmlId: 'new', status: 'SENDING', kind: 'COUPON' }),
    deliverForAnswer: jest.fn().mockResolvedValue({ wmlId: 'new', status: 'SENT' }),
  };
  const svc = new WaMessagesService(store as never, sends as never, offers as never);
  return { svc, tx, sends, sqls, store, offers };
}

async function refusal(p: Promise<unknown>): Promise<{ status: number; error: Record<string, unknown> }> {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(HttpException);
  const h = e as HttpException;
  return { status: h.getStatus(), error: (h.getResponse() as { errors: Record<string, unknown>[] }).errors[0] };
}

const dto = (over: Row = {}) => ({ companyId: 'co', wmlId: 'a', accYear: '2026-2027', ...over });

describe('retry (review S4): one transaction, the document locked, every try judged', () => {
  it('an old FAILED try after a later READ one needs confirmResend (409 WA_ALREADY_DELIVERED, status READ)', async () => {
    const a = row();
    const b = row({ wml_id: 'b', wml_status: 'READ', wml_try_no: 2, wml_retry_of: 'a' });
    const h = harness(a, [a, b]);
    const r = await refusal(h.svc.retry(dto()));
    expect(r.status).toBe(409);
    expect(r.error).toMatchObject({ code: 'WA_ALREADY_DELIVERED', status: 'READ', latestWmlId: 'b' });
    expect(h.sends.prepareDocument).not.toHaveBeenCalled();
    expect(h.sqls.some((s) => s.includes('pg_advisory_xact_lock'))).toBe(true);
  });

  it('with confirmResend it goes: try no = the latest + 1, retry_of = the row asked for, written inside the transaction', async () => {
    const a = row();
    const b = row({ wml_id: 'b', wml_status: 'READ', wml_try_no: 2, wml_retry_of: 'a' });
    const h = harness(a, [a, b]);
    await h.svc.retry(dto({ confirmResend: true }));
    expect(h.sends.prepareDocument).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'RETRY', tryNo: 3, retryOf: 'a' }), h.tx);
    expect(h.sends.deliverForAnswer).toHaveBeenCalledTimes(1);
    // the lock comes before the chain is read
    const lock = h.sqls.findIndex((s) => s.includes('pg_advisory_xact_lock'));
    const chain = h.sqls.findIndex((s) => s.includes('down AS'));
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(chain);
  });

  it('the latest try still SENDING (a double click, an unconfirmed send) → 409 WA_RETRY_NOT_ALLOWED, even with confirmResend', async () => {
    const a = row();
    const b = row({ wml_id: 'b', wml_status: 'SENDING', wml_try_no: 2, wml_retry_of: 'a' });
    const h = harness(a, [a, b]);
    const r = await refusal(h.svc.retry(dto({ confirmResend: true })));
    expect(r.status).toBe(409);
    expect(r.error).toMatchObject({ code: 'WA_RETRY_NOT_ALLOWED', status: 'SENDING', latestWmlId: 'b' });
    expect(h.sends.prepareDocument).not.toHaveBeenCalled();
  });

  it('clear failures need no confirmResend; a READ one before a later FAILED one does (31-12)', async () => {
    for (const status of ['FAILED', 'SKIPPED']) {
      const b = row({ wml_id: 'b', wml_status: status, wml_error_code: 'WA_RELAY_UNREACHABLE', wml_try_no: 2, wml_retry_of: 'a' });
      const h = harness(row(), [row(), b]);
      await h.svc.retry(dto());
      expect(h.sends.prepareDocument).toHaveBeenCalledWith(expect.objectContaining({ tryNo: 3 }), h.tx);
      const read = harness(row({ wml_status: 'READ' }), [row({ wml_status: 'READ' }), b]);
      expect((await refusal(read.svc.retry(dto()))).error).toMatchObject({ code: 'WA_ALREADY_DELIVERED', latestWmlId: 'a' });
    }
  });

  it('one that may have gone: 409 WA_MAYBE_SENT on an order and a test, an old swept row too; with confirmResend it goes', async () => {
    const test = { wml_kind: 'TEST', wml_src_doc_type: null, wml_src_doc_id: null };
    for (const code of ['WA_MAYBE_SENT', 'WA_SEND_INTERRUPTED']) {
      for (const kind of [{}, test]) {
        const a = row({ ...kind, wml_error_code: code });
        const h = harness(a, [a]);
        const r = await refusal(h.svc.retry(dto()));
        expect(r.status).toBe(409);
        expect(r.error).toMatchObject({ code: 'WA_MAYBE_SENT', field: 'confirmResend', status: 'FAILED', latestWmlId: 'a' });
        expect(h.sends.deliverForAnswer).not.toHaveBeenCalled();
        await h.svc.retry(dto({ confirmResend: true }));
        expect(h.sends.deliverForAnswer).toHaveBeenCalledTimes(1);
      }
    }
  });

  it('another message of the same document to the same number counts, whatever its chain: went before may-have-gone', async () => {
    const a = row();
    const unsure = row({ wml_id: 'u', wml_error_code: 'WA_MAYBE_SENT', wml_created_on: new Date('2026-11-17T12:00:00Z') });
    const sent = row({ wml_id: 's', wml_status: 'SENT' });
    const n = '919800099999';
    expect((await refusal(harness(a, [a], { [n]: [a, unsure] }).svc.retry(dto()))).error).toMatchObject({ code: 'WA_MAYBE_SENT', latestWmlId: 'u' });
    expect((await refusal(harness(a, [a], { [n]: [a, sent, unsure] }).svc.retry(dto()))).error).toMatchObject({ code: 'WA_ALREADY_DELIVERED', latestWmlId: 's' });
    const going = harness(a, [a], { [n]: [a, row({ wml_id: 'g', wml_status: 'SENDING' })] });
    expect((await refusal(going.svc.retry(dto({ confirmResend: true })))).error).toMatchObject({ code: 'WA_RETRY_NOT_ALLOWED', latestWmlId: 'g' });
    // to another number: no question
    const other = harness(a, [a], { '919800011111': [sent] });
    await other.svc.retry(dto());
    expect(other.sends.deliverForAnswer).toHaveBeenCalledTimes(1);
  });

  it('the number was changed since: what already went to the new one counts, the new row itself does not', async () => {
    const a = row();
    const own = { ...row(), wml_id: 'new', wml_status: 'SENDING' };
    const h = harness(a, [a], { '919800011111': [own, row({ wml_id: 's', wml_status: 'READ' })] });
    h.sends.prepareDocument.mockResolvedValue({ wmlId: 'new', status: 'SENDING', phone: '919800011111' });
    expect((await refusal(h.svc.retry(dto()))).error).toMatchObject({ code: 'WA_ALREADY_DELIVERED', latestWmlId: 's' });
    expect(h.sends.deliverForAnswer).not.toHaveBeenCalled();
    await h.svc.retry(dto({ confirmResend: true }));
    expect(h.sends.deliverForAnswer).toHaveBeenCalledTimes(1);
  });

  it('a send by hand takes the same lock first, and is refused only while one is still on its way', async () => {
    const send = { companyId: 'co', branchId: 'br', docType: 'SALES_ORDER' as const, docId: 'so', docAccYear: '2026-2027' };
    for (const [status, goes] of [['SENDING', false], ['SENT', true], ['FAILED', true]] as const) {
      const h = harness(row(), [], { '91': [row({ wml_id: 'x', wml_status: status, wml_error_code: 'WA_MAYBE_SENT' })] });
      h.sends.prepareDocument.mockResolvedValue({ wmlId: 'new', status: 'SENDING', kind: 'ORDER', phone: '91' });
      if (goes) await h.svc.send(send);
      else expect((await refusal(h.svc.send(send))).error).toMatchObject({ code: 'WA_RETRY_NOT_ALLOWED', field: 'docId' });
      expect(h.sqls[0]).toContain('pg_advisory_xact_lock');
      expect(h.sends.prepareDocument).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'MANUAL' }), h.tx);
      expect(h.sends.deliverForAnswer).toHaveBeenCalledTimes(goes ? 1 : 0);
    }
  });

  it('a try that is only SENT needs confirmResend too (31-12): a test and an order, first or latest', async () => {
    const order = row({ wml_status: 'SENT' });
    const test = row({ wml_kind: 'TEST', wml_status: 'SENT', wml_src_doc_type: null, wml_src_doc_id: null });
    const failed = row();
    const later = row({ wml_id: 'b', wml_status: 'SENT', wml_try_no: 2, wml_retry_of: 'a' });
    for (const [asked, chain] of [[order, [order]], [test, [test]], [failed, [failed, later]]] as [Row, Row[]][]) {
      const h = harness(asked, chain);
      const r = await refusal(h.svc.retry(dto()));
      expect(r.status).toBe(409);
      expect(r.error).toMatchObject({ code: 'WA_ALREADY_DELIVERED', status: 'SENT', latestWmlId: chain[chain.length - 1].wml_id });
      expect(h.sends.prepareDocument).not.toHaveBeenCalled();
      expect(h.sends.prepareTest).not.toHaveBeenCalled();
      await h.svc.retry(dto({ confirmResend: true }));
      expect(h.sends.deliverForAnswer).toHaveBeenCalledTimes(1);
    }
  });

  it('another company than the login: 403 after the right, before any row is read, for every kind', async () => {
    const h = harness(row({ wml_company_id: 'other' }), []);
    const r = await refusal(h.svc.retry(dto({ companyId: 'other' })));
    expect(r.status).toBe(403);
    expect(r.error).toMatchObject({ code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'companyId' });
    expect(h.store.right).toHaveBeenCalledTimes(1);
    expect(h.store.prisma.$queryRaw).not.toHaveBeenCalled();
    expect(h.store.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('N9: a kind this build does not send is 400 VALIDATION_IS_IN, never "Still sending"', async () => {
    const h = harness(row({ wml_kind: 'BILL', wml_status: 'SENDING' }), []);
    const r = await refusal(h.svc.retry(dto()));
    expect(r.status).toBe(400);
    expect(r.error).toMatchObject({ code: 'VALIDATION_IS_IN', field: 'wmlId', kind: 'BILL' });
  });

  it('a test message is retried as a test, to its own number, in the transaction', async () => {
    const t = row({ wml_kind: 'TEST', wml_src_doc_type: null, wml_src_doc_id: null, wml_phone: '916000131026', wml_phone_source: 'TYPED' });
    const h = harness(t, [t]);
    await h.svc.retry(dto());
    expect(h.sends.prepareTest).toHaveBeenCalledWith(expect.objectContaining({ phone: '916000131026', tryNo: 2, retryOf: 'a' }), h.tx);
  });
});

describe('retry (review S5): a popup number keeps its place before the master numbers', () => {
  it('a number typed in the send popup goes again as the popup number (bodyPhone)', async () => {
    const a = row({ wml_phone_source: 'TYPED', wml_phone: '919865322156', wml_params: { customer_name: 'ZT', $typedInPopup: true } });
    const h = harness(a, [a]);
    await h.svc.retry(dto());
    expect(h.sends.prepareDocument).toHaveBeenCalledWith(expect.objectContaining({ bodyPhone: '919865322156' }), h.tx);
  });
  it('a number typed on the order (TYPED, no mark) or a master number is looked up again', async () => {
    for (const over of [{ wml_phone_source: 'TYPED', wml_params: { customer_name: 'ZT' } }, { wml_phone_source: 'PHONE1' }, { wml_phone_source: 'TYPED', wml_params: null }]) {
      const a = row(over);
      const h = harness(a, [a]);
      await h.svc.retry(dto());
      expect(h.sends.prepareDocument).toHaveBeenCalledWith(expect.objectContaining({ bodyPhone: null }), h.tx);
    }
  });
  it('typedInPopup reads only a true mark on a TYPED row with a number', () => {
    expect(typedInPopup({ wml_phone_source: 'TYPED', wml_phone: '91', wml_params: { $typedInPopup: true } })).toBe(true);
    expect(typedInPopup({ wml_phone_source: 'TYPED', wml_phone: '91', wml_params: { $typedInPopup: 'true' } })).toBe(false);
    expect(typedInPopup({ wml_phone_source: 'PHONE1', wml_phone: '91', wml_params: { $typedInPopup: true } })).toBe(false);
    expect(typedInPopup({ wml_phone_source: 'TYPED', wml_phone: null, wml_params: { $typedInPopup: true } })).toBe(false);
    expect(typedInPopup({ wml_phone_source: 'TYPED', wml_phone: '91', wml_params: null })).toBe(false);
  });
});

describe('retry of a coupon: by the rules of a first send', () => {
  const coupon = (over: Row = {}) =>
    row({ wml_kind: 'COUPON', wml_src_doc_type: 'COUPON', wml_src_doc_id: 'c1', wml_template_name: 'nex_coupon_wedding_v1', ...over });

  it('goes through prepareCoupon with the same wording, and confirmResend changes nothing', async () => {
    const a = coupon({ wml_status: 'READ' });
    const h = harness(a, [a]);
    await h.svc.retry(dto({ confirmResend: true }));
    expect(h.offers.prepareCoupon).toHaveBeenCalledWith(h.tx, expect.objectContaining({ ready: 'ready', couponId: 'c1', messageKey: 'WEDDING', trigger: 'RETRY' }));
    expect(h.offers.deliverForAnswer).toHaveBeenCalled();
    expect(h.sends.prepareDocument).not.toHaveBeenCalled();
    expect(h.sends.deliverForAnswer).not.toHaveBeenCalled();
  });

  it('needs the right of the coupon itself, and asks the relay about an open end first', async () => {
    const a = coupon();
    const h = harness(a, [a]);
    await h.svc.retry(dto());
    expect(h.offers.assertRight).toHaveBeenCalledWith('co', 'c1');
    expect(h.offers.settle).toHaveBeenCalledWith('co', ['c1']);
    h.offers.assertRight.mockRejectedValue(new HttpException({ errors: [{ code: 'OCC_RIGHT_CREATE' }] }, 403));
    h.offers.prepareCoupon.mockClear();
    expect((await refusal(h.svc.retry(dto()))).error).toMatchObject({ code: 'OCC_RIGHT_CREATE' });
    expect(h.offers.prepareCoupon).not.toHaveBeenCalled();
  });

  it('a coupon of another company than the login is refused as any other message', async () => {
    const a = coupon({ wml_company_id: 'other' });
    const h = harness(a, [a]);
    expect((await refusal(h.svc.retry(dto({ companyId: 'other' })))).error).toMatchObject({ code: 'AUTH_COMPANY_NOT_ALLOWED' });
    expect(h.offers.prepareCoupon).not.toHaveBeenCalled();
  });
});
