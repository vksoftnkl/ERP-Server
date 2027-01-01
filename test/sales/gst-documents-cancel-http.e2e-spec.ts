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
  shutdown,
  today,
  type Harness,
  type Item,
} from './sales-e2e.harness';

/**
 * E-invoice and e-way bill, phase 1 (plan-einvoice-ewaybill-2026-12-31): what an accounts voucher makes, and the
 * cancel of the OTHER documents while a number is alive, in a JSON file or being sent: voucher, expense, delivery
 * challan, challan return, and the delivery note that carries no number of its own. The bill itself is in
 * gst-documents-http. Nothing is sent to any portal. Every document is ZT-GSTC-<tag> and is cancelled at the end.
 */

const tag = runTag();
/** 12, 13, 182, 251 sales; 101 Credit Note …, 259-262, 163 the voucher register; 277 expense; 305 delivery note. */
const MENUS = [12, 13, 182, 251, 101, 102, 103, 104, 163, 259, 260, 261, 262, 277, 305];
const GROUP = {
  CUSTOMERS: '019f081c-6764-73b0-b397-3f30a6efe73e',
  INDIRECT_EXPENSES: '019eee86-f34b-7ec8-813f-df893287fb9c',
  SUNDRY_CREDITORS: '019eee86-f34b-7d73-8a79-f5c6f036439a',
};
const BANK_TENDER = { id: '019fcbbd-aaa5-7df3-9b47-b95a06bcc1db', type: 6 };
const OUR_GSTIN = '33AAPCA6346P1Z2';
type Paper = 'einvoice' | 'ewaybill';
type State = 'PENDING' | 'GENERATED' | 'IN_FILE' | 'BEING_SENT' | 'CANCELED';

describe('GST documents, phase 1: the cancel of every other document (e2e, live DB)', () => {
  let h: Harness;
  let p: ReturnType<typeof probes>;
  let rights: MenuRightsMemo;
  let item: Item;
  let customer: string;
  let supplier: string;
  let expenseLedger: string;
  let incomeLedger: string;
  let tax18: string;
  let reasonId: string;
  let serial = 0;
  const number = () => `${Date.now()}${++serial}`.slice(-12);

  const post = (path: string, body: Record<string, unknown>) =>
    h.http.post(`${API}/${path}`).set('Authorization', BEARER).send(body);
  const refused = async (res: PromiseLike<any>, status: number, code: string) => {
    const r = await res;
    expect([r.status, ...codesOf(r)]).toEqual([status, code]);
  };
  const ledger = async (name: string, groupId: string, gstin: string | null) => {
    const [row] = await h.prisma.$queryRaw<{ led_id: string }[]>`
      INSERT INTO accounts.acc_ledger_master (led_company_id, led_group_id, led_name, led_state_code, led_gstin_no, led_gst_party_reg_type, led_created_by)
      VALUES (${COMPANY}::uuid, ${groupId}::uuid, ${`ZT-GSTC-${tag} ${name}`}, '33', ${gstin}, ${gstin ? 'REGULAR' : null}, 'e2e')
      RETURNING led_id::text AS led_id`;
    return row.led_id;
  };
  const registerOf = async (sourceDocId: string) => {
    const [row] = await h.prisma.$queryRaw<Record<string, any>[]>`
      SELECT gdr_id::text AS "gdrId", gdr_voucher_id::text AS "voucherId", gdr_source_module::text AS source, gdr_doc_flow::text AS flow,
             gdr_doc_status::text AS status, gdr_bill_value::float8 AS value,
             gdr_is_einvoice_applicable AS einvoice, gdr_is_ewaybill_applicable AS eway
        FROM accounts.acc_voucher_doc_register
       WHERE gdr_source_doc_id = ${sourceDocId}::uuid AND gdr_is_deleted = false`;
    return row;
  };
  const papers = async (gdrId: string) => {
    const [row] = await h.prisma.$queryRaw<{ einvoice: string[]; ewaybill: string[] }[]>`
      SELECT ARRAY(SELECT gde_status::text FROM accounts.acc_voucher_doc_einvoice WHERE gde_gdr_id = ${gdrId}::uuid AND NOT gde_is_deleted) AS einvoice,
             ARRAY(SELECT gdw_status::text FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = ${gdrId}::uuid AND NOT gdw_is_deleted) AS ewaybill`;
    return row;
  };
  /** Puts a paper of a document into a state, as the portal part of a later phase will. */
  async function put(reg: Record<string, any>, paper: Paper, state: State): Promise<void> {
    const [t, c] =
      paper === 'einvoice'
        ? ['acc_voucher_doc_einvoice', 'gde']
        : ['acc_voucher_doc_ewaybill', 'gdw'];
    const status = state === 'BEING_SENT' ? 'PENDING' : state;
    const type = paper === 'einvoice' ? 'GdeStatus' : 'GdwStatus';
    const no = paper === 'einvoice' ? number().padEnd(64, 'a') : number();
    await h.prisma.$transaction([
      h.prisma.$executeRawUnsafe(
        `INSERT INTO accounts.${t} (${c}_gdr_id, ${c}_voucher_id, ${c}_acc_year, ${c}_company_id, ${c}_branch_id, ${c}_status)
         SELECT $1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, 'PENDING'::accounts."${type}"
          WHERE NOT EXISTS (SELECT 1 FROM accounts.${t} WHERE ${c}_gdr_id = $1::uuid AND NOT ${c}_is_deleted)`,
        reg.gdrId,
        reg.voucherId,
        ACC_YEAR,
        COMPANY,
        BRANCH,
      ),
      h.prisma.$executeRawUnsafe(
        `UPDATE accounts.${t}
            SET ${c}_status = $2::text::accounts."${type}",
                ${paper === 'einvoice' ? 'gde_irn' : 'gdw_no'} = CASE WHEN $2::text IN ('GENERATED', 'CANCELED') THEN $3 END,
                ${c}_environment = 'PRODUCTION', ${c}_seller_gstin = $4,
                ${c}_batch_id = CASE WHEN $2::text = 'IN_FILE' THEN uuidv7() END,
                ${c}_cancelled_on = CASE WHEN $2::text = 'CANCELED' THEN now() END,
                ${c}_claim_upto = CASE WHEN $5::bool THEN now() + interval '5 minutes' END
          WHERE ${c}_gdr_id = $1::uuid AND NOT ${c}_is_deleted`,
        reg.gdrId,
        status,
        no,
        OUR_GSTIN,
        state === 'BEING_SENT',
      ),
    ]);
  }

  beforeAll(async () => {
    h = await bootApp(`e2e-gstc-${tag}`);
    p = probes(h.prisma);
    rights = await grantMenuRights(h.prisma, MENUS, ACTOR);
    const [found] = await h.prisma.$queryRaw<{ tax: string; reason: string }[]>`
      SELECT (SELECT tax_id::text FROM inventory.tax_rate_master
               WHERE tax_rate_perc = 18 AND tax_taxability = 'TAXABLE' AND tax_is_deleted = false LIMIT 1) AS tax,
             (SELECT srm_id::text FROM stock.stock_reason_master
               WHERE srm_code = 'DCR_OTHER' AND srm_is_deleted = false AND srm_company_id IS NULL) AS reason`;
    tax18 = found.tax;
    reasonId = found.reason;
    customer = await ledger('Customer', GROUP.CUSTOMERS, '33AABCK1234A1Z5');
    supplier = await ledger('Supplier', GROUP.SUNDRY_CREDITORS, '33ABCDE1234F1Z5');
    expenseLedger = await ledger('Expense', GROUP.INDIRECT_EXPENSES, null);
    const [sales] = await h.prisma.$queryRaw<{ id: string }[]>`
      SELECT led_group_id::text AS id FROM accounts.acc_ledger_master WHERE led_id = ${await p.ledgerOfRole('SALES')}::uuid`;
    incomeLedger = await ledger('Income', sales.id, null);
    item = await makeItem(h.prisma, `ZT-GSTC-${tag}`);
    await postOpeningStock(h, item, 100, 20, `ZT-GSTC-${tag} opening`);
  }, 240_000);

  afterAll(async () => {
    if (h?.prisma) await restoreMenuRights(h.prisma, rights);
    await shutdown(h);
  }, 60_000);

  // ── accounts vouchers ─────────────────────────────────────────────────────

  const voucherKeys = (voucherId: string) => ({
    companyId: COMPANY,
    branchId: BRANCH,
    accYear: ACC_YEAR,
    voucherId,
  });
  async function note(typeCode: 'CrN' | 'DrN' | 'SalA', amount: number) {
    const res = await post('vouchers/post', {
      header: {
        companyId: COMPANY,
        branchId: BRANCH,
        accYear: ACC_YEAR,
        typeCode,
        date: today(),
        partyId: customer,
        ...(typeCode === 'SalA' ? { docRefno: `ZT-${tag}`, docDate: today() } : {}),
        remarks: `ZT-GSTC-${tag} ${typeCode}`,
      },
      lines: [
        {
          rowNo: 1,
          drCr: typeCode === 'CrN' ? 'DR' : 'CR',
          ledgerId: typeCode === 'CrN' ? expenseLedger : incomeLedger,
          amount,
          gst: { taxId: tax18 },
        },
      ],
    });
    explain(typeCode, res, 201);
    expect(res.status).toBe(201);
    const voucherId = res.body.data.header.voucherId as string;
    return { voucherId, reg: await registerOf(voucherId) };
  }
  const cancelVoucher = (voucherId: string) =>
    post('vouchers/cancel', { ...voucherKeys(voucherId), reason: `ZT ${tag}` });

  it.each(['CrN', 'DrN', 'SalA'] as const)(
    'an accounts %s above every limit waits for its e-invoice and never for an e-way bill; a cancel puts it to NA',
    async (typeCode) => {
      const { voucherId, reg } = await note(typeCode, 500_000);
      expect(reg).toMatchObject({
        source: 'ACCOUNTS',
        flow: 'OUTWARD',
        value: 590_000,
        einvoice: true,
        eway: false,
      });
      expect(await papers(reg.gdrId)).toEqual({ einvoice: ['PENDING'], ewaybill: [] });

      expect(explain('cancel', await cancelVoucher(voucherId), 201).status).toBe(201);
      expect((await registerOf(voucherId)).status).toBe('CANCELED');
      expect(await papers(reg.gdrId)).toEqual({ einvoice: ['NA'], ewaybill: [] });
    },
  );

  it('a voucher is not cancelled while its number is alive, in a file or being sent', async () => {
    const { voucherId, reg } = await note('CrN', 1_000);
    for (const [paper, state, code] of [
      ['einvoice', 'GENERATED', 'VCH_IRN_LIVE'],
      ['einvoice', 'IN_FILE', 'GST_IN_FILE'],
      ['einvoice', 'BEING_SENT', 'GST_BEING_SENT'],
    ] as const) {
      await put(reg, paper, state);
      await refused(cancelVoucher(voucherId), 409, code);
      expect((await registerOf(voucherId)).status).toBe('POSTED');
    }
    await put(reg, 'einvoice', 'PENDING');
    // An e-way row made before the rule "never for accounts": a live number on it still counts.
    await put(reg, 'ewaybill', 'GENERATED');
    await refused(cancelVoucher(voucherId), 409, 'GST_CANCEL_FIRST');
    await put(reg, 'ewaybill', 'CANCELED');
    expect(explain('cancel', await cancelVoucher(voucherId), 201).status).toBe(201);
    expect(await papers(reg.gdrId)).toEqual({ einvoice: ['NA'], ewaybill: ['CANCELED'] });
  });

  it('an expense is not cancelled while its number is alive, in a file or being sent', async () => {
    const made = explain(
      'expense',
      await post('expenses/create', {
        companyId: COMPANY,
        branchId: BRANCH,
        accYear: ACC_YEAR,
        voucherDate: today(),
        remarks: `ZT-GSTC-${tag}`,
        partyId: supplier,
        gstBill: {
          supplierGstin: '33ABCDE1234F1Z5',
          invoiceNo: `ZT-${tag}`,
          invoiceDate: today(),
        },
        lines: [{ rowNo: 1, ledgerId: expenseLedger, amount: 1000, taxId: tax18, hsn: '998533' }],
        tenders: [
          {
            tdRowNo: 1,
            tdTenderId: BANK_TENDER.id,
            tdTenderTypeId: BANK_TENDER.type,
            tdAmount: 1180,
          },
        ],
      }),
      201,
    );
    const voucherId = made.body.data.voucherId as string;
    const posted = explain('post', await post('expenses/post', voucherKeys(voucherId)), 201);
    expect(posted.status).toBe(201);
    const cancel = () =>
      post('expenses/cancel', { ...voucherKeys(voucherId), reason: `ZT ${tag}` });
    const reg = await registerOf(voucherId);
    expect(reg).toMatchObject({ source: 'ACCOUNTS', flow: 'INWARD', einvoice: false, eway: false });
    expect(await papers(reg.gdrId)).toEqual({ einvoice: [], ewaybill: [] });
    for (const [state, code] of [
      ['GENERATED', 'VCH_IRN_LIVE'],
      ['IN_FILE', 'GST_IN_FILE'],
      ['BEING_SENT', 'GST_BEING_SENT'],
    ] as const) {
      await put(reg, 'einvoice', state);
      await refused(cancel(), 409, code);
      expect((await registerOf(voucherId)).status).toBe('POSTED');
    }
    await put(reg, 'einvoice', 'PENDING');
    expect(explain('cancel', await cancel(), 200).status).toBe(200);
    expect((await registerOf(voucherId)).status).toBe('CANCELED');
    expect(await papers(reg.gdrId)).toEqual({ einvoice: ['NA'], ewaybill: [] });
  });

  // ── challan, challan return, delivery note ────────────────────────────────

  async function challan(ref: string, qty: number, rate: number) {
    const made = explain(
      `${ref} create`,
      await post('delivery-challans/create', {
        ...dcBody({
          custId: LISTED_CUSTOMER,
          custName: LISTED_CUSTOMER_NAME,
          lines: [{ item, qty, rate }],
          usrRefno: `ZT-GSTC-${tag}-${ref}`,
        }),
        sdcVehicleNo: 'TN01AB1234',
      }),
      201,
    );
    const sdcId = made.body.data.sdcId as string;
    expect(explain('post', await post('delivery-challans/post', dcKeys(sdcId)), 201).status).toBe(
      201,
    );
    return { sdcId, sdiId: made.body.data.items[0].sdiId as string, reg: await registerOf(sdcId) };
  }
  const cancelChallan = (sdcId: string) =>
    post('delivery-challans/cancel', { ...dcKeys(sdcId), reason: `ZT ${tag}` });
  const HELD = [
    ['GENERATED', 'GST_CANCEL_FIRST'],
    ['IN_FILE', 'GST_IN_FILE'],
    ['BEING_SENT', 'GST_BEING_SENT'],
  ] as const;

  it('a challan is not cancelled while its e-way bill is alive, in a file or being sent', async () => {
    const dc = await challan('DC', 1, 200_000);
    expect(dc.reg).toMatchObject({ source: 'SALES', einvoice: false, eway: true });
    expect(await papers(dc.reg.gdrId)).toEqual({ einvoice: [], ewaybill: ['PENDING'] });
    for (const [state, code] of HELD) {
      await put(dc.reg, 'ewaybill', state);
      if (state === 'GENERATED') {
        // The cancel window is counted from the moment it was made.
        await h.prisma
          .$executeRaw`UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_generated_on = now() WHERE gdw_gdr_id = ${dc.reg.gdrId}::uuid`;
      }
      await refused(cancelChallan(dc.sdcId), 409, code);
      expect((await registerOf(dc.sdcId)).status).toBe('POSTED');
    }
    await put(dc.reg, 'ewaybill', 'PENDING');
    expect(explain('cancel', await cancelChallan(dc.sdcId), 201).status).toBe(201);
    expect(await papers(dc.reg.gdrId)).toEqual({ einvoice: [], ewaybill: ['NA'] });
  });

  it('a challan return needs its own e-way bill and is held by it the same way', async () => {
    const dc = await challan('DCR', 2, 200_000);
    const made = explain(
      'return create',
      await post('dc-returns/create', {
        ...dcReturnBody({
          sdcId: dc.sdcId,
          lines: [{ item, qty: 1, rate: 200_000, sdiId: dc.sdiId, costRate: 20 }],
          usrRefno: `ZT-GSTC-${tag}-DCR`,
          reason: 'ZT',
        }),
        sdrReasonId: reasonId,
      }),
      201,
    );
    const sdrId = made.body.data.sdrId as string;
    expect(
      explain('return post', await post('dc-returns/post', dcReturnKeys(sdrId)), 201).status,
    ).toBe(201);
    const reg = await registerOf(sdrId);
    expect(reg).toMatchObject({ source: 'SALES', flow: 'INWARD', einvoice: false, eway: true });
    expect(await papers(reg.gdrId)).toEqual({ einvoice: [], ewaybill: ['PENDING'] });
    const cancel = () => post('dc-returns/cancel', { ...dcReturnKeys(sdrId), reason: `ZT ${tag}` });
    for (const [state, code] of HELD) {
      await put(reg, 'ewaybill', state);
      if (state === 'GENERATED') {
        await h.prisma
          .$executeRaw`UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_generated_on = now() WHERE gdw_gdr_id = ${reg.gdrId}::uuid`;
      }
      await refused(cancel(), 409, code);
      expect((await registerOf(sdrId)).status).toBe('POSTED');
    }
    await put(reg, 'ewaybill', 'PENDING');
    expect(explain('return cancel', await cancel(), 201).status).toBe(201);
    expect(await papers(reg.gdrId)).toEqual({ einvoice: [], ewaybill: ['NA'] });
    expect(explain('challan cancel', await cancelChallan(dc.sdcId), 201).status).toBe(201);
  });

  it('a delivery note has no GST row of its own: it is posted and cancelled while the number of its bill is alive', async () => {
    const made = explain(
      'bill create',
      await post(
        'bills/create',
        billBody({
          custId: LISTED_CUSTOMER,
          custName: LISTED_CUSTOMER_NAME,
          lines: [{ item, qty: 3, rate: 100 }],
          usrRefno: `ZT-GSTC-${tag}-DN`,
          extra: { sbDeliveryMode: 'DISPATCH' },
        }),
      ),
      201,
    );
    const sbId = made.body.data.sbId as string;
    const bill = explain('bill post', await post('bills/post', billKeys(sbId)), 201).body.data;
    const reg = await registerOf(sbId);
    await put(reg, 'ewaybill', 'GENERATED');

    const note = explain(
      'note post',
      await post('delivery-notes/post', {
        companyId: COMPANY,
        branchId: BRANCH,
        accYear: ACC_YEAR,
        deviceId: DEVICE_ID,
        sdnGodownId: GODOWN,
        // With a transporter, so the shared transport details are written too.
        sdnMode: 'TRANSPORTER',
        transport: { transporterName: 'ZT Lorry', lrNo: `ZT-${tag}` },
        sdnRemarks: `ZT-GSTC-${tag}`,
        lines: [{ billId: sbId, billAccYear: ACC_YEAR, billItemId: bill.items[0].sbiId, qty: '3' }],
      }),
      201,
    );
    expect(note.status).toBe(201);
    const sdnId = (note.body.data.sdnId ?? note.body.data.note?.sdnId) as string;
    expect(sdnId).toBeTruthy();
    expect(await registerOf(sdnId)).toBeUndefined();
    const [band] = await h.prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM public.txn_transport_detail WHERE ttd_doc_id = ${sdnId}::uuid AND NOT ttd_is_deleted`;
    expect(band.n).toBe(1);

    const gone = await post('delivery-notes/cancel', {
      companyId: COMPANY,
      branchId: BRANCH,
      accYear: ACC_YEAR,
      sdnId,
      reason: `ZT ${tag}`,
    });
    expect(explain('note cancel', gone, 201).status).toBe(201);

    await put(reg, 'ewaybill', 'CANCELED');
    expect(
      explain(
        'bill cancel',
        await post('bills/cancel', { ...billKeys(sbId), reason: `ZT ${tag}` }),
        201,
      ).status,
    ).toBe(201);
    expect((await p.saleBill(sbId)).sb_status.trim()).toBe('CANCELLED');
  });
});
