import { CancelQuestionService } from '../../src/common/posting/cancel-question';
import { grantMenuRights, restoreMenuRights, type MenuRightsMemo } from '../helpers/menu-rights';
import {
  ACC_YEAR,
  ACTOR,
  API,
  BEARER,
  BRANCH,
  COMPANY,
  DEVICE_ID,
  GODOWN,
  LISTED_CUSTOMER,
  LISTED_CUSTOMER_NAME,
  TENDER,
  billBody,
  billKeys,
  bootApp,
  codesOf,
  dcBody,
  dcKeys,
  dcReturnBody,
  dcReturnKeys,
  explain,
  makeItem,
  postOpeningStock,
  probes,
  runTag,
  saleReturnBody,
  saleReturnKeys,
  shutdown,
  today,
  type Harness,
  type Item,
} from './sales-e2e.harness';

/**
 * "Can this document be cancelled, apart from its living number?" (GET gst/documents/cancel-question) for the sales
 * bill, sale return, challan and challan return. For every reason: the question, "cancelled on the portal" and the
 * real cancel give the same refusal, with the number alive, and the question writes nothing.
 *
 * It closes the accounting year and the day of the test branch and puts them back, so it runs on a PRIVATE COPY of
 * the database only, never on ERP.
 */
const PRIVATE = (process.env.DATABASE_URL ?? '').split('?')[0].split('/').pop() !== 'ERP';
const tag = runTag();
const REASON = `ZT ${tag}`;

interface Doc {
  kind: 'bill' | 'return' | 'challan' | 'challan return';
  id: string;
  gdrId: string;
  cancel: () => PromiseLike<any>;
}
type Undo = () => Promise<unknown>;

(PRIVATE ? describe : describe.skip)('GST: can it be cancelled apart from its number (e2e)', () => {
  let h: Harness;
  let rights: MenuRightsMemo;
  let item: Item;
  let few: Item;
  let reasonId: string;
  let serial = 0;

  const sql = (q: string, ...v: unknown[]) => h.prisma.$executeRawUnsafe(q, ...v);
  const rows = <T = Record<string, any>>(q: string, ...v: unknown[]) =>
    h.prisma.$queryRawUnsafe<T[]>(q, ...v);
  const post = (path: string, body: Record<string, unknown>) =>
    h.http.post(`${API}/${path}`).set('Authorization', BEARER).send(body);
  const done = async (label: string, path: string, body: Record<string, unknown>) => {
    const res = explain(label, await post(path, body), 201);
    expect(res.status).toBe(201);
    return res.body.data as Record<string, any>;
  };
  const ask = async (d: Doc) => {
    const res = await h.http
      .get(`${API}/gst/documents/cancel-question`)
      .set('Authorization', BEARER)
      .query({ gdrId: d.gdrId, accYear: ACC_YEAR });
    expect(explain('question', res, 200).status).toBe(200);
    return res.body.data as Record<string, any>;
  };
  const byHand = (d: Doc, more: Record<string, unknown> = {}) =>
    post('gst/documents/cancelled-by-hand', {
      gdrId: d.gdrId,
      accYear: ACC_YEAR,
      ewaybill: true,
      cancelledOn: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' '),
      reasonCode: 2,
      ...more,
    });
  const states = async (d: Doc) =>
    (
      await rows(
        `SELECT (SELECT gdr_doc_status::text FROM accounts.acc_voucher_doc_register WHERE gdr_id = $1::uuid) AS doc,
                (SELECT gdw_status::text FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = $1::uuid AND NOT gdw_is_deleted) AS eway`,
        d.gdrId,
      )
    )[0];
  /** Every table: its rows and the youngest transaction that wrote one of them. A row lock does not count. */
  async function print(): Promise<string> {
    const tables = await rows<{ t: string }>(
      `SELECT format('%I.%I', schemaname, tablename) AS t FROM pg_tables
        WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`,
    );
    const out: string[] = [];
    for (let i = 0; i < tables.length; i += 60) {
      const part = tables
        .slice(i, i + 60)
        .map(
          ({ t }) =>
            `SELECT '${t}' AS t, count(*)::text AS n, coalesce(max(xmin::text::bigint), 0)::text AS x FROM ONLY ${t}`,
        );
      for (const r of await rows(part.join(' UNION ALL '))) out.push(`${r.t} ${r.n} ${r.x}`);
    }
    return out.join('\n');
  }
  const openTransactions = async () =>
    Number(
      (
        await rows(`SELECT count(*)::int AS n FROM pg_stat_activity
                     WHERE datname = current_database() AND pid <> pg_backend_pid() AND state LIKE 'idle in transaction%'`)
      )[0].n,
    );

  /** A living e-way bill number on the document, made just now. */
  async function number(sourceDocId: string): Promise<string> {
    const [reg] = await rows(
      `SELECT gdr_id::text AS id, gdr_voucher_id::text AS voucher FROM accounts.acc_voucher_doc_register
        WHERE gdr_source_doc_id = $1::uuid AND gdr_is_deleted = false`,
      sourceDocId,
    );
    await sql(
      `INSERT INTO accounts.acc_voucher_doc_ewaybill (gdw_gdr_id, gdw_voucher_id, gdw_acc_year, gdw_company_id, gdw_branch_id, gdw_status)
       SELECT $1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, 'PENDING'
        WHERE NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = $1::uuid AND NOT gdw_is_deleted)`,
      reg.id,
      reg.voucher,
      ACC_YEAR,
      COMPANY,
      BRANCH,
    );
    await sql(
      `UPDATE accounts.acc_voucher_doc_ewaybill
          SET gdw_status = 'GENERATED', gdw_no = $2, gdw_environment = 'PRODUCTION', gdw_seller_gstin = '33AAPCA6346P1Z2',
              gdw_generated_on = date_trunc('minute', now())
        WHERE gdw_gdr_id = $1::uuid AND NOT gdw_is_deleted`,
      reg.id,
      `${Date.now()}${++serial}`.slice(-12),
    );
    return reg.id as string;
  }

  const block = (of: Item) =>
    sql(
      `INSERT INTO stock.stock_track_policy (stp_company_id, stp_scope, stp_scope_id, stp_allow_negative, stp_effective_from)
       VALUES ($1::uuid, 'ITEM', $2::uuid, 'BLOCK', '2026-04-01')`,
      COMPANY,
      of.itemId,
    );

  async function bill(ref: string, of: Item = item, qty = 2, extra: Record<string, unknown> = {}) {
    const made = await done(
      `${ref} create`,
      'bills/create',
      billBody({
        custId: LISTED_CUSTOMER,
        custName: LISTED_CUSTOMER_NAME,
        lines: [{ item: of, qty, rate: 100 }],
        tenders: [{ tenderId: TENDER.CREDIT, amount: qty * 118 }],
        usrRefno: `ZT-GSTQ-${tag}-${ref}`,
        extra,
      }),
    );
    const data = await done(`${ref} post`, 'bills/post', billKeys(made.sbId));
    const doc: Doc = {
      kind: 'bill',
      id: made.sbId,
      gdrId: await number(made.sbId),
      cancel: () => post('bills/cancel', { ...billKeys(made.sbId), reason: REASON }),
    };
    return { doc, refno: data.sbBillRefno as string, sbiId: data.items[0].sbiId as string };
  }
  async function giveBack(
    ref: string,
    b: Awaited<ReturnType<typeof bill>>,
    of: Item = item,
  ): Promise<Doc> {
    const made = await done(
      `${ref} create`,
      'sale-returns/create',
      saleReturnBody({
        custId: LISTED_CUSTOMER,
        custName: LISTED_CUSTOMER_NAME,
        bill: { sbId: b.doc.id, refno: b.refno },
        lines: [{ item: of, qty: 1, rate: 100, sbiId: b.sbiId, costRate: 20 }],
        settleMode: 'ADJUST',
        usrRefno: `ZT-GSTQ-${tag}-${ref}`,
        reason: 'ZT',
      }),
    );
    await done(`${ref} post`, 'sale-returns/post', saleReturnKeys(made.srId));
    return {
      kind: 'return',
      id: made.srId,
      gdrId: await number(made.srId),
      cancel: () => post('sale-returns/cancel', { ...saleReturnKeys(made.srId), reason: REASON }),
    };
  }
  async function challan(ref: string, of: Item = item) {
    const made = await done(`${ref} create`, 'delivery-challans/create', {
      ...dcBody({
        custId: LISTED_CUSTOMER,
        custName: LISTED_CUSTOMER_NAME,
        lines: [{ item: of, qty: 2, rate: 100 }],
        usrRefno: `ZT-GSTQ-${tag}-${ref}`,
      }),
      sdcVehicleNo: 'TN01AB1234',
    });
    await done(`${ref} post`, 'delivery-challans/post', dcKeys(made.sdcId));
    const doc: Doc = {
      kind: 'challan',
      id: made.sdcId,
      gdrId: await number(made.sdcId),
      cancel: () => post('delivery-challans/cancel', { ...dcKeys(made.sdcId), reason: REASON }),
    };
    return { doc, sdiId: made.items[0].sdiId as string };
  }
  async function challanReturn(
    ref: string,
    dc: Awaited<ReturnType<typeof challan>>,
    of: Item = item,
  ): Promise<Doc> {
    const made = await done(`${ref} create`, 'dc-returns/create', {
      ...dcReturnBody({
        sdcId: dc.doc.id,
        lines: [{ item: of, qty: 1, rate: 100, sdiId: dc.sdiId, costRate: 20 }],
        usrRefno: `ZT-GSTQ-${tag}-${ref}`,
        reason: 'ZT',
      }),
      sdrReasonId: reasonId,
    });
    await done(`${ref} post`, 'dc-returns/post', dcReturnKeys(made.sdrId));
    return {
      kind: 'challan return',
      id: made.sdrId,
      gdrId: await number(made.sdrId),
      cancel: () => post('dc-returns/cancel', { ...dcReturnKeys(made.sdrId), reason: REASON }),
    };
  }

  /** The reason holds: the question, the portal record and the cancel all say it, and nothing is written. */
  async function refusedWith(d: Doc, code: string, o: { byHand?: string; cancel?: string } = {}) {
    const before = await states(d);
    const a = await ask(d);
    expect({
      kind: d.kind,
      possible: a.possible,
      codes: a.refusals.map((r: any) => r.code),
    }).toEqual({
      kind: d.kind,
      possible: false,
      codes: [code],
    });
    expect(a).toMatchObject({ asked: true, warnings: [] });
    expect(a.refusals[0].message).toBeTruthy();

    const hand = await byHand(d);
    expect([hand.status, ...codesOf(hand)]).toEqual(
      o.byHand ? [403, o.byHand] : [409, code, 'GST_BILL_STAYS'],
    );
    if (!o.byHand) expect(hand.body.errors[0].message).toBe(a.refusals[0].message);

    const real = await d.cancel();
    expect(codesOf(real)).toEqual([o.cancel ?? code]);
    if (!o.cancel) {
      expect(real.body.errors[0]).toMatchObject({
        field: a.refusals[0].field,
        message: a.refusals[0].message,
      });
    }
    expect(await states(d)).toEqual(before);
    return a;
  }
  async function free(d: Doc) {
    const a = await ask(d);
    expect({ kind: d.kind, possible: a.possible, by: a.by, refusals: a.refusals }).toEqual({
      kind: d.kind,
      possible: true,
      by: 'CANCEL',
      refusals: [],
    });
    return a;
  }
  async function during(undo: Undo, run: () => Promise<unknown>) {
    try {
      await run();
    } finally {
      await undo();
    }
  }

  let b: Awaited<ReturnType<typeof bill>>;
  let plain: Doc[];

  beforeAll(async () => {
    h = await bootApp(`e2e-gstq-${tag}`);
    rights = await grantMenuRights(h.prisma, [12, 13, 182, 251, 305, 273], ACTOR);
    reasonId = (
      await rows(`SELECT srm_id::text AS id FROM stock.stock_reason_master
                   WHERE srm_code = 'DCR_OTHER' AND srm_is_deleted = false AND srm_company_id IS NULL`)
    )[0].id;
    // The copy may name another test server as the sender of the branch.
    await sql(`DELETE FROM public.gst_sender WHERE gsd_branch_id = $1::uuid`, BRANCH);
    item = await makeItem(h.prisma, `ZT-GSTQ-${tag}`);
    few = await makeItem(h.prisma, `ZT-GSTQF-${tag}`);
    await postOpeningStock(h, item, 200, 20, `ZT-GSTQ-${tag} opening`);
    await postOpeningStock(h, few, 4, 20, `ZT-GSTQF-${tag} opening`);
    await block(few);
    b = await bill('ALL');
    const returned = await bill('SRB');
    const sent = await challan('DCRB');
    plain = [
      b.doc,
      await giveBack('SR', returned),
      (await challan('DC')).doc,
      await challanReturn('DCR', sent),
    ];
  }, 240_000);

  afterAll(async () => {
    if (h?.prisma && rights) await restoreMenuRights(h.prisma, rights);
    await shutdown(h);
  }, 60_000);

  it('only the number stands in the way: possible, the number named, nothing written and nothing held', async () => {
    for (const d of plain) {
      await ask(d); // what a first call sets up once
      const before = await print();
      const a = await free(d);
      expect(a.warnings.map((w: any) => w.code)).toEqual(['GST_CANCEL_FIRST']);
      expect(await print()).toBe(before);
      expect(await openTransactions()).toBe(0);
      expect(codesOf(await d.cancel())).toEqual(['GST_CANCEL_FIRST']);
      expect(await print()).toBe(before);
    }
  }, 240_000);

  it('the portal will not take the cancel any more: possible here, the passed time named', async () => {
    for (const d of plain) {
      await sql(
        `UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_generated_on = now() - interval '40 days' WHERE gdw_gdr_id = $1::uuid`,
        d.gdrId,
      );
      await during(
        () =>
          sql(
            `UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_generated_on = date_trunc('minute', now()) WHERE gdw_gdr_id = $1::uuid`,
            d.gdrId,
          ),
        async () =>
          expect((await free(d)).warnings.map((w: any) => w.code)).toEqual([
            'SALES_EWB_WINDOW_PASSED',
          ]),
      );
    }
  });

  it('a closed accounting year refuses all four', async () => {
    const year = (to: string) =>
      sql(
        `UPDATE public.fiscal_years SET fy_status = $3 WHERE comp_id = $1::uuid AND fy_year_name = $2`,
        COMPANY,
        ACC_YEAR,
        to,
      );
    await year('CLOSED');
    await during(
      () => year('OPEN'),
      async () => {
        const before = await print();
        for (const d of plain) await ask(d);
        expect(await print()).toBe(before);
        for (const d of plain) await refusedWith(d, 'VCH_YEAR_CLOSED');
      },
    );
  }, 120_000);

  it('a closed day refuses all four', async () => {
    const [day] = await rows(
      `SELECT tbd_id::text AS id, tbd_status AS status, tbd_closed_on AS "on", tbd_closed_by::text AS by FROM accounts.till_business_day
        WHERE tbd_branch_id = $1::uuid AND tbd_business_date = $2::date AND NOT tbd_is_deleted`,
      BRANCH,
      today(),
    );
    if (day) {
      await sql(
        `UPDATE accounts.till_business_day SET tbd_status = 'CLOSED', tbd_closed_on = now(), tbd_closed_by = $2::uuid WHERE tbd_id = $1::uuid`,
        day.id,
        ACTOR,
      );
    } else {
      await sql(
        `INSERT INTO accounts.till_business_day (tbd_company_id, tbd_branch_id, tbd_acc_year, tbd_business_date, tbd_status, tbd_opened_by, tbd_closed_on, tbd_closed_by, tbd_created_by)
         VALUES ($1::uuid, $2::uuid, $3, $4::date, 'CLOSED', $5::uuid, now(), $5::uuid, $6)`,
        COMPANY,
        BRANCH,
        ACC_YEAR,
        today(),
        ACTOR,
        REASON,
      );
    }
    await during(
      () =>
        day
          ? sql(
              `UPDATE accounts.till_business_day SET tbd_status = $2, tbd_closed_on = $3::timestamptz, tbd_closed_by = $4::uuid WHERE tbd_id = $1::uuid`,
              day.id,
              day.status,
              day.on,
              day.by,
            )
          : sql(`DELETE FROM accounts.till_business_day WHERE tbd_created_by = $1`, REASON),
      async () => {
        for (const d of plain) await refusedWith(d, 'SALES_DAY_CLOSED');
      },
    );
  }, 120_000);

  it('goods frozen by a stock count refuse all four, found only in the reversal', async () => {
    const [count] = await rows(
      `SELECT svh_id::text AS id, svh_status::text AS status, svh_freeze_stock AS freeze, svh_freeze_from AS a, svh_freeze_to AS z,
              svh_to_godown_id::text AS "to", svh_from_godown_id::text AS "from"
         FROM stock.stock_voucher WHERE svh_voucher_type = 'PHYSICAL' AND svh_branch_id = $1::uuid LIMIT 1`,
      BRANCH,
    );
    const set = (
      status: string,
      freeze: boolean,
      a: unknown,
      z: unknown,
      from: string | null,
      to: string | null,
    ) =>
      sql(
        `UPDATE stock.stock_voucher SET svh_status = $2, svh_freeze_stock = $3, svh_freeze_from = $4::timestamptz, svh_freeze_to = $5::timestamptz,
                svh_from_godown_id = $6::uuid, svh_to_godown_id = $7::uuid WHERE svh_id = $1::uuid`,
        count.id,
        status,
        freeze,
        a,
        z,
        from,
        to,
      );
    const hour = 3_600_000;
    await set(
      'DRAFT',
      true,
      new Date(Date.now() - 24 * hour),
      new Date(Date.now() + 24 * hour),
      GODOWN,
      null,
    );
    await during(
      () => set(count.status, count.freeze, count.a, count.z, count.from, count.to),
      async () => {
        for (const d of plain) {
          const a = await ask(d);
          await refusedWith(d, a.refusals[0]?.code);
          expect(a.refusals[0].code).toMatch(/FROZEN|FREEZE/);
        }
      },
    );
  }, 120_000);

  it('a user without the right to cancel is refused on all four', async () => {
    const right = (on: boolean) =>
      sql(
        `UPDATE public.user_menus SET um_can_cancel = $2 WHERE um_user_id = $1::uuid AND um_menu_id IN (12, 13, 182, 251) AND NOT um_is_deleted`,
        ACTOR,
        on,
      );
    await right(false);
    await during(
      () => right(true),
      async () => {
        for (const d of plain) {
          await refusedWith(d, 'SALES_RIGHT_CANCEL', { byHand: 'SALES_RIGHT_CANCEL' });
        }
      },
    );
  });

  it('a paper in a JSON file or being sent refuses all four', async () => {
    const paper = (d: Doc, set: string) =>
      sql(
        `UPDATE accounts.acc_voucher_doc_ewaybill SET ${set} WHERE gdw_gdr_id = $1::uuid AND NOT gdw_is_deleted`,
        d.gdrId,
      );
    for (const d of plain) {
      const [was] = await rows(
        `SELECT gdw_no AS no FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = $1::uuid AND NOT gdw_is_deleted`,
        d.gdrId,
      );
      for (const [set, code] of [
        [`gdw_status = 'IN_FILE', gdw_no = NULL, gdw_batch_id = uuidv7()`, 'GST_IN_FILE'],
        [
          `gdw_status = 'PENDING', gdw_no = NULL, gdw_claim_upto = now() + interval '5 minutes'`,
          'GST_BEING_SENT',
        ],
      ]) {
        await paper(d, set);
        await during(
          () =>
            paper(
              d,
              `gdw_status = 'GENERATED', gdw_no = '${was.no}', gdw_batch_id = NULL, gdw_claim_upto = NULL`,
            ),
          async () => {
            expect(await ask(d)).toMatchObject({ possible: false, refusals: [{ code }] });
            expect(codesOf(await d.cancel())).toEqual([code]);
          },
        );
      }
    }
  });

  // ── the bill ──────────────────────────────────────────────────────────────

  it('bill: a sale return, a receipt, a cheque at the bank, a sister company purchase', async () => {
    const r = await bill('RET');
    const back = await giveBack('RET-SR', r);
    await refusedWith(r.doc, 'SALES_RETURN_LOCKS_BILL');
    await free(back);

    await sql(
      `INSERT INTO accounts.acc_bill_adjustment (abj_company_id, abj_branch_id, abj_acc_year, abj_bill_id, abj_bill_acc_year, abj_party_id, abj_adj_type, abj_adj_date, abj_dr_cr, abj_amount, abj_settlement_mode, abj_user_id, abj_created_by)
       SELECT abl_company_id, abl_branch_id, abl_acc_year, abl_id, abl_acc_year, abl_party_id, 'ALLOCATION', $2::date, 'CR', 10, 'CASH', $3::uuid, $4
         FROM accounts.acc_bill_balance WHERE abl_src_doc_id = $1::uuid AND NOT abl_is_deleted`,
      b.doc.id,
      today(),
      ACTOR,
      REASON,
    );
    await during(
      () => sql(`DELETE FROM accounts.acc_bill_adjustment WHERE abj_created_by = $1`, REASON),
      () => refusedWith(b.doc, 'SALES_ALLOCATION_LOCKS_BILL'),
    );

    await sql(
      `INSERT INTO accounts.acc_pdc_register (apd_company_id, apd_branch_id, apd_acc_year, apd_tra_type, apd_party_id, apd_instrument_no, apd_instrument_date, apd_amount, apd_received_on, apd_tender_id, apd_status, apd_deposit_date, apd_created_by)
       SELECT $2::uuid, $3::uuid, $4, 'R', $5::uuid, '000123', $6::date, 100, $6::date, td_id, 'DEPOSITED', $6::date, $7
         FROM accounts.acc_tender_detail WHERE td_src_doc_id = $1::uuid LIMIT 1`,
      b.doc.id,
      COMPANY,
      BRANCH,
      ACC_YEAR,
      LISTED_CUSTOMER,
      today(),
      REASON,
    );
    await during(
      () => sql(`DELETE FROM accounts.acc_pdc_register WHERE apd_created_by = $1`, REASON),
      () => refusedWith(b.doc, 'SALES_BILL_PDC_MOVED'),
    );

    const [line] = await rows(
      `SELECT pii_id::text AS id FROM purchase.pur_invoice_item JOIN purchase.pur_invoice ON pi_id = pii_pi_id AND pi_acc_year = pii_acc_year
        WHERE NOT pii_is_deleted AND pi_status = 'POSTED' AND NOT pi_is_deleted AND pii_src_doc_id IS NULL LIMIT 1`,
    );
    await sql(
      `UPDATE purchase.pur_invoice_item SET pii_src_doc_type = 'SALE_BILL', pii_src_doc_id = $2::uuid, pii_src_item_id = $2::uuid, pii_src_doc_year = $3 WHERE pii_id = $1::uuid`,
      line.id,
      b.doc.id,
      ACC_YEAR,
    );
    await during(
      () =>
        sql(
          `UPDATE purchase.pur_invoice_item SET pii_src_doc_type = NULL, pii_src_doc_id = NULL, pii_src_item_id = NULL, pii_src_doc_year = NULL WHERE pii_id = $1::uuid`,
          line.id,
        ),
      () => refusedWith(b.doc, 'SALE_BILL_PULLED_BY_SISTER'),
    );
    await free(b.doc);
  }, 120_000);

  it('bill: goods already given on a delivery note', async () => {
    const d = await bill('DN', item, 3, { sbDeliveryMode: 'DISPATCH' });
    const note = await done('note', 'delivery-notes/post', {
      companyId: COMPANY,
      branchId: BRANCH,
      accYear: ACC_YEAR,
      deviceId: DEVICE_ID,
      sdnGodownId: GODOWN,
      sdnMode: 'TRANSPORTER',
      transport: { transporterName: 'ZT Lorry', lrNo: `ZT-${tag}` },
      lines: [{ billId: d.doc.id, billAccYear: ACC_YEAR, billItemId: d.sbiId, qty: '3' }],
    });
    await refusedWith(d.doc, 'BILL_DELIVERED_CANCEL');
    await done('note cancel', 'delivery-notes/cancel', {
      companyId: COMPANY,
      branchId: BRANCH,
      accYear: ACC_YEAR,
      sdnId: note.sdnId ?? note.note?.sdnId,
      reason: REASON,
    });
    await free(d.doc);
  });

  it('bill of an open till session: asked through the void, and by whom it may be voided', async () => {
    const [open] = await rows(
      `SELECT tss_id::text AS id, tss_operator_id::text AS operator FROM accounts.till_session
        WHERE tss_branch_id = $1::uuid AND tss_status = 'OPEN' AND NOT tss_is_deleted LIMIT 1`,
      BRANCH,
    );
    expect(open).toBeTruthy();
    await sql(
      `UPDATE sales.sale_bill SET sb_session_id = $2::uuid WHERE sb_id = $1::uuid`,
      b.doc.id,
      open.id,
    );
    await during(
      () => sql(`UPDATE sales.sale_bill SET sb_session_id = NULL WHERE sb_id = $1::uuid`, b.doc.id),
      async () => {
        const before = await print();
        expect(await ask(b.doc)).toMatchObject({
          possible: true,
          by: 'VOID',
          refusals: [],
          warnings: [{ code: 'GST_CANCEL_FIRST' }],
        });
        expect(await print()).toBe(before);
        const may = (on: boolean) =>
          sql(
            `UPDATE public.user_menus SET um_can_override = $2 WHERE um_user_id = $1::uuid AND um_menu_id = 273 AND NOT um_is_deleted`,
            ACTOR,
            on,
          );
        await may(false);
        await during(
          () => may(true),
          async () =>
            expect(await ask(b.doc)).toMatchObject({
              possible: false,
              by: 'VOID',
              refusals: [{ code: 'TILL_VOID_NOT_ALLOWED' }],
            }),
        );
      },
    );
  });

  // ── the others ────────────────────────────────────────────────────────────

  it('sale return: its credit used, its refund counted, its goods sold again', async () => {
    const d = plain[1];
    await sql(
      `INSERT INTO accounts.acc_bill_adjustment (abj_company_id, abj_branch_id, abj_acc_year, abj_bill_id, abj_bill_acc_year, abj_party_id, abj_adj_type, abj_adj_date, abj_dr_cr, abj_amount, abj_settlement_mode, abj_user_id, abj_created_by)
       SELECT abl_company_id, abl_branch_id, abl_acc_year, abl_id, abl_acc_year, abl_party_id, 'ALLOCATION', $2::date, 'DR', 10, 'CASH', $3::uuid, $4
         FROM accounts.acc_bill_balance WHERE abl_src_doc_id = $1::uuid AND NOT abl_is_deleted`,
      d.id,
      today(),
      ACTOR,
      REASON,
    );
    await during(
      () => sql(`DELETE FROM accounts.acc_bill_adjustment WHERE abj_created_by = $1`, REASON),
      () => refusedWith(d, 'SALES_CN_APPLIED'),
    );

    const [closed] = await rows(
      `SELECT tss_id::text AS id FROM accounts.till_session WHERE tss_branch_id = $1::uuid AND tss_status = 'CLOSED' AND NOT tss_is_deleted LIMIT 1`,
      BRANCH,
    );
    const [was] = await rows(
      `SELECT sr_refund_amt::text AS amt, sr_session_id::text AS session FROM sales.sale_return WHERE sr_id = $1::uuid`,
      d.id,
    );
    await sql(
      `UPDATE sales.sale_return SET sr_refund_amt = 10, sr_adjusted_amt = sr_adjusted_amt - 10, sr_session_id = $2::uuid WHERE sr_id = $1::uuid`,
      d.id,
      closed.id,
    );
    await during(
      () =>
        sql(
          `UPDATE sales.sale_return SET sr_refund_amt = $2::numeric, sr_adjusted_amt = sr_adjusted_amt + 10, sr_session_id = $3::uuid WHERE sr_id = $1::uuid`,
          d.id,
          was.amt,
          was.session,
        ),
      () => refusedWith(d, 'SALES_RETURN_REFUND_SESSION_CLOSED'),
    );

    // Found only deep in the reversal: before, GST_CANCEL_FIRST was said first.
    const first = await bill('FEW', few, 2);
    const back = await giveBack('FEW-SR', first, few);
    const again = await bill('FEW-2', few, 3);
    const before = await print();
    await refusedWith(back, 'STOCK_NEGATIVE_BLOCKED');
    expect(await print()).toBe(before);
    await sql(
      `UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_status = 'CANCELED', gdw_cancelled_on = now() WHERE gdw_gdr_id = $1::uuid`,
      again.doc.gdrId,
    );
    expect((await again.doc.cancel()).status).toBe(201);
    await free(back);
  }, 120_000);

  it('challan: billed, returned', async () => {
    const d = plain[2];
    const line = (column: string, qty: number) =>
      sql(`UPDATE sales.sale_dc_item SET ${column} = $2 WHERE sdi_dc_id = $1::uuid`, d.id, qty);
    for (const [column, code] of [
      ['sdi_billed_qty', 'SALES_DC_BILLED'],
      ['sdi_returned_qty', 'SALES_DC_RETURNED'],
    ]) {
      await line(column, 1);
      await during(
        () => line(column, 0),
        () => refusedWith(d, code),
      );
    }
    await free(d);
  });

  it('challan return: its goods sold again', async () => {
    const few2 = await makeItem(h.prisma, `ZT-GSTQG-${tag}`);
    await postOpeningStock(h, few2, 2, 20, `ZT-GSTQG-${tag} opening`);
    await block(few2);
    const dc = await challan('FEW-DC', few2);
    const back = await challanReturn('FEW-DCR', dc, few2);
    await bill('FEW-3', few2, 1);
    const before = await print();
    await refusedWith(back, 'STOCK_NEGATIVE_BLOCKED');
    expect(await print()).toBe(before);
  }, 120_000);

  // ── "cancelled on the portal" ─────────────────────────────────────────────

  it('recorded all the same when the portal has cancelled already: the answer says the document stays and why', async () => {
    const d = (await bill('STAYS')).doc;
    const day = (to: string) =>
      sql(
        `UPDATE public.fiscal_years SET fy_status = $3 WHERE comp_id = $1::uuid AND fy_year_name = $2`,
        COMPANY,
        ACC_YEAR,
        to,
      );
    await day('CLOSED');
    await during(
      () => day('OPEN'),
      async () => {
        const no = await byHand(d);
        expect(codesOf(no)).toEqual(['VCH_YEAR_CLOSED', 'GST_BILL_STAYS']);
        expect(await states(d)).toEqual({ doc: 'POSTED', eway: 'GENERATED' });
        const yes = await byHand(d, { billStays: true });
        expect(yes.status).toBe(200);
        expect(yes.body.data.refusals).toEqual([
          expect.objectContaining({ code: 'VCH_YEAR_CLOSED' }),
        ]);
        expect(yes.body.message).toContain('the document stays');
        expect(await states(d)).toEqual({ doc: 'POSTED', eway: 'CANCELED' });
      },
    );
  });

  it('only the e-way bill goes while the e-invoice stays alive: saved without the question', async () => {
    const d = (await bill('EWAY')).doc;
    await sql(
      `UPDATE accounts.acc_voucher_doc_einvoice e
          SET gde_status = 'GENERATED', gde_irn = $2, gde_ack_on = w.gdw_generated_on, gde_environment = 'PRODUCTION', gde_seller_gstin = w.gdw_seller_gstin
         FROM accounts.acc_voucher_doc_ewaybill w
        WHERE e.gde_gdr_id = $1::uuid AND w.gdw_gdr_id = e.gde_gdr_id AND NOT e.gde_is_deleted AND NOT w.gdw_is_deleted`,
      d.gdrId,
      tag.toLowerCase().padEnd(64, 'e').slice(0, 64),
    );
    const ask = jest.spyOn(h.app.get(CancelQuestionService), 'ask');
    const year = (to: string) =>
      sql(
        `UPDATE public.fiscal_years SET fy_status = $3 WHERE comp_id = $1::uuid AND fy_year_name = $2`,
        COMPANY,
        ACC_YEAR,
        to,
      );
    await year('CLOSED');
    await during(
      async () => {
        ask.mockRestore();
        await year('OPEN');
      },
      async () => {
        const eway = await byHand(d);
        expect([eway.status, eway.body.message, eway.body.data?.refusals]).toEqual([
          200,
          'Cancelled number saved',
          [],
        ]);
        expect(ask).not.toHaveBeenCalled();
        expect(await states(d)).toEqual({ doc: 'POSTED', eway: 'CANCELED' });
        // The last number: now the document would go with it, so it is asked.
        const last = await byHand(d, { ewaybill: false, einvoice: true });
        expect([last.status, ...codesOf(last)]).toEqual([409, 'VCH_YEAR_CLOSED', 'GST_BILL_STAYS']);
        expect(ask).toHaveBeenCalledTimes(1);
      },
    );
  });

  it('a fault in the question: nothing is saved, but a number dead on the portal is', async () => {
    const d = plain[2];
    const was = await rows(
      `SELECT gdw_no AS no FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = $1::uuid`,
      d.gdrId,
    );
    const ask = jest
      .spyOn(h.app.get(CancelQuestionService), 'ask')
      .mockRejectedValue(new Error('canceling statement due to lock timeout'));
    await during(
      async () => {
        ask.mockRestore();
        await sql(
          `UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_status = 'GENERATED', gdw_no = $2, gdw_cancelled_on = NULL, gdw_cancelled_via = NULL,
                  gdw_cancel_code = NULL, gdw_cancel_reason = NULL WHERE gdw_gdr_id = $1::uuid`,
          d.gdrId,
          was[0].no,
        );
      },
      async () => {
        expect((await byHand(d)).status).toBe(500);
        expect((await states(d)).eway).toBe('GENERATED');
        const yes = await byHand(d, { billStays: true });
        expect(yes.status).toBe(200);
        expect(yes.body.message).toContain('the reason is not known');
        expect(yes.body.data.refusals).toEqual([
          expect.objectContaining({
            code: 'GST_STAYS_UNKNOWN',
            params: { document: expect.stringContaining('Challan') },
          }),
        ]);
        expect((await states(d)).eway).toBe('CANCELED');
      },
    );
  });

  it('recorded without a word when the document can go, and then it goes: all four', async () => {
    for (const d of plain) {
      const res = await byHand(d);
      expect([d.kind, res.status, res.body.message, res.body.data?.refusals]).toEqual([
        d.kind,
        200,
        'Cancelled number saved',
        [],
      ]);
      expect((await free(d)).warnings).toEqual([]);
      expect(explain(`cancel ${d.kind}`, await d.cancel(), 201).status).toBe(201);
      const a = await ask(d);
      expect(a).toMatchObject({ asked: false, possible: null, refusals: [], warnings: [] });
    }
  });
});
