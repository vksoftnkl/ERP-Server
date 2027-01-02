import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import { WaDocumentService } from './wa-document.service';
import { WaSendService, type PreparedSend } from './wa-send.service';
import { WaStore } from './wa-store.service';

/** A Sales Bill on WhatsApp (plan Shared/Prathap/whatsapp/sales-bill-sending-2027-01-01): what goes, what does not, and the look before it. */
type Row = Record<string, unknown>;

const CUST = '01a00000-0000-7000-8000-00000000000c';
const DEVICE = '01a00000-0000-7000-8000-00000000000d';

const billRow = (over: Row = {}): Row => ({
  sb_branch_id: 'br',
  sb_bill_refno: 'bil/11598',
  sb_bill_date: new Date('2027-01-01T00:00:00Z'),
  sb_bill_amt: new Prisma.Decimal('123456.5'),
  sb_status: 'POSTED',
  sb_cust_id: CUST,
  sb_cust_name: 'ZT Typed Name',
  sb_cust_phone: null,
  sb_vchr_type_id: 3,
  sb_device_id: DEVICE,
  sb_revision_no: 2,
  einvoice_pending: false,
  gde_status: null,
  gde_environment: null,
  gde_irn: null,
  ...over,
});
const ledger = (over: Row = {}): Row => ({
  led_id: CUST,
  led_name: 'ZT Ramesh Stores',
  led_whatsapp_no: '90000 54321',
  led_phone1: null,
  led_phone2: null,
  led_wa_lang: null,
  led_wa_reminders_off_on: null,
  led_wa_all_off_on: null,
  ...over,
});
const template = (lang: string, status = 'APPROVED') => ({
  name: 'nex_bill_v1',
  lang,
  status,
  params: ['customer_name', 'bill_no', 'bill_date', 'bill_amount', 'branch_phone'],
  headerKind: 'DOCUMENT',
});

interface World {
  bill: Row | null;
  /** The bill as `billMoved` finds it, after the PDF. */
  later: Row;
  led: Row;
  stopped: boolean;
  walkIn: (scope: Row) => string | null;
  conn: Row | null;
  offline: boolean;
  messages: Row[];
  templates: ReturnType<typeof template>[];
  onPost: boolean;
  design: 'JSON_BANDS' | 'ESCPOS_TEXT' | null;
  /** sales.print_before_einvoice */
  before: string | null;
}

function harness(over: Partial<World> = {}) {
  const w: World = {
    bill: billRow(),
    later: { status: 'POSTED', revision: 2 },
    led: ledger(),
    stopped: false,
    walkIn: () => null,
    conn: { wacState: 'CONNECTED', wacRelayUrl: 'http://127.0.0.1:9', wacCompanyId: 'co', wacMsgLimit: 250 },
    offline: false,
    messages: [],
    templates: [template('en'), template('ta')],
    onPost: false,
    design: 'JSON_BANDS',
    before: null,
    ...over,
  };
  const rows: Row[] = [];
  const order: string[] = [];
  const steps: Row[] = [];
  const queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
    const sql = strings.join('?');
    if (sql.includes('FOR NO KEY UPDATE')) {
      order.push('lock');
      return [{ sb_status: w.later.status }];
    }
    if (sql.includes('AS einvoice_pending')) return w.bill ? [w.bill] : [];
    if (sql.includes('AS revision')) return [w.later];
    if (sql.includes('acc_voucher_types')) return [];
    if (sql.includes('FROM accounts.acc_ledger_master\n')) return [w.led];
    if (sql.includes('wa_stopped_number')) return [{ stopped: w.stopped }];
    if (sql.includes('br_phone')) return [{ phone: '0422 2222222' }];
    if (sql.includes('FROM public.wa_message_log')) return w.messages;
    throw new Error(`unexpected SQL: ${sql}`);
  });
  const prisma = {
    $queryRaw: queryRaw,
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) =>
      fn({
        $queryRaw: queryRaw,
        txnStatusLog: {
          findFirst: jest.fn(async () => {
            order.push('read');
            return null;
          }),
          create: jest.fn(async ({ data }) => {
            order.push('write');
            steps.push(data);
            return data;
          }),
        },
        deviceMaster: { findFirst: jest.fn().mockResolvedValue(null) },
      }),
    ),
    waMessageLog: {
      create: jest.fn(async ({ data }: { data: Row }) => {
        rows.push(data);
        return { wmlId: 'new', wmlAccYear: '2026-2027' };
      }),
    },
    printPurpose: { findFirst: jest.fn().mockResolvedValue({ ppoId: 'ppo' }) },
    printTemplateVersion: { findUnique: jest.fn(async () => ({ ptvEngine: w.design })) },
  };
  const store = {
    prisma,
    row: jest.fn(async () => w.conn),
    offlineSite: () => w.offline,
    assertMainServer: WaStore.prototype.assertMainServer,
    assertCompany: WaStore.prototype.assertCompany,
    loginCompanyId: () => 'co',
    right: jest.fn(),
    templates: jest.fn(async () => w.templates),
    usedToday: jest.fn().mockResolvedValue(12),
    accYearOn: jest.fn().mockResolvedValue('2026-2027'),
    istToday: () => '2027-01-01',
    keyOf: () => 'key',
    fastPoll: jest.fn(),
  };
  const settings = {
    read: jest.fn().mockResolvedValue({ defaultLanguage: 'en', fallbackClickToChat: true, ratePerMessage: null, rateGstPercent: null }),
    goesOnPost: jest.fn(async () => w.onPost),
  };
  const relay = { send: jest.fn().mockResolvedValue({ wamid: 'w', relayMsgId: null, acceptedAt: '2027-01-01T10:00:00Z' }) };
  const print = { renderForWhatsApp: jest.fn().mockResolvedValue({ ok: true, bytes: Buffer.from('%PDF'), versionId: 'v1' }) };
  const appSettings = {
    resolveEffective: jest.fn(async (scope: Row) => [
      { asdKey: 'sales.default_customer_id', value: w.walkIn(scope) },
      ...(w.before ? [{ asdKey: 'sales.print_before_einvoice', value: w.before }] : []),
    ]),
  };
  const sends = new WaSendService(store as never, settings as never, relay as never, print as never, appSettings as never);
  const assignments = {
    resolve: jest.fn(async () => ({ publishedRevId: 'v1', ptaTemplateName: 'Sale Invoice A5', ptaTemplateCode: 'SALE_INVOICE_A5' })),
  };
  const documents = new WaDocumentService(store as never, settings as never, sends, assignments as never);
  const prepare = (trigger: 'MANUAL' | 'ON_POST' | 'RETRY' = 'MANUAL', more: Row = {}) =>
    sends.prepareDocument({
      companyId: 'co', docType: 'SALE_BILL', docId: 'sb', docAccYear: '2026-2027', trigger,
      actor: { userId: null, userName: 'VKPOS', deviceId: null, branchId: null }, ...more,
    });
  const look = () => documents.look({ companyId: 'co', docType: 'SALE_BILL', docId: 'sb', docAccYear: '2026-2027' });
  return { w, sends, prepare, look, rows, steps, order, store, prisma, relay, print, appSettings, assignments };
}

const codeOf = async (p: Promise<unknown>): Promise<[number, string, string]> => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(HttpException);
  const [d] = ((e as HttpException).getResponse() as { errors: { code: string; field: string }[] }).errors;
  return [(e as HttpException).getStatus(), d.code, d.field];
};

describe('a bill is prepared', () => {
  it('with its 5 values, Bill-<no>.pdf, the design of its type, and its revision in the log only', async () => {
    const h = harness();
    const p = (await h.prepare()) as PreparedSend;
    const params = {
      customer_name: 'ZT Ramesh Stores', bill_no: 'bil/11598', bill_date: '01-01-2027', bill_amount: '1,23,456.50', branch_phone: '0422 2222222',
    };
    expect(p).toMatchObject({ kind: 'BILL', status: 'SENDING', templateName: 'nex_bill_v1', phone: '919000054321', phoneSource: 'WHATSAPP' });
    expect(p.params).toEqual(params);
    expect(p.pdf).toMatchObject({ purposeCode: 'SALE_INVOICE', filename: 'Bill-bil-11598.pdf', docId: 'sb' });
    expect(h.rows[0]).toMatchObject({ wmlKind: 'BILL', wmlSrcDocType: 'SALE_BILL', wmlVchrTypeId: 3, wmlParams: { ...params, $docRevision: 2 } });
    await h.sends.deliver(p);
    expect(h.relay.send.mock.calls[0][2].params).toEqual(params);
  });

  it('number: card WhatsApp, phone 1, phone 2, then the bill; a typed one before all', async () => {
    const cards: [Row, Row, string, string][] = [
      [{}, {}, '919000054321', 'WHATSAPP'],
      [{ led_whatsapp_no: null, led_phone1: '9000011111', led_phone2: '9000022222' }, {}, '919000011111', 'PHONE1'],
      [{ led_whatsapp_no: '0422 222222', led_phone2: '9000022222' }, {}, '919000022222', 'PHONE2'],
      [{ led_whatsapp_no: null }, { sb_cust_phone: '9000033333' }, '919000033333', 'TYPED'],
    ];
    for (const [card, bill, phone, phoneSource] of cards) {
      const h = harness({ led: ledger(card), bill: billRow(bill) });
      expect(await h.prepare()).toMatchObject({ phone, phoneSource });
    }
    const h = harness();
    expect(await h.prepare('MANUAL', { bodyPhone: '90000 99999' })).toMatchObject({ phone: '919000099999', phoneSource: 'TYPED' });
    expect(h.rows[0].wmlParams).toMatchObject({ $typedInPopup: true, $docRevision: 2 });
  });

  it('walk-in: judged for the PC the bill was made on; only the number on the bill, and the name typed on it', async () => {
    const walkIn = (scope: Row) => (scope.deviceId === DEVICE ? CUST : null);
    const h = harness({ walkIn, bill: billRow({ sb_cust_phone: '9000033333' }) });
    const p = (await h.prepare()) as PreparedSend;
    expect(h.appSettings.resolveEffective).toHaveBeenCalledWith({ companyId: 'co', branchId: 'br', deviceId: DEVICE });
    expect(p).toMatchObject({ phone: '919000033333', phoneSource: 'TYPED', stopPartyId: null });
    expect(p.params.customer_name).toBe('ZT Typed Name');
    // an old bill with no usable device id: the branch's
    const old = harness({ walkIn, bill: billRow({ sb_device_id: 'POS-1' }) });
    expect(await old.prepare()).toMatchObject({ phoneSource: 'WHATSAPP' });
    expect(old.appSettings.resolveEffective).toHaveBeenCalledWith({ companyId: 'co', branchId: 'br', deviceId: undefined });
  });
});

describe('a bill is refused by hand, and nothing is logged', () => {
  it.each<[string, Partial<World>, Row, [number, string, string]]>([
    ['not there', { bill: null }, {}, [404, 'WA_DOC_NOT_FOUND', 'docId']],
    ['a draft or a held one', { bill: billRow({ sb_status: 'DRAFT' }) }, {}, [409, 'WA_DOC_NOT_POSTED', 'docId']],
    ['cancelled or void', { bill: billRow({ sb_status: 'CANCELLED' }) }, {}, [409, 'WA_DOC_CANCELLED', 'docId']],
    ['no number', { led: ledger({ led_whatsapp_no: null }) }, {}, [409, 'WA_NO_NUMBER', 'phone']],
    ['no customer, even with a typed number', { bill: billRow({ sb_cust_id: null }) }, { bodyPhone: '9000099999' }, [409, 'WA_NO_NUMBER', 'phone']],
    ['a landline on the card', { led: ledger({ led_whatsapp_no: '04222222222' }) }, {}, [400, 'WA_BAD_NUMBER', 'phone']],
    ['a wrong number typed', {}, { bodyPhone: '12345' }, [400, 'WA_BAD_NUMBER', 'phone']],
    ['STOP', { stopped: true }, {}, [409, 'WA_OPTED_OUT', 'docId']],
    ['the e-invoice is not made', { bill: billRow({ einvoice_pending: true }) }, {}, [409, 'WA_EINVOICE_PENDING', 'confirmWithoutIrn']],
    ['not connected', { conn: { wacState: 'DISCONNECTED' } }, {}, [409, 'WA_NOT_CONNECTED', 'companyId']],
    ['not activated', { conn: null }, {}, [409, 'WA_NOT_ACTIVATED', 'companyId']],
    ['an offline branch', { offline: true }, {}, [409, 'WA_SITE_OFFLINE', 'request']],
  ])('%s', async (_, world, more, want) => {
    const h = harness(world);
    expect(await codeOf(h.prepare('MANUAL', more))).toEqual(want);
    expect(h.rows).toEqual([]);
  });

  it('without the e-invoice it goes when the user says so', async () => {
    const h = harness({ bill: billRow({ einvoice_pending: true }) });
    expect(await h.prepare('MANUAL', { confirmWithoutIrn: true })).toMatchObject({ status: 'SENDING' });
  });
});

describe('a bill by itself', () => {
  it('no number, or no customer: nothing, no log line', async () => {
    for (const world of [{ led: ledger({ led_whatsapp_no: null }) }, { bill: billRow({ sb_cust_id: null, sb_cust_phone: '9000033333' }) }]) {
      const h = harness(world);
      expect(await h.prepare('ON_POST')).toEqual({ noNumber: true });
      expect(h.rows).toEqual([]);
    }
  });

  it.each<[string, Partial<World>, string]>([
    ['a landline', { led: ledger({ led_whatsapp_no: '04222222222' }) }, 'WA_BAD_NUMBER'],
    ['STOP', { stopped: true }, 'WA_OPTED_OUT'],
    ['the e-invoice is not made', { bill: billRow({ einvoice_pending: true }) }, 'WA_EINVOICE_PENDING'],
  ])('%s: not sent, one log line', async (_, world, errorCode) => {
    const h = harness(world);
    expect(await h.prepare('ON_POST')).toMatchObject({ status: 'SKIPPED', errorCode });
    expect(h.rows).toEqual([expect.objectContaining({ wmlStatus: 'SKIPPED', wmlErrorCode: errorCode, wmlTrigger: 'ON_POST' })]);
  });

  it('not connected: the post says so, nothing logged', async () => {
    const h = harness({ conn: null });
    expect(await h.prepare('ON_POST')).toEqual({ notConnected: true, fallbackClickToChat: true });
    expect(h.rows).toEqual([]);
  });
});

describe('a bill is delivered', () => {
  it('its history step locks the bill first, then looks, then writes, with the status it has by then', async () => {
    const h = harness();
    const p = (await h.prepare()) as PreparedSend;
    h.relay.send.mockImplementation(async () => {
      h.w.later = { status: 'CANCELLED', revision: 2 }; // cancelled while the relay was asked
      return { wamid: 'w', relayMsgId: null, acceptedAt: null };
    });
    expect(await h.sends.deliver(p)).toMatchObject({ status: 'SENT' });
    expect(h.order).toEqual(['lock', 'read', 'read', 'write']); // filed already? · the last number · the step
    expect(h.steps[0]).toMatchObject({ tslEvent: 'WHATSAPP_SENT', tslSrcDocType: 'SALE_BILL', tslFromStatus: 'CANCELLED', tslToStatus: 'CANCELLED' });
  });

  it.each([
    ['cancelled', { status: 'CANCELLED', revision: 2 }, 'WA_DOC_CANCELLED'],
    ['edited', { status: 'POSTED', revision: 3 }, 'WA_DOC_CHANGED'],
  ])('%s while its PDF was made: it does not go, and may be sent again freely', async (_, later, errorCode) => {
    const h = harness();
    const p = (await h.prepare()) as PreparedSend;
    h.w.later = later;
    expect(await h.sends.deliver(p)).toMatchObject({ status: 'FAILED', errorCode });
    expect(h.print.renderForWhatsApp).toHaveBeenCalled();
    expect(h.relay.send).not.toHaveBeenCalled();
  });
});

describe('the history step and another writer of the same number (unique clash)', () => {
  const clash = (raw = false) =>
    raw
      ? new Prisma.PrismaClientKnownRequestError('raw', { code: 'P2010', clientVersion: 'x', meta: { code: '23505', message: 'ux_tsl_doc_seq' } })
      : new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x', meta: { target: ['tsl_seq_no'] } });

  /** Sends with the first transactions of the step failing. */
  async function sendWith(errors: Error[]) {
    const h = harness();
    const p = (await h.prepare()) as PreparedSend;
    const warn = jest.spyOn((h.sends as unknown as { logger: { warn: (m: string) => void } }).logger, 'warn').mockImplementation(() => undefined);
    h.prisma.$transaction.mockClear();
    for (const e of errors) h.prisma.$transaction.mockRejectedValueOnce(e);
    return { h, warn, out: await h.sends.deliver(p) };
  }

  it.each([['P2002', false], ['raw 23505', true]])('%s: once more, with everything read again; then it is written', async (_, raw) => {
    const { h, warn, out } = await sendWith([clash(raw)]);
    expect(out).toMatchObject({ status: 'SENT' });
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(h.order).toEqual(['lock', 'read', 'read', 'write']);
    expect(h.steps).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('a second clash is only logged: the message stays sent', async () => {
    const { h, warn, out } = await sendWith([clash(), clash()]);
    expect(out).toMatchObject({ status: 'SENT', errorCode: null });
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(h.steps).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(h.relay.send).toHaveBeenCalledTimes(1);
  });

  it('any other failure is not tried again', async () => {
    const { h, warn } = await sendWith([new Error('connection lost')]);
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('sales.print_before_einvoice and a bill that waits for its e-invoice', () => {
  const waits = (gde_status: string | null, over: Row = {}) => billRow({ einvoice_pending: true, gde_status, ...over });

  it.each(['PENDING', 'FAILED', 'REJECTED', 'IN_FILE'])('STOP, %s: not by hand, not again, not by itself, whatever is confirmed', async (status) => {
    const h = harness({ before: 'STOP', bill: waits(status) });
    for (const trigger of ['MANUAL', 'RETRY'] as const) {
      for (const confirmWithoutIrn of [false, true]) {
        expect(await codeOf(h.prepare(trigger, { confirmWithoutIrn }))).toEqual([409, 'WA_EINVOICE_STOP', 'docId']);
      }
    }
    expect(h.rows).toEqual([]);
    expect(await h.look()).toMatchObject({ canSend: false, cannotSendCode: 'WA_EINVOICE_STOP', einvoicePending: true, einvoiceStop: true });
    expect(h.appSettings.resolveEffective).toHaveBeenCalledWith({ companyId: 'co', branchId: 'br' }, expect.anything());
    expect(await h.prepare('ON_POST', { confirmWithoutIrn: true })).toMatchObject({ status: 'SKIPPED', errorCode: 'WA_EINVOICE_STOP' });
    expect(h.rows).toEqual([expect.objectContaining({ wmlStatus: 'SKIPPED', wmlErrorCode: 'WA_EINVOICE_STOP' })]);
    expect(h.relay.send).not.toHaveBeenCalled();
  });

  it.each<[string, string | null, string | null]>([
    ['not installed', null, 'PENDING'],
    ['ASK', 'ASK', 'PENDING'],
    ['ALLOW', 'ALLOW', 'PENDING'],
    ['STOP, cancelled on the portal', 'STOP', 'CANCELED'],
    ['STOP, no e-invoice row', 'STOP', null],
  ])('%s: asks, and goes with a yes', async (_, before, status) => {
    const h = harness({ before, bill: waits(status) });
    expect(await h.look()).toMatchObject({ canSend: true, cannotSendCode: null, einvoicePending: true, einvoiceStop: false });
    expect(await codeOf(h.prepare())).toEqual([409, 'WA_EINVOICE_PENDING', 'confirmWithoutIrn']);
    expect(await h.prepare('ON_POST')).toMatchObject({ status: 'SKIPPED', errorCode: 'WA_EINVOICE_PENDING' });
    expect(await h.prepare('MANUAL', { confirmWithoutIrn: true })).toMatchObject({ status: 'SENDING' });
  });

  it('STOP: a bill with its e-invoice, or one that needs none, goes', async () => {
    const made = { einvoice_pending: false, gde_status: 'GENERATED', gde_environment: 'PRODUCTION', gde_irn: 'a'.repeat(64) };
    for (const bill of [billRow(made), billRow()]) {
      const h = harness({ before: 'STOP', bill });
      expect(await h.look()).toMatchObject({ canSend: true, einvoiceStop: false });
      expect(await h.prepare()).toMatchObject({ status: 'SENDING' });
    }
  });
});

describe('STOP without a usable number', () => {
  it.each([['no number', null], ['a landline', '04222222222']])('%s: the look and the press say the same', async (_, led_whatsapp_no) => {
    const h = harness({ stopped: true, led: ledger({ led_whatsapp_no }) });
    expect(await h.look()).toMatchObject({ canSend: false, cannotSendCode: 'WA_OPTED_OUT', stopped: true });
    expect(await codeOf(h.prepare())).toEqual([409, 'WA_OPTED_OUT', 'docId']);
    expect(h.rows).toEqual([]);
  });
});

describe('the look before a send', () => {
  const message = (over: Row = {}): Row => ({
    wml_id: 'm', wml_acc_year: '2026-2027', wml_status: 'DELIVERED', wml_trigger: 'ON_POST', wml_phone: '919000054321', wml_error_code: null,
    wml_error_text: null, wml_params: { $docRevision: 2 }, wml_sent_on: new Date('2027-01-01T11:42:00Z'), wml_failed_on: null,
    wml_created_on: new Date('2027-01-01T11:41:58Z'), ...over,
  });

  it('a bill never sent', async () => {
    const h = harness({ templates: [template('en'), template('ta', 'PENDING')] });
    expect(await h.look()).toEqual({
      connected: true, siteOffline: false, fallbackClickToChat: true, onPost: false, canSend: true, cannotSendCode: null, cannotSendReason: null,
      phone: '9000054321', phoneSource: 'CARD_WHATSAPP', isWalkIn: false, stopped: false, lang: 'en',
      langs: [{ code: 'en', approved: true }, { code: 'ta', approved: false }],
      designName: 'Sale Invoice A5', usedToday: 12, messagingLimit: 250, einvoicePending: false, einvoiceStop: false, last: null,
    });
    expect(h.store.right).toHaveBeenCalledWith(12, 'view', expect.any(String));
    expect(h.rows).toEqual([]);
    expect(h.relay.send).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<World>, string]>([
    ['offline branch', { offline: true }, 'WA_SITE_OFFLINE'],
    ['not activated', { conn: null }, 'WA_NOT_ACTIVATED'],
    ['not connected', { conn: { wacState: 'CONNECTING', wacMsgLimit: null } }, 'WA_NOT_CONNECTED'],
    ['draft', { bill: billRow({ sb_status: 'DRAFT' }) }, 'WA_DOC_NOT_POSTED'],
    ['cancelled', { bill: billRow({ sb_status: 'CANCELLED' }) }, 'WA_DOC_CANCELLED'],
    ['no number', { led: ledger({ led_whatsapp_no: null }) }, 'WA_NO_NUMBER'],
    ['landline', { led: ledger({ led_whatsapp_no: '04222222222' }) }, 'WA_BAD_NUMBER'],
    ['STOP', { stopped: true }, 'WA_OPTED_OUT'],
    ['no approved message', { templates: [] }, 'WA_TEMPLATE_NOT_APPROVED'],
    ['a roll design only', { design: 'ESCPOS_TEXT' }, 'WA_PDF_NO_DESIGN'],
    ['one still going', { messages: [message({ wml_status: 'SENDING', wml_sent_on: null })] }, 'WA_RETRY_NOT_ALLOWED'],
  ])('cannot send: %s', async (_, world, cannotSendCode) => {
    setErrorWording([{ code: cannotSendCode, variant: '', lang: 'en', title: 't', line: 'The line.', todo: 'd' }], '1');
    expect(await harness(world).look()).toMatchObject({ canSend: false, cannotSendCode, cannotSendReason: 'The line.' });
    setErrorWording([], null);
  });

  it('English wanted, only Tamil approved: open, on Tamil; neither: closed, on the one wanted', async () => {
    expect(await harness({ templates: [template('en', 'PENDING'), template('ta')] }).look()).toMatchObject({
      canSend: true, cannotSendCode: null, lang: 'ta', langs: [{ code: 'en', approved: false }, { code: 'ta', approved: true }],
    });
    expect(await harness({ templates: [template('en', 'PENDING')] }).look()).toMatchObject({ canSend: false, cannotSendCode: 'WA_TEMPLATE_NOT_APPROVED', lang: 'en' });
  });

  it('no e-invoice, or sent already: can send, the box asks', async () => {
    const l = await harness({ bill: billRow({ einvoice_pending: true }), messages: [message()] }).look();
    expect(l).toMatchObject({ canSend: true, einvoicePending: true });
    expect(l.last).toEqual({
      wmlId: 'm', accYear: '2026-2027', status: 'DELIVERED', phone: '9000054321', at: '2027-01-01T11:42:00.000Z', trigger: 'ON_POST',
      errorCode: null, reason: null, changedSince: false,
    });
  });

  it('changedSince: what went is an older revision; a failed try after it changes nothing', async () => {
    const old = message({ wml_params: { $docRevision: 1 } });
    const failed = message({ wml_id: 'f', wml_status: 'FAILED', wml_error_code: 'WA_RELAY_UNREACHABLE', wml_error_text: 'no answer', wml_params: { $docRevision: 2 } });
    for (const [messages, changedSince, id] of [[[old], true, 'm'], [[failed, old], true, 'f'], [[failed], false, 'f'], [[message(), old], false, 'm'], [[message({ wml_params: null })], false, 'm']] as const) {
      expect((await harness({ messages: [...messages] }).look()).last).toMatchObject({ changedSince, wmlId: id });
    }
  });

  it('another company than the login, and a bill that is not there', async () => {
    const h = harness({ bill: null });
    expect(await codeOf(h.look())).toEqual([404, 'WA_DOC_NOT_FOUND', 'docId']);
    h.store.loginCompanyId = () => 'other';
    expect(await codeOf(h.look())).toEqual([403, 'AUTH_COMPANY_NOT_ALLOWED', 'companyId']);
  });
});
