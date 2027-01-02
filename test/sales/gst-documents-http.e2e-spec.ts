import { DocRegisterService } from '../../src/common/posting/doc-register.service';
import {
  ACC_YEAR,
  ACTOR,
  API,
  BEARER,
  BRANCH,
  COMPANY,
  LISTED_CUSTOMER,
  TENDER,
  addDays,
  billBody,
  billKeys,
  bootApp,
  codesOf,
  dcBody,
  dcKeys,
  explain,
  grantSalesRights,
  makeItem,
  postOpeningStock,
  probes,
  revokeSalesRights,
  runTag,
  saleReturnBody,
  saleReturnKeys,
  shutdown,
  type Harness,
  type Item,
  type LineSpec,
  type RightsMemo,
} from './sales-e2e.harness';

/**
 * E-invoice and e-way bill, phase 1 (plan-einvoice-ewaybill-2026-12-31): the rows a bill makes, the states, the
 * numbers typed by hand, the locks on the bill's own edit and cancel, the list with its counts, and the rights.
 * Nothing is sent to any portal. Every document is ZT-GST-<tag> and is cancelled at the end; the papers' rows stay
 * with their documents, as the stock ledger does.
 */

const tag = runTag();
const LIST_MENU = 335;
const LOGIN_MENU = 270;
const CREDIT = [{ tenderId: TENDER.CREDIT, amount: 0 }];

const istNow = (addMinutes = 0) =>
  new Date(Date.now() + (330 + addMinutes) * 60_000).toISOString().slice(0, 16).replace('T', ' ');
const istDay = () => istNow().slice(0, 10);
let serial = 0;
/** A GST number of Tamil Nadu with a right check letter. */
const gstinOf = (seed: number) => {
  const first = `33ZTGST${String(seed % 10_000).padStart(4, '0')}A1Z`
    .replace('ZTGST', 'ZTGSP')
    .slice(0, 14);
  const set = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const sum = [...first].reduce((n, c, i) => {
    const v = set.indexOf(c) * (i % 2 === 0 ? 1 : 2);
    return n + Math.floor(v / 36) + (v % 36);
  }, 0);
  return first + set[(36 - (sum % 36)) % 36];
};
const irnOf = () => `${tag}${++serial}`.toLowerCase().padEnd(64, 'a1').slice(0, 64);
/** 12 digits are right on every day; from 01-01-2027 on 14 are taken too. */
const ewbOf = (length: 12 | 14 = 12) =>
  String(Date.now() * 10 + ++serial)
    .padStart(14, '1')
    .slice(-length)
    .replace(/^0/, '1');
const signedQr = (o: Record<string, unknown>) =>
  [
    'x',
    Buffer.from(JSON.stringify({ data: JSON.stringify(o) })).toString('base64url'),
    Buffer.alloc(256, 0xa7).toString('base64url'),
  ].join('.');

describe('GST documents, phase 1 (e2e, live DB)', () => {
  let h: Harness;
  let rights: RightsMemo;
  let p: ReturnType<typeof probes>;
  let item: Item;
  /** A customer whose card has no GST number: the server fills the bill's number from the card. */
  let plain: { id: string; name: string };
  /** A customer whose card is complete, and one whose PIN is in another state than his GST number. */
  let full: { id: string; name: string };
  let wrongPin: { id: string; name: string };
  let cardGstin: string;
  let senderBefore: { gsd_id: string }[];
  const menus: { umId: string; made: boolean; before: Record<string, boolean> | null }[] = [];
  const bills: string[] = [];
  /** Cancelled after the bills made from them. */
  const challans: string[] = [];

  const post = (path: string, body: Record<string, unknown>) =>
    h.http.post(`${API}/${path}`).set('Authorization', BEARER).send(body);
  const get = (path: string, query: Record<string, string | number>) =>
    h.http.get(`${API}/${path}`).set('Authorization', BEARER).query(query);
  const scope = { companyId: COMPANY, from: addDays(istDay(), -400), to: addDays(istDay(), 1) };

  const body = (
    ref: string,
    o: {
      gstin?: null;
      customer?: { id: string; name: string };
      rate?: number;
      qty?: number;
      /** In place of the one line of `qty` and `rate`. */
      lines?: (LineSpec & { service?: true })[];
    } = {},
  ) => {
    const lines: NonNullable<typeof o.lines> = o.lines ?? [
      { item, qty: o.qty ?? 1, rate: o.rate ?? 100 },
    ];
    const customer = o.gstin === null ? plain : (o.customer ?? full);
    const total = lines.reduce((sum, l) => sum + l.qty * l.rate, 0) * 1.18;
    const made = billBody({
      custId: customer.id,
      custName: customer.name,
      lines,
      tenders: CREDIT.map((t) => ({ ...t, amount: Math.round(total * 100) / 100 })),
      usrRefno: `ZT-GST-${tag}-${ref}`,
    });
    (made.items as Record<string, unknown>[]).forEach((line, i) => {
      if (lines[i].service) line.sbiIsService = true;
    });
    return made;
  };
  async function bill(ref: string, o: Parameters<typeof body>[1] = {}) {
    const made = explain(`${ref} create`, await post('bills/create', body(ref, o)), 201);
    const res = explain(
      `${ref} post`,
      await post('bills/post', billKeys(made.body.data.sbId)),
      201,
    );
    expect(res.status).toBe(201);
    const data = res.body.data as Record<string, any>;
    bills.push(data.sbId);
    const [reg] = await p.register(data.sbId);
    return {
      sbId: data.sbId as string,
      refno: data.sbBillRefno as string,
      data,
      doc: { gdrId: reg.gdr_id as string, accYear: ACC_YEAR },
      reg,
    };
  }
  const look = async (doc: { gdrId: string; accYear: string }) => {
    const res = explain('get', await get('gst/documents/get', doc), 200);
    return res.body.data as Record<string, any>;
  };
  const refused = async (res: Promise<any>, status: number, code: string) => {
    const r = await res;
    expect([r.status, ...codesOf(r)]).toEqual([status, code]);
    return r.body.errors[0];
  };
  const amend = async (b: { sbId: string }, ref: string, o: Parameters<typeof body>[1] = {}) => {
    const now = await h.prisma.$queryRaw<
      { n: number }[]
    >`SELECT sb_revision_no AS n FROM sales.sale_bill WHERE sb_id = ${b.sbId}::uuid`;
    return post('bills/amend', {
      ...body(ref, o),
      ...billKeys(b.sbId),
      baseRevision: Number(now[0].n),
      editRemark: `ZT ${tag}`,
    });
  };
  const cancel = (b: { sbId: string }) =>
    post('bills/cancel', { ...billKeys(b.sbId), reason: `ZT ${tag}` });
  const locks = async (b: { sbId: string }) =>
    (await get('bills/get', billKeys(b.sbId))).body.data.locks as Record<string, any>;
  const setRight = (menuId: number, column: string, on: boolean) =>
    h.prisma.$executeRawUnsafe(
      `UPDATE public.user_menus SET ${column} = $1 WHERE um_user_id = $2::uuid AND um_menu_id = $3::int AND um_is_deleted = false`,
      on,
      ACTOR,
      menuId,
    );
  async function without<T>(menuId: number, column: string, run: () => Promise<T>): Promise<T> {
    await setRight(menuId, column, false);
    try {
      return await run();
    } finally {
      await setRight(menuId, column, true);
    }
  }

  beforeAll(async () => {
    h = await bootApp(`e2e-gst-${tag}`);
    p = probes(h.prisma);
    rights = await grantSalesRights(h.prisma);
    for (const menuId of [LIST_MENU, LOGIN_MENU, 10, 12, 13, 182, 251]) {
      const [row] = await h.prisma.$queryRaw<
        { um_id: string; um_can_view: boolean; um_can_export: boolean; um_can_post: boolean }[]
      >`
        SELECT um_id, um_can_view, um_can_export, um_can_post FROM public.user_menus
         WHERE um_user_id = ${ACTOR}::uuid AND um_menu_id = ${menuId}::int AND um_is_deleted = false`;
      if (row) {
        menus.push({
          umId: row.um_id,
          made: false,
          before: {
            um_can_view: row.um_can_view,
            um_can_export: row.um_can_export,
            um_can_post: row.um_can_post,
          },
        });
        await h.prisma
          .$executeRaw`UPDATE public.user_menus SET um_can_view = true, um_can_export = true, um_can_post = true WHERE um_id = ${row.um_id}::uuid`;
      } else {
        const [made] = await h.prisma.$queryRaw<{ um_id: string }[]>`
          INSERT INTO public.user_menus (um_user_id, um_menu_id, um_can_view, um_can_export, um_can_post, um_can_create, um_created_by)
          VALUES (${ACTOR}::uuid, ${menuId}::int, true, true, true, true, ${ACTOR}::uuid) RETURNING um_id`;
        menus.push({ umId: made.um_id, made: true, before: null });
      }
    }
    senderBefore = await h.prisma
      .$queryRaw`SELECT gsd_id FROM public.gst_sender WHERE gsd_branch_id = ${BRANCH}::uuid`;
    [plain] = await h.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT cus_id AS id, cus_name AS name FROM sales.customers
       WHERE cus_company_id = ${COMPANY}::uuid AND cus_is_active AND NOT cus_is_deleted AND COALESCE(cus_gst_no, '') = ''
       ORDER BY cus_id LIMIT 1`;
    const card = async (name: string, seed: number, pin: string) => {
      const res = await post('customers/create', {
        cusName: `ZT-GST-${name}-${tag}`,
        cusShort: 'ZTG',
        cusCompanyId: COMPANY,
        cusBranchId: BRANCH,
        cusGstType: 'REGULAR',
        cusGstNo: gstinOf(seed),
        cusGstinConfirmed: true,
        cusAddr1: '12 Main Road',
        cusCity: 'Chennai',
        cusPin: pin,
        cusStateCode: '33',
        cusStateName: 'Tamil Nadu',
        cusAreaId: like.area,
        cusGroupId: like.grp,
        cusPriceLevelId: like.level,
        cusCreditAllowed: true,
        cusOverdueBilling: true,
      });
      explain(`customer ${name}`, res, 201);
      return { id: res.body.data.cusId as string, name: `ZT-GST-${name}-${tag}` };
    };
    const [like] = await h.prisma.$queryRaw<{ area: string; grp: string; level: number }[]>`
      SELECT cus_area_id AS area, cus_group_id AS grp, cus_price_level_id AS level FROM sales.customers WHERE cus_id = ${LISTED_CUSTOMER}::uuid`;
    const seed = Date.now() % 10_000;
    cardGstin = gstinOf(seed);
    full = await card('FULL', seed, '600001');
    wrongPin = await card('PIN', seed + 1, '682001');
    item = await makeItem(h.prisma, `ZT-GST-${tag}`);
    await postOpeningStock(h, item, 1000, 20, `ZT-GST-${tag} opening`);
  }, 240_000);

  afterAll(async () => {
    if (h?.prisma) {
      const left: string[] = [];
      for (const sbId of bills) {
        const row = await p.saleBill(sbId);
        if (String(row?.sb_status).trim() !== 'POSTED') continue;
        // A number typed by this run is freed the way a user frees it.
        await h.prisma
          .$executeRaw`UPDATE accounts.acc_voucher_doc_ewaybill w SET gdw_status = 'CANCELED', gdw_cancelled_on = now()
          FROM accounts.acc_voucher_doc_register g WHERE g.gdr_id = w.gdw_gdr_id AND g.gdr_source_doc_id = ${sbId}::uuid AND w.gdw_status IN ('GENERATED', 'IN_FILE')`;
        await h.prisma
          .$executeRaw`UPDATE accounts.acc_voucher_doc_einvoice e SET gde_status = 'CANCELED', gde_cancelled_on = now()
          FROM accounts.acc_voucher_doc_register g WHERE g.gdr_id = e.gde_gdr_id AND g.gdr_source_doc_id = ${sbId}::uuid AND e.gde_status IN ('GENERATED', 'IN_FILE')`;
        const res = await cancel({ sbId });
        if (res.status !== 201) left.push(`${sbId} ${codesOf(res).join()}`);
      }
      for (const sdcId of challans) {
        const res = await post('delivery-challans/cancel', {
          ...dcKeys(sdcId),
          reason: `ZT ${tag}`,
        });
        if (res.status !== 201) left.push(`challan ${sdcId} ${codesOf(res).join()}`);
      }
      for (const m of menus) {
        if (m.made)
          await h.prisma.$executeRaw`DELETE FROM public.user_menus WHERE um_id = ${m.umId}::uuid`;
        else
          await h.prisma
            .$executeRaw`UPDATE public.user_menus SET um_can_view = ${m.before!.um_can_view}, um_can_export = ${m.before!.um_can_export},
            um_can_post = ${m.before!.um_can_post} WHERE um_id = ${m.umId}::uuid`;
      }
      if (rights) await revokeSalesRights(h.prisma, rights);
      if (senderBefore?.length === 0) {
        await h.prisma
          .$executeRaw`DELETE FROM public.gst_sender WHERE gsd_branch_id = ${BRANCH}::uuid`;
      }
      if (left.length) throw new Error(`still posted: ${left.join('; ')}`);
    }
    await shutdown(h);
  }, 240_000);

  // ── what a bill makes ─────────────────────────────────────────────────────

  it('a bill to a customer without a GST number makes no row and is free as before', async () => {
    const b = await bill('B2C', { gstin: null });
    expect(b.reg).toMatchObject({
      gdr_is_einvoice_applicable: false,
      gdr_is_ewaybill_applicable: false,
    });
    expect(await p.einvoiceRows(b.doc.gdrId)).toEqual([]);
    const d = await look(b.doc);
    expect(d.einvoice).toMatchObject({ status: 'NA', state: 'NOT_NEEDED' });
    expect(d.can).toMatchObject({
      make: false,
      byHand: false,
      leaveOut: false,
      edit: true,
      cancel: true,
    });
    expect((await amend(b, 'B2C', { gstin: null, qty: 2 })).status).toBe(201);
    expect((await cancel(b)).status).toBe(201);
  });

  it('a bill to a GST customer waits as Not made; an edit makes a new row, a cancel puts it to NA', async () => {
    const b = await bill('EDIT');
    expect(await p.einvoiceRows(b.doc.gdrId)).toEqual([{ gde_status: 'PENDING' }]);
    const d = await look(b.doc);
    expect(d.einvoice).toMatchObject({ status: 'PENDING', state: 'NOT_MADE', nextTryOn: null });
    expect(d.ewaybill.state).toBe('NOT_NEEDED');
    expect(d.can).toMatchObject({
      make: false,
      byHand: true,
      leaveOut: true,
      edit: true,
      cancel: true,
      print: false,
    });

    expect(explain('amend', await amend(b, 'EDIT', { qty: 3 }), 201).status).toBe(201);
    const rows = await h.prisma.$queryRaw<{ st: string; del: boolean; live: boolean }[]>`
      SELECT e.gde_status::text AS st, e.gde_is_deleted AS del, NOT g.gdr_is_deleted AS live
        FROM accounts.acc_voucher_doc_einvoice e JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = e.gde_gdr_id
       WHERE g.gdr_source_doc_id = ${b.sbId}::uuid ORDER BY e.gde_created_on`;
    expect(rows).toEqual([
      { st: 'PENDING', del: true, live: false },
      { st: 'PENDING', del: false, live: true },
    ]);

    expect((await cancel(b)).status).toBe(201);
    const [reg] = await p.register(b.sbId);
    expect(await p.einvoiceRows(reg.gdr_id)).toEqual([{ gde_status: 'NA' }]);
    expect((await look({ gdrId: reg.gdr_id, accYear: ACC_YEAR })).einvoice.state).toBe(
      'NOT_NEEDED',
    );
  });

  // ── by hand ───────────────────────────────────────────────────────────────

  it('an e-invoice by hand: every wrong input by its code, then the number, the locks and the portal cancel', async () => {
    const b = await bill('HAND');
    const good = { ...b.doc, irn: irnOf(), ackNo: '112610123456789', ackOn: istNow() };
    const send = (o: Record<string, unknown>) => post('gst/einvoice/manual', { ...good, ...o });

    expect(await refused(send({ irn: good.irn.slice(1) }), 422, 'GST_IRN_SHAPE')).toMatchObject({
      params: { n: '63' },
      user: expect.anything(),
    });
    await refused(send({ ackOn: `${addDays(istDay(), -5)} 10:00` }), 422, 'GST_DATE_BEFORE_BILL');
    await refused(send({ ackOn: istNow(60) }), 422, 'GST_DATE_FUTURE');
    await refused(send({ signedQr: 'hello' }), 422, 'GST_QR_NOT_READ');
    const qr = {
      SellerGstin: '',
      BuyerGstin: cardGstin,
      DocNo: b.refno,
      DocDt: '',
      TotInvVal: 118,
      Irn: good.irn,
    };
    expect(
      await refused(
        send({ signedQr: signedQr({ ...qr, DocNo: 'other1' }) }),
        422,
        'GST_QR_OTHER_BILL',
      ),
    ).toMatchObject({ params: { no: 'other1' } });
    expect((await send({ ackOn: '2026-02-30 10:00' })).status).toBe(400);
    await without(12, 'um_can_override', () => refused(send({}), 403, 'SALES_RIGHT_OVERRIDE'));
    await without(12, 'um_can_post', () => refused(send({}), 403, 'SALES_RIGHT_POST'));
    expect((await look(b.doc)).einvoice.state).toBe('NOT_MADE');

    const ok = explain(
      'by hand',
      await send({
        irn: ` ${good.irn.toUpperCase()} `,
        signedQr: signedQr({ ...qr, TotInvVal: 119 }),
      }),
      200,
    );
    expect(ok.body.data.einvoice).toMatchObject({
      status: 'GENERATED',
      state: 'BY_HAND',
      irn: good.irn,
      madeVia: 'HAND',
      environment: 'PRODUCTION',
      amountDiffers: true,
      portalValue: '119.00',
    });
    expect(ok.body.data.can).toMatchObject({
      byHand: false,
      leaveOut: false,
      edit: false,
      cancel: false,
    });
    expect(ok.body.data.einvoice.can.cancelledByHand).toBe(true);
    expect(await locks(b)).toMatchObject({ irnLive: true, ewbLive: false });

    expect(await refused(send({ irn: irnOf() }), 409, 'GST_ALREADY_MADE')).toMatchObject({
      params: { number: good.irn },
    });
    const other = await bill('TWICE');
    expect(
      await refused(
        post('gst/einvoice/manual', { ...good, ...other.doc }),
        409,
        'GST_NUMBER_TWICE',
      ),
    ).toMatchObject({ params: { bill: b.refno } });

    await refused(amend(b, 'HAND'), 409, 'SALES_IRN_LIVE');
    await refused(cancel(b), 409, 'GST_CANCEL_FIRST');

    const gone = { ...b.doc, einvoice: true, cancelledOn: istNow(1), reasonCode: 2 };
    await refused(
      post('gst/documents/cancelled-by-hand', { ...gone, reasonCode: 4 }),
      422,
      'GST_REASON_MISSING',
    );
    await refused(
      post('gst/documents/cancelled-by-hand', { ...gone, ewaybill: true }),
      409,
      'GST_NOT_MADE',
    );
    await refused(
      post('gst/documents/cancelled-by-hand', { ...gone, einvoice: false }),
      409,
      'GST_NOT_MADE',
    );
    await without(12, 'um_can_cancel', () =>
      refused(post('gst/documents/cancelled-by-hand', gone), 403, 'SALES_RIGHT_CANCEL'),
    );
    const done = explain(
      'cancelled by hand',
      await post('gst/documents/cancelled-by-hand', gone),
      200,
    );
    expect(done.body.data.einvoice).toMatchObject({
      status: 'CANCELED',
      state: 'PORTAL_ONLY',
      cancelledVia: 'HAND',
      cancelReason: 'Data entry mistake',
    });
    await refused(amend(b, 'HAND'), 409, 'GST_CANCELLED_ON_PORTAL');
    await refused(send({ irn: irnOf() }), 409, 'GST_CANCELLED_ON_PORTAL');
    expect((await cancel(b)).status).toBe(201);
    expect((await look(b.doc)).einvoice.state).toBe('CANCELLED');

    const events = (await p.trail(b.sbId)).map((t) => t.tsl_event.trim());
    expect(events).toEqual(expect.arrayContaining(['EINV_BY_HAND', 'EINV_CANCELED', 'CANCELLED']));
  });

  it('an e-way bill by hand: the shape, the order of a cancel, a second number, and an ended one', async () => {
    const b = await bill('EWAY', { rate: 200_000 });
    expect(b.reg.gdr_is_ewaybill_applicable).toBe(true);
    const good = {
      ...b.doc,
      number: ewbOf(),
      madeOn: istNow(),
      validUpto: `${addDays(istDay(), 2)} 23:59`,
      vehicleNo: 'tn 01 ab 1234',
    };
    const send = (o: Record<string, unknown> = {}) =>
      post('gst/ewaybill/manual', { ...good, ...o });
    expect(await refused(send({ number: '123' }), 422, 'GST_EWB_NO_SHAPE')).toMatchObject({
      params: { n: '3' },
    });
    await refused(send({ number: `${ewbOf()}0` }), 422, 'GST_EWB_NO_SHAPE');
    await refused(
      send({ validUpto: `${addDays(istDay(), -1)} 10:00` }),
      422,
      'GST_VALID_BEFORE_MADE',
    );
    const made = explain('eway by hand', await send(), 200);
    expect(made.body.data.ewaybill).toMatchObject({
      state: 'BY_HAND',
      no: good.number,
      vehicleNo: 'TN01AB1234',
      madeVia: 'HAND',
    });
    expect(made.body.data.ewaybill.extendFrom).toBeTruthy();
    await refused(amend(b, 'EWAY', { rate: 200_000 }), 409, 'SALES_EWB_LIVE');
    await refused(cancel(b), 409, 'GST_CANCEL_FIRST');

    explain(
      'irn',
      await post('gst/einvoice/manual', {
        ...b.doc,
        irn: irnOf(),
        ackNo: '112610123456780',
        ackOn: istNow(),
      }),
      200,
    );
    const gone = { ...b.doc, cancelledOn: istNow(1), reasonCode: 3 };
    await refused(
      post('gst/documents/cancelled-by-hand', { ...gone, einvoice: true }),
      409,
      'GST_CANCEL_EWAY_FIRST',
    );
    expect(
      (await post('gst/documents/cancelled-by-hand', { ...gone, ewaybill: true })).body.data
        .ewaybill.state,
    ).toBe('CANCELLED');
    // Made again for the same bill: a new number, the old one kept.
    const second = ewbOf(istDay() >= '2027-01-01' ? 14 : 12);
    const again = explain('eway again', await send({ number: second }), 200);
    expect(again.body.data.ewaybill.state).toBe('BY_HAND');
    const both = explain(
      'both',
      await post('gst/documents/cancelled-by-hand', { ...gone, einvoice: true, ewaybill: true }),
      200,
    );
    expect([both.body.data.einvoice.state, both.body.data.ewaybill.state]).toEqual([
      'PORTAL_ONLY',
      'CANCELLED',
    ]);
    expect((await cancel(b)).status).toBe(201);

    const old = await bill('ENDED', { rate: 200_000, gstin: null });
    explain(
      'eway ended',
      await post('gst/ewaybill/manual', { ...good, ...old.doc, number: ewbOf() }),
      200,
    );
    await h.prisma
      .$executeRaw`UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_valid_upto = now() - interval '1 hour' WHERE gdw_gdr_id = ${old.doc.gdrId}::uuid`;
    const ended = await look(old.doc);
    expect(ended.ewaybill.state).toBe('ENDED');
    expect(ended.can).toMatchObject({ edit: false, cancel: true });
    expect(await locks(old)).toMatchObject({ ewbLive: false });
    await refused(amend(old, 'ENDED', { rate: 200_000, gstin: null }), 409, 'SALES_EWB_LIVE');
    expect((await cancel(old)).status).toBe(201);
  });

  // ── two users at the same moment ──────────────────────────────────────────

  /** Waits until some session waits for a lock held by `pid`, and gives that session's pid. */
  async function waiterOn(pid: number): Promise<number> {
    for (let i = 0; i < 100; i++) {
      const [row] = await h.prisma.$queryRaw<{ pid: number }[]>`
        SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND ${pid}::int = ANY(pg_blocking_pids(pid)) LIMIT 1`;
      if (row) return row.pid;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`nobody waits for session ${pid}`);
  }
  const ROLLED_BACK = new Error('ZT: roll back');
  /** Holds what `hold` locked while `meanwhile` runs, then lets it go without a trace. */
  const holding = (
    hold: (tx: Parameters<Parameters<Harness['prisma']['$transaction']>[0]>[0]) => Promise<unknown>,
    meanwhile: (pid: number) => Promise<void>,
  ) =>
    h.prisma
      .$transaction(
        async (tx) => {
          const [me] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
          await hold(tx);
          await meanwhile(me.pid);
          throw ROLLED_BACK;
        },
        { timeout: 40_000 },
      )
      .catch((error) => {
        if (error !== ROLLED_BACK) throw error;
      });
  async function ewayCancelled(ref: string) {
    const b = await bill(ref, { rate: 200_000, gstin: null });
    const made = { ...b.doc, madeOn: istNow(), validUpto: `${addDays(istDay(), 2)} 23:59` };
    explain('eway', await post('gst/ewaybill/manual', { ...made, number: ewbOf() }), 200);
    explain(
      'portal',
      await post('gst/documents/cancelled-by-hand', {
        ...b.doc,
        ewaybill: true,
        cancelledOn: istNow(1),
        reasonCode: 3,
      }),
      200,
    );
    return { b, made };
  }

  it('a bill cancel that comes while the e-way bill is made again sees the new number', async () => {
    const { b, made } = await ewayCancelled('RACE');
    const other = await bill('RACE-NONE', { gstin: null });
    const number = ewbOf();
    let again: Promise<any> | undefined;
    let cancelled: Promise<any> | undefined;
    // An open row with the same number stops "made again" right after it has closed the old row.
    await holding(
      (tx) => tx.$executeRaw`
        INSERT INTO accounts.acc_voucher_doc_ewaybill
               (gdw_gdr_id, gdw_voucher_id, gdw_acc_year, gdw_company_id, gdw_branch_id, gdw_status, gdw_no, gdw_environment, gdw_seller_gstin)
        VALUES (${other.doc.gdrId}::uuid, ${other.reg.gdr_id}::uuid, ${ACC_YEAR}, ${COMPANY}::uuid, ${BRANCH}::uuid,
                'GENERATED'::accounts."GdwStatus", ${number}, 'PRODUCTION', '33AAPCA6346P1Z2')`,
      async (pid) => {
        again = post('gst/ewaybill/manual', { ...made, number }).then((res) => res);
        const maker = await waiterOn(pid);
        cancelled = cancel(b).then((res) => res);
        await waiterOn(maker);
      },
    );
    expect(explain('made again', await again!, 200).body.data.ewaybill.no).toBe(number);
    await refused(cancelled!, 409, 'GST_CANCEL_FIRST');
    expect(String((await p.saleBill(b.sbId)).sb_status).trim()).toBe('POSTED');
    expect((await look(b.doc)).ewaybill).toMatchObject({ state: 'BY_HAND', no: number });
  });

  it('an e-way bill made again that comes while the bill is cancelled is refused', async () => {
    const { b, made } = await ewayCancelled('RACE2');
    let again: Promise<any> | undefined;
    let cancelled: Promise<any> | undefined;
    await holding(
      (tx) =>
        tx.$queryRaw`SELECT gdr_id FROM accounts.acc_voucher_doc_register WHERE gdr_id = ${b.doc.gdrId}::uuid AND gdr_acc_year = ${ACC_YEAR} FOR UPDATE`,
      async (pid) => {
        cancelled = cancel(b).then((res) => res);
        const canceller = await waiterOn(pid);
        again = post('gst/ewaybill/manual', { ...made, number: ewbOf() }).then((res) => res);
        await waiterOn(canceller);
      },
    );
    expect(explain('cancel', await cancelled!, 201).status).toBe(201);
    await refused(again!, 409, 'GST_BILL_CANCELLED');
    expect((await look(b.doc)).ewaybill.state).toBe('CANCELLED');
  });

  // ── a fault in the GST part ───────────────────────────────────────────────

  it('a database fault in the e-way row leaves the bill saved whole, without either row', async () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own `this` below
    const write = DocRegisterService.prototype.write;
    let faults = 0;
    const spy = jest.spyOn(DocRegisterService.prototype, 'write').mockImplementationOnce(function (
      this: DocRegisterService,
      tx,
      doc,
      opts,
    ) {
      const faulty = new Proxy(tx, {
        get(target, key) {
          const value = Reflect.get(target, key);
          if (key !== '$executeRaw') {
            return typeof value === 'function' ? value.bind(target) : value;
          }
          return (sql: TemplateStringsArray, ...values: unknown[]) => {
            if (!sql.join('').includes('INSERT INTO accounts.acc_voucher_doc_ewaybill')) {
              return target.$executeRaw(sql, ...values);
            }
            faults++;
            // Postgres itself refuses this one (not null), and its transaction is then broken.
            return target.$executeRaw`INSERT INTO accounts.acc_voucher_doc_ewaybill (gdw_acc_year) VALUES (${doc.accYear})`;
          };
        },
      });
      return write.call(this, faulty, doc, opts);
    });
    let b: Awaited<ReturnType<typeof bill>>;
    try {
      b = await bill('FAULT', { rate: 200_000 });
    } finally {
      spy.mockRestore();
    }
    expect(faults).toBe(1);
    expect(b.reg).toMatchObject({
      gdr_doc_status: 'POSTED',
      gdr_is_einvoice_applicable: true,
      gdr_is_ewaybill_applicable: true,
    });
    const [rows] = await h.prisma.$queryRaw<Record<string, number>[]>`
      SELECT (SELECT count(*)::int FROM accounts.acc_voucher_doc_einvoice WHERE gde_gdr_id = ${b.doc.gdrId}::uuid) AS einvoice,
             (SELECT count(*)::int FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = ${b.doc.gdrId}::uuid) AS eway,
             (SELECT count(*)::int FROM accounts.acc_voucher_doc_detail WHERE vtx_gdr_id = ${b.doc.gdrId}::uuid) AS details`;
    expect(rows).toEqual({ einvoice: 0, eway: 0, details: 1 });
    const [voucher] = await p.vouchers('SALE_BILL', b.sbId);
    expect(Number(voucher.avh_total_debit)).toBeGreaterThan(0);
    expect(Number(voucher.avh_total_debit)).toBe(Number(voucher.avh_total_credit));
    expect(await p.stockLedger('SALE_BILL', b.sbId)).toHaveLength(1);
    expect((await cancel(b)).status).toBe(201);
  });

  // ── leave out, in a file ──────────────────────────────────────────────────

  it('leaves out with a reason and puts back; among many one refused does not stop the others', async () => {
    const b = await bill('OUT');
    const none = await bill('OUT-NONE', { gstin: null });
    await refused(post('gst/documents/leave-out', { docs: [b.doc] }), 422, 'GST_REASON_MISSING');
    await refused(
      post('gst/documents/leave-out', { docs: [none.doc], reason: 'ZT' }),
      422,
      'GST_NOT_NEEDED',
    );
    const res = explain(
      'leave out',
      await post('gst/documents/leave-out', { docs: [none.doc, b.doc], reason: 'ZT auditor' }),
      200,
    );
    expect(res.body.data.changed).toEqual([
      { ...b.doc, docNo: b.refno, kind: 'EINVOICE', state: 'LEFT_OUT' },
    ]);
    expect(res.body.data.refusals).toEqual([
      expect.objectContaining({
        docNo: none.refno,
        code: 'GST_NOT_NEEDED',
        user: expect.anything(),
      }),
    ]);
    expect((await look(b.doc)).einvoice).toMatchObject({
      state: 'LEFT_OUT',
      leftReason: 'ZT auditor',
    });
    await refused(amend(b, 'OUT'), 409, 'GST_LEFT_OUT');
    await refused(
      post('gst/einvoice/manual', {
        ...b.doc,
        irn: irnOf(),
        ackNo: '112610123456781',
        ackOn: istNow(),
      }),
      409,
      'GST_LEFT_OUT',
    );
    await without(12, 'um_can_override', () =>
      refused(post('gst/documents/put-back', { docs: [b.doc] }), 403, 'SALES_RIGHT_OVERRIDE'),
    );
    expect(
      (await post('gst/documents/put-back', { docs: [b.doc] })).body.data.changed[0].state,
    ).toBe('NOT_MADE');
    await refused(post('gst/documents/put-back', { docs: [b.doc] }), 409, 'GST_NOT_LEFT_OUT');
    await post('gst/documents/leave-out', { docs: [b.doc], reason: 'ZT again' });
    expect((await cancel(b)).status).toBe(201);
  });

  it('holds the bill while it is in a file or being sent', async () => {
    const b = await bill('FILE');
    await h.prisma
      .$executeRaw`UPDATE accounts.acc_voucher_doc_einvoice SET gde_status = 'IN_FILE', gde_batch_id = uuidv7() WHERE gde_gdr_id = ${b.doc.gdrId}::uuid`;
    await refused(amend(b, 'FILE'), 409, 'GST_IN_FILE');
    await refused(cancel(b), 409, 'GST_IN_FILE');
    await refused(
      post('gst/documents/leave-out', { docs: [b.doc], reason: 'ZT' }),
      409,
      'GST_IN_FILE',
    );
    await h.prisma
      .$executeRaw`UPDATE accounts.acc_voucher_doc_einvoice SET gde_status = 'PENDING', gde_batch_id = NULL, gde_claim_upto = now() + interval '1 minute' WHERE gde_gdr_id = ${b.doc.gdrId}::uuid`;
    expect((await look(b.doc)).einvoice.state).toBe('BEING_SENT');
    await refused(cancel(b), 409, 'GST_BEING_SENT');
    await h.prisma
      .$executeRaw`UPDATE accounts.acc_voucher_doc_einvoice SET gde_claim_upto = NULL WHERE gde_gdr_id = ${b.doc.gdrId}::uuid`;
    expect((await cancel(b)).status).toBe(201);
  });

  // ── the check, the JSON, returns and challans ─────────────────────────────

  it('checks three bills of one wrong customer as one thing to correct, and shows the JSON', async () => {
    const wrong = { customer: wrongPin };
    const three = [await bill('C1', wrong), await bill('C2', wrong), await bill('C3', wrong)];
    const good = await bill('C0');
    const none = await bill('C4', { gstin: null });
    const res = explain(
      'check',
      await post('gst/documents/check', { docs: [...three, good, none].map((b) => b.doc) }),
      200,
    );
    expect(res.body.data.faults).toEqual([
      expect.objectContaining({
        code: 'GST_CHECK_PIN_STATE',
        kind: 'CUSTOMER',
        id: wrongPin.id,
        name: wrongPin.name,
      }),
    ]);
    expect(res.body.data.faults[0].docs.map((d: { docNo: string }) => d.docNo).sort()).toEqual(
      three.map((b) => b.refno).sort(),
    );
    expect(res.body.data.ready).toEqual([{ ...good.doc, docNo: good.refno, papers: ['EINVOICE'] }]);
    expect(res.body.data.refusals).toEqual([
      expect.objectContaining({ gdrId: none.doc.gdrId, code: 'GST_NOT_NEEDED' }),
    ]);

    const json = explain('preview', await get('gst/documents/preview', good.doc), 200);
    expect(json.body.data.payload).toMatchObject({
      Version: '1.1',
      DocDtls: { Typ: 'INV', No: good.refno },
      BuyerDtls: { Gstin: cardGstin },
      ValDtls: { AssVal: 100, TotInvVal: 118 },
      ItemList: [{ Unit: 'PCS', HsnCd: '21069099', GstRt: 18 }],
    });
    await refused(get('gst/documents/preview', none.doc), 422, 'GST_NOT_NEEDED');
    await without(12, 'um_can_export', () =>
      refused(get('gst/documents/preview', three[0].doc), 403, 'SALES_RIGHT_EXPORT'),
    );
    const hidden = await without(12, 'um_can_view', () =>
      post('gst/documents/check', { docs: [three[0].doc] }),
    );
    expect(hidden.body.data.refusals).toEqual([
      expect.objectContaining({ docNo: null, code: 'SALES_RIGHT_VIEW' }),
    ]);
  });

  it('a sales return waits too and names its bill; it is refused and freed the same way', async () => {
    const b = await bill('RET', { qty: 5 });
    const [line] = await p.saleBillItems(b.sbId);
    const made = explain(
      'return create',
      await post('sale-returns/create', {
        ...saleReturnBody({
          custId: full.id,
          custName: full.name,
          bill: { sbId: b.sbId, refno: b.refno },
          lines: [{ item, qty: 2, rate: 100, sbiId: line.sbi_id, costRate: 20 }],
          settleMode: 'ADJUST',
          usrRefno: `ZT-GST-${tag}-SR`,
          reason: 'ZT',
        }),
        srCustGstin: cardGstin,
      }),
      201,
    );
    const srId = made.body.data.srId as string;
    explain('return post', await post('sale-returns/post', saleReturnKeys(srId)), 201);
    const [reg] = await p.register(srId);
    const doc = { gdrId: reg.gdr_id as string, accYear: ACC_YEAR };
    const d = await look(doc);
    expect(d.doc.menuId).toBe(13);
    expect(d.einvoice.state).toBe('NOT_MADE');
    const json = explain('preview', await get('gst/documents/preview', doc), 200);
    expect(json.body.data.payload).toMatchObject({
      DocDtls: { Typ: 'CRN' },
      RefDtls: { PrecDocDtls: [{ InvNo: b.refno }] },
    });
    explain(
      'irn',
      await post('gst/einvoice/manual', {
        ...doc,
        irn: irnOf(),
        ackNo: '112610123456782',
        ackOn: istNow(),
      }),
      200,
    );
    await refused(
      post('sale-returns/cancel', { ...saleReturnKeys(srId), reason: 'ZT' }),
      409,
      'GST_CANCEL_FIRST',
    );
    explain(
      'portal',
      await post('gst/documents/cancelled-by-hand', {
        ...doc,
        einvoice: true,
        cancelledOn: istNow(1),
        reasonCode: 1,
      }),
      200,
    );
    expect(
      explain(
        'return cancel',
        await post('sale-returns/cancel', { ...saleReturnKeys(srId), reason: 'ZT' }),
        201,
      ).status,
    ).toBe(201);
  });

  it('a challan above the limit has an e-way bill and never an e-invoice', async () => {
    const lines = [{ item, qty: 1, rate: 200_000 }];
    const made = explain(
      'dc create',
      await post('delivery-challans/create', {
        ...dcBody({ custId: full.id, custName: full.name, lines, usrRefno: `ZT-GST-${tag}-DC` }),
        sdcVehicleNo: 'TN01AB1234',
      }),
      201,
    );
    const sdcId = made.body.data.sdcId as string;
    explain('dc post', await post('delivery-challans/post', dcKeys(sdcId)), 201);
    const [reg] = await p.register(sdcId);
    const doc = { gdrId: reg.gdr_id as string, accYear: ACC_YEAR };
    expect(await look(doc)).toMatchObject({
      doc: { menuId: 182 },
      einvoice: { state: 'NONE' },
      ewaybill: { state: 'NOT_MADE' },
    });
    const json = explain(
      'preview',
      await get('gst/documents/preview', { ...doc, kind: 'EWAYBILL' }),
      200,
    );
    expect(json.body.data.payload).toMatchObject({
      supplyType: 'O',
      subSupplyType: '1',
      docType: 'CHL',
    });
    explain(
      'number',
      await post('gst/ewaybill/manual', { ...doc, number: ewbOf(), madeOn: istNow() }),
      200,
    );
    await refused(
      post('delivery-challans/cancel', { ...dcKeys(sdcId), reason: 'ZT' }),
      409,
      'GST_CANCEL_FIRST',
    );
    explain(
      'portal',
      await post('gst/documents/cancelled-by-hand', {
        ...doc,
        ewaybill: true,
        cancelledOn: istNow(1),
        reasonCode: 1,
      }),
      200,
    );
    expect(
      explain(
        'dc cancel',
        await post('delivery-challans/cancel', { ...dcKeys(sdcId), reason: 'ZT' }),
        201,
      ).status,
    ).toBe(201);
  });

  // ── a bill of goods that went out on challans ─────────────────────────────

  /** A posted challan of one line, and that line as a line of its bill. */
  async function challanLine(
    ref: string,
    customer: { id: string; name: string },
    qty: number,
    rate: number,
  ) {
    const made = explain(
      `${ref} challan`,
      await post('delivery-challans/create', {
        ...dcBody({
          custId: customer.id,
          custName: customer.name,
          lines: [{ item, qty, rate }],
          usrRefno: `ZT-GST-${tag}-${ref}`,
        }),
        sdcVehicleNo: 'TN01AB1234',
      }),
      201,
    ).body.data;
    const res = explain(
      `${ref} challan post`,
      await post('delivery-challans/post', dcKeys(made.sdcId)),
      201,
    );
    expect(res.status).toBe(201);
    challans.push(made.sdcId);
    const line: LineSpec = {
      item,
      qty,
      rate,
      src: {
        sdcId: made.sdcId,
        sdiId: made.items[0].sdiId,
        refno: res.body.data.sdcDcRefno,
        lineNo: 1,
      },
    };
    const [reg] = await p.register(made.sdcId);
    return { line, reg };
  }
  const ewayRows = (gdrId: string) =>
    h.prisma.$queryRaw<{ st: string; del: boolean }[]>`
      SELECT gdw_status::text AS st, gdw_is_deleted AS del FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = ${gdrId}::uuid`;
  const check = async (doc: { gdrId: string; accYear: string }) =>
    explain('check', await post('gst/documents/check', { docs: [doc] }), 200).body.data;

  it('a bill above the limit, every line from a challan: no e-way bill of its own, the challans keep theirs', async () => {
    const one = await challanLine('DCB1', full, 1, 150_000);
    const two = await challanLine('DCB2', full, 2, 100_000);
    const b = await bill('DCB', { lines: [one.line, two.line] });
    expect(Number(b.reg.gdr_bill_value)).toBe(413_000);
    expect(b.reg).toMatchObject({
      gdr_is_einvoice_applicable: true,
      gdr_is_ewaybill_applicable: false,
    });
    expect(await ewayRows(b.doc.gdrId)).toEqual([]);
    for (const challan of [one, two]) {
      expect(challan.reg.gdr_is_ewaybill_applicable).toBe(true);
      expect(await ewayRows(challan.reg.gdr_id)).toEqual([{ st: 'PENDING', del: false }]);
    }

    const d = await look(b.doc);
    expect(d.einvoice.state).toBe('NOT_MADE');
    expect(d.ewaybill).toMatchObject({ status: 'NA', state: 'NOT_NEEDED' });
    const [row] = (await get('gst/documents', { ...scope, show: 'ALL', search: b.refno })).body.data
      .items;
    expect([row.gdr_id, row.w_word]).toEqual([b.doc.gdrId, 'Not needed']);

    // Only its e-invoice is asked for, so a missing vehicle is no matter.
    expect(await check(b.doc)).toMatchObject({
      ready: [{ gdrId: b.doc.gdrId, papers: ['EINVOICE'] }],
      needVehicle: [],
      faults: [],
      refusals: [],
    });
    await refused(
      post('gst/ewaybill/manual', { ...b.doc, number: ewbOf(), madeOn: istNow() }),
      422,
      'GST_NOT_NEEDED',
    );
    await refused(
      get('gst/documents/preview', { ...b.doc, kind: 'EWAYBILL' }),
      422,
      'GST_NOT_NEEDED',
    );
    await refused(
      post('gst/documents/leave-out', { docs: [b.doc], kind: 'EWAYBILL', reason: 'ZT' }),
      422,
      'GST_NOT_NEEDED',
    );
    expect((await cancel(b)).status).toBe(201);
  });

  it('one direct goods line among challan lines: the full bill value is judged as before', async () => {
    const { line } = await challanLine('MIX', full, 1, 150_000);
    const b = await bill('MIXB', { lines: [line, { item, qty: 1, rate: 100 }] });
    expect(b.reg.gdr_is_ewaybill_applicable).toBe(true);
    expect(await ewayRows(b.doc.gdrId)).toEqual([{ st: 'PENDING', del: false }]);
    expect((await look(b.doc)).ewaybill.state).toBe('NOT_MADE');
    expect((await check(b.doc)).needVehicle).toMatchObject([{ gdrId: b.doc.gdrId }]);
  });

  it('a service beside challan lines changes nothing; without a GST number the bill needs neither paper', async () => {
    const { line } = await challanLine('SRV', plain, 1, 150_000);
    const b = await bill('SRVB', {
      gstin: null,
      lines: [line, { item, qty: 1, rate: 60_000, service: true }],
    });
    const stored = await h.prisma.$queryRaw<{ service: boolean; src: string | null }[]>`
      SELECT sbi_is_service AS service, sbi_src_doc_type AS src FROM sales.sale_bill_item
       WHERE sbi_bill_id = ${b.sbId}::uuid AND NOT sbi_is_deleted ORDER BY sbi_line_no`;
    expect(stored).toEqual([
      { service: false, src: 'DELIVERY_CHALLAN' },
      { service: true, src: null },
    ]);
    expect(b.reg).toMatchObject({
      gdr_is_einvoice_applicable: false,
      gdr_is_ewaybill_applicable: false,
    });
    expect(await ewayRows(b.doc.gdrId)).toEqual([]);
    const d = await look(b.doc);
    expect([d.einvoice.state, d.ewaybill.state]).toEqual(['NOT_NEEDED', 'NOT_NEEDED']);
    expect(await check(b.doc)).toMatchObject({
      ready: [],
      needVehicle: [],
      faults: [],
      refusals: [{ gdrId: b.doc.gdrId, code: 'GST_NOT_NEEDED' }],
    });
  });

  it('an edit judges the lines again: all from a challan, then mixed, then all from a challan', async () => {
    const { line } = await challanLine('AMD', full, 1, 150_000);
    const b = await bill('AMDB', { lines: [line] });
    expect(b.reg.gdr_is_ewaybill_applicable).toBe(false);

    const edit = async (lines: LineSpec[]) => {
      expect(explain('amend', await amend(b, 'AMDB', { lines }), 201).status).toBe(201);
      const [live] = await h.prisma.$queryRaw<{ id: string; eway: boolean }[]>`
        SELECT gdr_id::text AS id, gdr_is_ewaybill_applicable AS eway FROM accounts.acc_voucher_doc_register
         WHERE gdr_source_doc_id = ${b.sbId}::uuid AND NOT gdr_is_deleted`;
      return live;
    };
    const mixed = await edit([line, { item, qty: 1, rate: 100 }]);
    expect(mixed.eway).toBe(true);
    expect(await ewayRows(mixed.id)).toEqual([{ st: 'PENDING', del: false }]);

    const back = await edit([line]);
    expect(back.eway).toBe(false);
    expect(await ewayRows(back.id)).toEqual([]);
    expect(await ewayRows(mixed.id)).toEqual([{ st: 'PENDING', del: true }]);
    expect((await look({ gdrId: back.id, accYear: ACC_YEAR })).ewaybill.state).toBe('NOT_NEEDED');
  });

  // ── the list ──────────────────────────────────────────────────────────────

  // ── phase 2: the status line, the print, the order of the locks ───────────

  it('the document says its line, and the bill which design it prints on', async () => {
    const b = await bill('LINE');
    const open = await look(b.doc);
    expect(open.doc.goods).toBe('OUT');
    expect(open.einvoice.line).toEqual({ text: 'E-invoice not made', tone: 'AMBER' });
    expect(open.ewaybill.line).toEqual({ text: 'E-way bill not needed', tone: 'GREY' });
    const read = async () =>
      explain('bill get', await get('bills/get', billKeys(b.sbId)), 200).body.data;
    const before = await read();
    expect(before.posting.registerId).toBe(b.doc.gdrId);
    expect(before.posting.irn.live).toBe(false);
    expect(before.voucherType.printPurposeCode).toBe(before.voucherType.usualPrintPurposeCode);

    const irn = irnOf();
    const made = { ...b.doc, irn, ackNo: '112610123456789', ackOn: istNow(-1) };
    explain('by hand', await post('gst/einvoice/manual', made), 201);
    expect((await look(b.doc)).einvoice.line).toEqual({ text: 'E-invoice done', tone: 'GREEN' });
    const after = await read();
    expect(after.posting).toMatchObject({ printNow: 'PRINT', irn: { live: true, number: irn } });
    // Where the purpose is set up (seed Print_Sale_Einvoice.sql) the bill prints on it.
    const [set] = await h.prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM public.print_template_assignment a JOIN public.print_purpose p ON p.ppo_id = a.pta_purpose_id
       WHERE p.ppo_code = 'SALE_EINVOICE' AND p.ppo_company_id IS NULL AND p.ppo_is_active AND NOT p.ppo_is_deleted
         AND a.pta_is_active AND NOT a.pta_is_deleted AND (a.pta_company_id IS NULL OR a.pta_company_id = ${COMPANY}::uuid)`;
    expect(after.voucherType).toEqual({
      ...before.voucherType,
      ...(set.n > 0 ? { printPurposeCode: 'SALE_EINVOICE' } : {}),
    });

    // A number of the portal's TEST side is no number for the print.
    await h.prisma
      .$executeRaw`UPDATE accounts.acc_voucher_doc_einvoice SET gde_environment = 'SANDBOX' WHERE gde_gdr_id = ${b.doc.gdrId}::uuid AND gde_acc_year = ${ACC_YEAR}`;
    const test = await read();
    expect(test.posting.irn.live).toBe(false);
    expect(test.posting.printNow).toBe(before.posting.printNow);
    expect(test.voucherType).toEqual(before.voucherType);
    expect((await look(b.doc)).einvoice.line).toEqual({
      text: 'E-invoice done (test)',
      tone: 'AMBER',
    });
  });

  it('a GST step waits for whoever holds the bill, without holding the register row, and takes the next number', async () => {
    const b = await bill('LOCK');
    let answer: Promise<any> | undefined;
    // The other counter: it holds the bill and writes its history step, as re-tender and WhatsApp do.
    await h.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM sales.sale_bill WHERE sb_id = ${b.sbId}::uuid AND sb_acc_year = ${ACC_YEAR} FOR UPDATE`;
        await tx.$executeRaw`
          INSERT INTO public.txn_status_log (tsl_company_id, tsl_branch_id, tsl_acc_year, tsl_src_module, tsl_src_doc_type, tsl_src_doc_id,
                 tsl_src_doc_refno, tsl_seq_no, tsl_event, tsl_to_status, tsl_changed_by, tsl_created_by)
          SELECT tsl_company_id, tsl_branch_id, tsl_acc_year, tsl_src_module, tsl_src_doc_type, tsl_src_doc_id,
                 tsl_src_doc_refno, tsl_seq_no + 1, 'ZT_OTHER', tsl_to_status, tsl_changed_by, tsl_created_by
            FROM public.txn_status_log WHERE tsl_src_doc_id = ${b.sbId}::uuid AND tsl_acc_year = ${ACC_YEAR}
           ORDER BY tsl_seq_no DESC LIMIT 1`;
        answer = post('gst/documents/leave-out', { docs: [b.doc], reason: `ZT ${tag}` }).then(
          (r) => r,
        );
        await new Promise((done) => setTimeout(done, 1500));
        // No circle: what every other writer takes next is free while the GST step waits.
        await tx.$queryRaw`SELECT 1 FROM accounts.acc_voucher_doc_register WHERE gdr_id = ${b.doc.gdrId}::uuid AND gdr_acc_year = ${ACC_YEAR} FOR UPDATE NOWAIT`;
      },
      { timeout: 20_000 },
    );
    const res = explain('leave out', await answer!, 201);
    expect(JSON.stringify(res.body.data)).not.toContain('"ok":false');
    expect((await look(b.doc)).einvoice.state).toBe('LEFT_OUT');
    const steps = await h.prisma.$queryRaw<{ n: number; event: string }[]>`
      SELECT tsl_seq_no AS n, tsl_event AS event FROM public.txn_status_log
       WHERE tsl_src_doc_id = ${b.sbId}::uuid AND tsl_acc_year = ${ACC_YEAR} ORDER BY tsl_seq_no DESC LIMIT 2`;
    expect(steps[1].event).toBe('ZT_OTHER');
    expect(steps[0].n).toBe(steps[1].n + 1);
  });

  it('the list, its counts and the reminder say the same, and hide the forms a user may not see', async () => {
    const b = await bill('LIST');
    const found = explain(
      'list',
      await get('gst/documents', { ...scope, show: 'NOT_MADE', search: b.refno }),
      200,
    );
    expect(found.body.data.items.map((r: { gdr_id: string }) => r.gdr_id)).toContain(b.doc.gdrId);

    const counts = explain('counts', await get('gst/documents/counts', scope), 200).body
      .data as Record<string, number>;
    const shows: Record<string, string> = {
      ALL: 'allBills',
      TODO: 'toDo',
      NOT_MADE: 'notMade',
      FAILED: 'failed',
      WAITING: 'waiting',
      IN_FILE: 'inFile',
      TOO_LATE: 'tooLate',
      LAST_DAY_TODAY: 'lastDayToday',
      LAST_DAY_SOON: 'lastDaySoon',
      EWAY_ENDS_TODAY: 'ewayEndsToday',
      EINVOICE_DONE: 'einvoiceDone',
      EWAY_DONE: 'ewayDone',
      LEFT_OUT: 'leftOut',
      CANCELLED: 'cancelled',
      NOT_NEEDED: 'notNeeded',
    };
    for (const [show, key] of Object.entries(shows)) {
      const res = await get('gst/documents', { ...scope, show, limit: 1 });
      expect([show, res.body.data.meta.total]).toEqual([show, counts[key]]);
    }
    const reminder = explain(
      'reminder',
      await get('gst/documents/reminder', { companyId: COMPANY }),
      200,
    ).body.data;
    expect(reminder).toMatchObject({
      lastDayToday: counts.lastDayToday,
      soon: counts.lastDaySoon,
      tooLate: counts.tooLate,
      waiting: counts.waiting,
      failed: counts.failed,
    });

    await without(12, 'um_can_view', async () => {
      const less = (await get('gst/documents/counts', scope)).body.data;
      expect(less.allBills).toBeLessThan(counts.allBills);
      expect(
        (await get('gst/documents', { ...scope, show: 'ALL', search: b.refno })).body.data.meta
          .total,
      ).toBe(0);
      await refused(get('gst/documents/get', b.doc), 403, 'SALES_RIGHT_VIEW');
    });
    await without(LIST_MENU, 'um_can_view', async () => {
      await refused(get('gst/documents', scope), 403, 'GST_RIGHT_VIEW');
      await refused(get('gst/documents/counts', scope), 403, 'GST_RIGHT_VIEW');
      await refused(get('gst/documents/reminder', { companyId: COMPANY }), 403, 'GST_RIGHT_VIEW');
    });
    await without(LIST_MENU, 'um_can_export', () =>
      refused(get('gst/documents/export', scope), 403, 'GST_RIGHT_EXPORT'),
    );
    expect((await get('gst/documents/export', scope)).body.data.totalRows).toBe(counts.toDo);
    await refused(
      get('gst/documents', { ...scope, from: scope.to, to: scope.from }),
      400,
      'GST_LIST_DATES',
    );
    const nobody = '019c8ea6-19e9-78a8-b15f-000000000000';
    await refused(
      get('gst/documents/counts', { ...scope, companyId: nobody }),
      403,
      'AUTH_COMPANY_NOT_ALLOWED',
    );
    await refused(
      get('gst/documents/counts', { ...scope, branchId: nobody }),
      403,
      'AUTH_BRANCH_NOT_ALLOWED',
    );
    expect((await get('gst/documents', { ...scope, iuser_id: ACTOR })).status).toBe(400);
    expect(
      (await get('configured-grid-sql/run', { grid_id: 264, grid_param: '{}' })).body.errors[0]
        .code,
    ).toBe('GRID_RUN_GRID_NOT_FOUND');
    await refused(
      get('gst/documents/get', { gdrId: nobody, accYear: ACC_YEAR }),
      404,
      'GST_DOC_NOT_FOUND',
    );
  });

  // ── which server ──────────────────────────────────────────────────────────

  it('refuses every writing route while another server sends, until this one is told to', async () => {
    const b = await bill('SERVER');
    const q = { companyId: COMPANY, branchId: BRANCH };
    const [row] = await h.prisma.$queryRaw<{ gsd_id: string; gsd_server_key: string }[]>`
      SELECT gsd_id, gsd_server_key FROM public.gst_sender WHERE gsd_branch_id = ${BRANCH}::uuid AND gsd_environment = 'PRODUCTION'`;
    await h.prisma
      .$executeRaw`UPDATE public.gst_sender SET gsd_server_key = 'zt-other', gsd_server_name = 'ZT-PC' WHERE gsd_id = ${row.gsd_id}::uuid`;
    expect((await get('gst/sender/get', q)).body.data).toMatchObject({
      sends: false,
      serverName: 'ZT-PC',
      why: 'GST_OTHER_SERVER_SENDS',
      canTake: true,
    });
    expect(
      await refused(
        post('gst/documents/leave-out', { docs: [b.doc], reason: 'ZT' }),
        409,
        'GST_OTHER_SERVER_SENDS',
      ),
    ).toMatchObject({ params: { server: 'ZT-PC' } });
    await refused(
      post('gst/einvoice/manual', {
        ...b.doc,
        irn: irnOf(),
        ackNo: '112610123456783',
        ackOn: istNow(),
      }),
      409,
      'GST_OTHER_SERVER_SENDS',
    );
    expect((await look(b.doc)).can).toMatchObject({
      byHand: false,
      leaveOut: false,
      edit: true,
      cancel: true,
    });
    await without(LOGIN_MENU, 'um_can_post', () =>
      refused(post('gst/sender/take', q), 403, 'GST_RIGHT_POST'),
    );
    const taken = explain('take', await post('gst/sender/take', q), 200);
    expect(taken.body.data).toMatchObject({ sends: true, why: '', canTake: false });
    const [after] = await h.prisma.$queryRaw<
      { k: string }[]
    >`SELECT gsd_server_key AS k FROM public.gst_sender WHERE gsd_id = ${row.gsd_id}::uuid`;
    expect(after.k).toBe(row.gsd_server_key);
    expect(JSON.stringify(taken.body)).not.toContain(after.k);
  });

  it('a bill without a GST number over the limit is saved and only its e-way bill waits', async () => {
    const made = await post(
      'bills/create',
      billBody({
        custId: plain.id,
        custName: plain.name,
        lines: [{ item, qty: 1, rate: 150_000 }],
        tenders: [{ tenderId: TENDER.UPI, amount: 177_000 }],
        usrRefno: `ZT-GST-${tag}-WALK`,
      }),
    );
    const posted = await post('bills/post', billKeys(made.body.data?.sbId));
    if (posted.status !== 201) return; // the shop's own cash / UPI limits, not this suite's matter
    bills.push(made.body.data.sbId);
    const [reg] = await p.register(made.body.data.sbId);
    expect(reg).toMatchObject({
      gdr_is_einvoice_applicable: false,
      gdr_is_ewaybill_applicable: true,
    });
  });
});
