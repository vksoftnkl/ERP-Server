import { Prisma } from '@prisma/client';
import { WaRelayClient } from './wa-relay.client';
import { WaSendService, type PreparedSend } from './wa-send.service';

/** A deliver() over mocks: the store, the print engine and the relay's fetch. */
function harness(fetchImpl: jest.Mock, conn: Record<string, unknown> | null = { wacState: 'CONNECTED', wacRelayUrl: 'http://127.0.0.1:9', wacCompanyId: 'co' }) {
  const executed: string[] = [];
  const steps: { tslEvent: string; tslNotifyChannel: string | null; tslNotifyRef: string | null }[] = [];
  const tx = {
    txnStatusLog: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(async ({ data }) => {
        steps.push(data);
        return data;
      }),
    },
    deviceMaster: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const asked: unknown[][] = [];
  const stopped = { now: false };
  const prisma = {
    // the only read of deliver: isStopped
    $queryRaw: jest.fn(async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      asked.push(values.slice(1));
      return [{ stopped: stopped.now }];
    }),
    $executeRaw: jest.fn(async (strings: TemplateStringsArray) => {
      executed.push(strings.join('?'));
      return 1;
    }),
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  const store = {
    prisma,
    row: jest.fn().mockResolvedValue(conn),
    keyOf: jest.fn().mockReturnValue('relay-key'),
    noteRelayError: jest.fn(),
    fastPoll: jest.fn(),
  };
  const relay = new WaRelayClient();
  relay.fetchFn = fetchImpl as unknown as typeof fetch;
  const print = {
    renderForWhatsApp: jest.fn().mockResolvedValue({ ok: true, bytes: Buffer.from('%PDF'), versionId: 'v1', templateCode: 'X', assignmentMode: 'WHATSAPP' }),
  };
  const service = new WaSendService(store as never, {} as never, relay, print as never, {} as never);
  return { service, prisma, executed, steps, store, print, tx, asked, stopped };
}

const prepared = (): PreparedSend => ({
  wmlId: '01a1e9ef-bb41-7016-a8b9-ac751d576673',
  accYear: '2026-2027',
  companyId: 'co',
  branchId: 'br',
  kind: 'ORDER',
  trigger: 'ON_POST',
  status: 'SENDING',
  phone: '919800012345',
  phoneSource: 'TYPED',
  templateName: 'nex_order_confirm_v1',
  lang: 'en',
  langNote: null,
  errorCode: null,
  errorText: null,
  params: { customer_name: 'ZT' },
  pdf: { purposeCode: 'SALE_ORDER', docId: 'so', docAccYear: '2026-2027', params: {}, filename: 'Order-sor1.pdf' },
  doc: {
    docType: 'SALES_ORDER',
    kind: 'ORDER',
    docId: 'so',
    accYear: '2026-2027',
    companyId: 'co',
    branchId: 'br',
    refno: 'sor1',
    date: '2026-11-17',
    amount: new Prisma.Decimal(40),
    status: 'CONFIRMED',
    posted: true,
    cancelled: false,
    partyId: 'p',
    docPartyName: 'ZT',
    docPhone: '9800012345',
    vchrTypeId: 4,
    deviceId: null,
    printPurposeCode: 'SALE_ORDER',
  },
  actor: { userId: null, userName: 'VKPOS', deviceId: null, branchId: null },
});

describe('WaSendService.deliver — offline fails at once (Q12)', () => {
  it('the relay cannot be reached: FAILED WA_RELAY_UNREACHABLE on the first try, a WHATSAPP_FAILED step, nothing queued', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }));
    const h = harness(fetchImpl);
    const out = await h.service.deliver(prepared());
    expect(out).toMatchObject({ status: 'FAILED', errorCode: 'WA_RELAY_UNREACHABLE' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(h.executed.some((sql) => sql.includes("wml_status = 'FAILED'") && sql.includes("wml_status = 'SENDING'"))).toBe(true);
    expect(h.steps).toEqual([expect.objectContaining({ tslEvent: 'WHATSAPP_FAILED', tslNotifyChannel: 'WHATSAPP', tslNotifyRef: prepared().wmlId })]);
    expect(h.service.inFlight.size).toBe(0);
    expect(h.store.fastPoll).not.toHaveBeenCalled();
  });

  it('accepted: SENT (never over a status a pull already wrote), WHATSAPP_SENT step, fast polling on', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ success: true, data: { relayMsgId: '01a1e9ef-0000-7000-8000-000000000001', wamid: 'wamid.X', acceptedAt: '2026-11-17T10:00:00Z', duplicate: false } }),
    });
    const h = harness(fetchImpl);
    const out = await h.service.deliver(prepared());
    expect(out.status).toBe('SENT');
    expect(h.executed.some((sql) => sql.includes("CASE WHEN wml_status = 'SENDING' THEN 'SENT' ELSE wml_status END"))).toBe(true);
    expect(h.steps[0]).toMatchObject({ tslEvent: 'WHATSAPP_SENT' });
    expect(h.store.fastPoll).toHaveBeenCalledWith('co');
    expect(h.print.renderForWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ purposeCode: 'SALE_ORDER' }));
  });

  it('STOP is looked up for every message, after the PDF: refused, the relay not called, the step filed', async () => {
    const fetchImpl = jest.fn();
    const h = harness(fetchImpl);
    h.stopped.now = true;
    const out = await h.service.deliver({ ...prepared(), stopPartyId: 'p' });
    expect(out).toMatchObject({ status: 'FAILED', errorCode: 'WA_OPTED_OUT' });
    expect(h.asked).toEqual([['919800012345', 'p']]);
    expect(h.print.renderForWhatsApp).toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(h.steps).toEqual([expect.objectContaining({ tslEvent: 'WHATSAPP_FAILED' })]);
  });

  it('STOP cannot be looked up: not sent', async () => {
    const fetchImpl = jest.fn();
    const h = harness(fetchImpl);
    h.prisma.$queryRaw.mockRejectedValue(new Error('no such table'));
    expect((await h.service.deliver(prepared())).status).toBe('FAILED');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('no print design: FAILED WA_PDF_NO_DESIGN and the relay is not called', async () => {
    const fetchImpl = jest.fn();
    const h = harness(fetchImpl);
    h.print.renderForWhatsApp.mockResolvedValue({ ok: false, reason: 'NO_DESIGN', message: 'none' });
    const out = await h.service.deliver(prepared());
    expect(out).toMatchObject({ status: 'FAILED', errorCode: 'WA_PDF_NO_DESIGN' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('not CONNECTED any more when the send runs: FAILED WA_NOT_CONNECTED', async () => {
    const fetchImpl = jest.fn();
    const h = harness(fetchImpl, { wacState: 'DISCONNECTED', wacRelayUrl: 'x', wacCompanyId: 'co' });
    expect((await h.service.deliver(prepared())).errorCode).toBe('WA_NOT_CONNECTED');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('S3: 504 RELAY_SEND_UNCONFIRMED keeps the row SENDING: no FAILED write, no "No internet", no step, fast polling on', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 504,
      text: async () =>
        JSON.stringify({
          success: false,
          statusCode: 504,
          code: 'RELAY_SEND_UNCONFIRMED',
          message: 'not confirmed',
          errors: [{ field: 'meta', code: 'RELAY_SEND_UNCONFIRMED', message: 'x', relayMsgId: '01a1e9ef-0000-7000-8000-0000000000aa', duplicate: false }],
        }),
    });
    const h = harness(fetchImpl);
    const out = await h.service.deliver(prepared());
    expect(out).toMatchObject({ status: 'SENDING', errorCode: null, errorText: null });
    expect(h.executed.some((sql) => sql.includes("wml_status = 'FAILED'"))).toBe(false);
    expect(h.executed.some((sql) => sql.includes('wml_relay_msg_id = COALESCE(wml_relay_msg_id'))).toBe(true);
    expect(h.steps).toEqual([]);
    expect(h.store.fastPoll).toHaveBeenCalledWith('co');
    expect(h.store.noteRelayError).not.toHaveBeenCalled();
    expect(h.service.inFlight.size).toBe(0);
  });

  it('one status step per send: a step already filed for this wml_id (tsl_notify_ref) is not filed again', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }));
    const h = harness(fetchImpl);
    h.tx.txnStatusLog.findFirst.mockResolvedValueOnce({ tslSeqNo: 3 });
    await h.service.deliver(prepared());
    expect(h.steps).toEqual([]);
    expect(h.tx.txnStatusLog.findFirst.mock.calls[0][0].where).toMatchObject({ tslNotifyRef: prepared().wmlId, tslSrcDocId: 'so' });
  });

  it('a FAILED row written inside a retry\'s transaction files its step when deliver runs (after the commit)', async () => {
    const h = harness(jest.fn());
    const p = { ...prepared(), status: 'FAILED' as const, errorCode: 'WA_TEMPLATE_NOT_APPROVED', pendingStep: true };
    await expect(h.service.deliver(p)).resolves.toMatchObject({ status: 'FAILED', errorCode: 'WA_TEMPLATE_NOT_APPROVED' });
    expect(h.steps).toEqual([expect.objectContaining({ tslEvent: 'WHATSAPP_FAILED' })]);
    expect(p.pendingStep).toBe(false);
  });

  it('S5: a popup number is recorded in wml_params ($typedInPopup), which the relay never gets', async () => {
    const h = harness(jest.fn());
    const create = jest.fn().mockResolvedValue({ wmlId: 'n', wmlAccYear: '2026-2027' });
    (h.prisma as unknown as { waMessageLog: unknown }).waMessageLog = { create };
    const base = prepared();
    const row = {
      accYear: '2026-2027', companyId: 'co', branchId: 'br', kind: 'ORDER', trigger: 'MANUAL', doc: base.doc, partyId: 'p', partyName: 'ZT',
      phone: '919800099999', phoneSource: 'TYPED', templateName: 'nex_order_confirm_v1', langWanted: 'en', langSent: 'en', langNote: null,
      params: { customer_name: 'ZT' }, status: 'SENDING', settings: { ratePerMessage: new Prisma.Decimal('0.115'), rateGstPercent: new Prisma.Decimal(18) },
      actor: base.actor,
    };
    const svc = h.service as unknown as { writeRow: (r: unknown) => Promise<PreparedSend> };
    const out = await svc.writeRow({ ...row, popupPhone: true });
    expect(create.mock.calls[0][0].data.wmlParams).toEqual({ customer_name: 'ZT', $typedInPopup: true });
    expect(out.params).toEqual({ customer_name: 'ZT' });
    await svc.writeRow({ ...row, popupPhone: false });
    expect(create.mock.calls[1][0].data.wmlParams).toEqual({ customer_name: 'ZT' });
  });

  it('N8: a log row that cannot be written is logged with the document, then thrown', async () => {
    const h = harness(jest.fn());
    (h.prisma as unknown as { waMessageLog: unknown }).waMessageLog = { create: jest.fn().mockRejectedValue(new Error('no partition of relation "wa_message_log" found for row')) };
    const logged = jest.spyOn((h.service as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    const base = prepared();
    const svc = h.service as unknown as { writeRow: (r: unknown) => Promise<PreparedSend> };
    await expect(
      svc.writeRow({
        accYear: '2027-2028', companyId: 'co', branchId: 'br', kind: 'ORDER', trigger: 'ON_POST', doc: base.doc, partyId: 'p', partyName: 'ZT',
        phone: null, phoneSource: null, templateName: 'nex_order_confirm_v1', langWanted: null, langSent: null, langNote: null, params: null,
        status: 'SKIPPED', errorCode: 'WA_NO_NUMBER', settings: { ratePerMessage: null, rateGstPercent: null }, actor: base.actor,
      }),
    ).rejects.toThrow('no partition');
    expect(logged.mock.calls[0][0]).toContain('SALES_ORDER so (sor1)');
    expect(logged.mock.calls[0][0]).toContain("ensure_acc_year_partitions('2027-2028')");
  });

  it('a synchronous route answers within WA_SYNC_ANSWER_MS: a slow relay -> SENDING now, the send runs on and settles the row', async () => {
    jest.useFakeTimers();
    try {
      let answer: (v: unknown) => void = () => undefined;
      const fetchImpl = jest.fn(() => new Promise((resolve) => (answer = resolve)));
      const h = harness(fetchImpl as unknown as jest.Mock);
      const p = prepared();
      const out = h.service.deliverForAnswer(p, 12_000);
      await jest.advanceTimersByTimeAsync(12_001);
      await expect(out).resolves.toMatchObject({ status: 'SENDING', errorCode: null });
      expect(h.service.inFlight.has(p.wmlId)).toBe(true); // the sweeper leaves it alone
      answer({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { relayMsgId: '01a1e9ef-0000-7000-8000-000000000001', wamid: 'wamid.L', acceptedAt: '2026-11-17T10:00:20Z', duplicate: false } }),
      });
      await jest.advanceTimersByTimeAsync(10);
      expect(h.executed.some((sql) => sql.includes("THEN 'SENT'"))).toBe(true);
      expect(h.service.inFlight.size).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
  it('a quick send answers its real outcome', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }));
    const h = harness(fetchImpl);
    await expect(h.service.deliverForAnswer(prepared(), 12_000)).resolves.toMatchObject({ status: 'FAILED', errorCode: 'WA_RELAY_UNREACHABLE' });
  });
});

describe('WaSendService.deliver: a coupon', () => {
  const coupon = (): PreparedSend => ({
    ...prepared(),
    kind: 'COUPON',
    templateName: 'nex_coupon_general_v1',
    pdf: null,
    doc: null,
    src: { docType: 'COUPON', docId: 'c1', accYear: '2026-2027', refno: 'QC1031-4TWM7K' },
    couponCode: 'QC10314TWM7K',
  });
  const broken = (code: string) => jest.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code } }));

  it('goes without a document, with its code, and writes no status step', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, data: { relayMsgId: '01a1e9ef-0000-7000-8000-000000000001', wamid: 'w', acceptedAt: '2026-11-17T10:00:00Z' } }),
    });
    const h = harness(fetchImpl);
    expect((await h.service.deliver(coupon(), async () => null)).status).toBe('SENT');
    const form = fetchImpl.mock.calls[0][1].body as FormData;
    expect(JSON.parse(String(form.get('meta')))).toMatchObject({ couponCode: 'QC10314TWM7K' });
    expect(form.get('document')).toBeNull();
    expect(h.steps).toEqual([]);
  });

  it('the last check stops it before the relay is called', async () => {
    const fetchImpl = jest.fn();
    const out = await harness(fetchImpl).service.deliver(coupon(), async () => ({ code: 'WA_OPTED_OUT', text: 'STOP' }));
    expect(out).toMatchObject({ status: 'FAILED', errorCode: 'WA_OPTED_OUT' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a STOP after its last check still stops it', async () => {
    const fetchImpl = jest.fn();
    const h = harness(fetchImpl);
    const out = await h.service.deliver(coupon(), async () => {
      h.stopped.now = true;
      return null;
    });
    expect(out).toMatchObject({ status: 'FAILED', errorCode: 'WA_OPTED_OUT' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a cut connection leaves it SENDING (it may have gone); a refused one fails it', async () => {
    expect((await harness(broken('ECONNRESET')).service.deliver(coupon())).status).toBe('SENDING');
    expect(await harness(broken('ECONNREFUSED')).service.deliver(coupon())).toMatchObject({ status: 'FAILED', errorCode: 'WA_RELAY_UNREACHABLE' });
  });
});

describe('WaSendService.deliver: an order or a test without a clear answer is WA_MAYBE_SENT', () => {
  const answer = (status: number, body: string) => jest.fn().mockResolvedValue({ ok: status < 300, status, text: async () => body });
  const broken = (code: string) => jest.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code } }));
  const relay = (status: number, code: string) => answer(status, JSON.stringify({ success: false, code, message: 'x', errors: [] }));
  const test = (): PreparedSend => ({ ...prepared(), kind: 'TEST', pdf: null, doc: null });

  it.each([
    ['the connection was cut', () => broken('ECONNRESET'), 'WA_MAYBE_SENT'],
    ['502 without a body', () => answer(502, ''), 'WA_MAYBE_SENT'],
    ['504 without a body', () => answer(504, ''), 'WA_MAYBE_SENT'],
    ['200 that cannot be read', () => answer(200, '<html>'), 'WA_MAYBE_SENT'],
    ['the relay failed itself', () => relay(500, 'RELAY_INTERNAL'), 'WA_MAYBE_SENT'],
    ['the connection was refused', () => broken('ECONNREFUSED'), 'WA_RELAY_UNREACHABLE'],
    ['503 of a proxy', () => answer(503, ''), 'WA_RELAY_ERROR'],
    ['Meta did not answer the relay', () => relay(502, 'RELAY_META_UNREACHABLE'), 'WA_RELAY_UNREACHABLE'],
  ])('%s', async (_, fetchFn, errorCode) => {
    for (const p of [prepared(), test()]) {
      const h = harness(fetchFn());
      expect(await h.service.deliver(p)).toMatchObject({ status: 'FAILED', errorCode });
      expect(h.store.fastPoll).toHaveBeenCalledTimes(errorCode === 'WA_MAYBE_SENT' ? 1 : 0);
    }
  });

  it('accepted, but the row could not be written: may have gone; a break before the relay: not sent', async () => {
    const h = harness(answer(200, JSON.stringify({ success: true, data: { relayMsgId: '01a1e9ef-0000-7000-8000-000000000001', wamid: 'w' } })));
    h.prisma.$executeRaw.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error('db gone'));
    expect(await h.service.deliver(prepared())).toMatchObject({ status: 'FAILED', errorCode: 'WA_MAYBE_SENT' });
    expect(h.steps[0]).toMatchObject({ tslEvent: 'WHATSAPP_FAILED', tslRemarks: expect.stringContaining('may have gone') });
    const early = harness(jest.fn());
    early.print.renderForWhatsApp.mockRejectedValue(new Error('no print'));
    expect(await early.service.deliver(prepared())).toMatchObject({ status: 'FAILED', errorCode: 'WA_RELAY_ERROR' });
  });

  it('a row already SENT stays SENT in the answer whatever breaks after it', async () => {
    const h = harness(answer(200, JSON.stringify({ success: true, data: { relayMsgId: '01a1e9ef-0000-7000-8000-000000000001', wamid: 'w' } })));
    h.store.fastPoll.mockRejectedValue(new Error('db gone'));
    expect((await h.service.deliver(prepared())).status).toBe('SENT');
  });
});
