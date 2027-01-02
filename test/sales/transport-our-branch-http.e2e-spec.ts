import { grantMenuRights, restoreMenuRights, type MenuRightsMemo } from '../helpers/menu-rights';
import {
  ACC_YEAR,
  ACTOR,
  API,
  BEARER,
  BRANCH,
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
  runTag,
  saleReturnBody,
  saleReturnKeys,
  shutdown,
  type Harness,
  type Item,
} from './sales-e2e.harness';

/**
 * Transport with only a distance and an LR, no end named: our end is the document's branch, by name only. For the
 * sales bill, sale return, challan and challan return, by PUT /transport and by a save. Runs on a PRIVATE COPY of
 * the database only, never on ERP.
 */
const PRIVATE = (process.env.DATABASE_URL ?? '').split('?')[0].split('/').pop() !== 'ERP';
const tag = runTag();
const NO_END = {
  godownId: null,
  branchId: null,
  addrId: null,
  name: null,
  addr: null,
  place: null,
  pin: null,
  phone: null,
  stcd: null,
  gstin: null,
};

interface Doc {
  path: string;
  id: string;
  keys: Record<string, unknown>;
  ours: 'from' | 'to';
}

(PRIVATE ? describe : describe.skip)('Transport: our end is the branch by name (e2e)', () => {
  let h: Harness;
  let rights: MenuRightsMemo;
  let item: Item;
  let branchName: string;
  let docs: Record<'bill' | 'saleReturn' | 'challan' | 'challanReturn', Doc>;
  let body: Record<string, unknown>;

  const rows = <T = Record<string, any>>(q: string, ...v: unknown[]) =>
    h.prisma.$queryRawUnsafe<T[]>(q, ...v);
  const post = (path: string, b: Record<string, unknown>) =>
    h.http.post(`${API}/${path}`).set('Authorization', BEARER).send(b);
  const put = (d: Doc, transport: Record<string, unknown>) =>
    h.http
      .put(`${API}/${d.path}/transport`)
      .set('Authorization', BEARER)
      .send({ ...d.keys, transport });
  const done = async (path: string, b: Record<string, unknown>) => {
    const res = explain(path, await post(path, b), 201);
    expect(res.status).toBe(201);
    return res.body.data as Record<string, any>;
  };
  const read = async (d: Doc) => {
    const res = await h.http.get(`${API}/${d.path}/get`).set('Authorization', BEARER).query(d.keys);
    expect(explain('get', res, 200).status).toBe(200);
    return res.body.data as Record<string, any>;
  };
  const saved = async (d: Doc, transport: Record<string, unknown>) => {
    const res = explain(`${d.path} transport`, await put(d, transport), 200);
    expect(res.status).toBe(200);
    return read(d);
  };
  const ends = (d: Doc) =>
    d.ours === 'from'
      ? { from: { ...NO_END, name: branchName }, to: NO_END }
      : { from: NO_END, to: { ...NO_END, name: branchName } };
  const band = (d: Doc, more: Record<string, unknown> = {}) => ({
    direction: d.ours === 'from' ? 'OUTWARD' : 'INWARD',
    mode: 'ROAD',
    lrNo: `LR-${tag}`,
    lrDate: null,
    distanceKm: 42,
    ...more,
  });
  /** Both papers of the document, as they would be sent. */
  const papers = async (d: Doc) => {
    const [reg] = await rows(
      `SELECT gdr_id::text AS id FROM accounts.acc_voucher_doc_register
        WHERE gdr_source_doc_id = $1::uuid AND NOT gdr_is_deleted`,
      d.id,
    );
    await rows(
      `INSERT INTO accounts.acc_voucher_doc_ewaybill (gdw_gdr_id, gdw_voucher_id, gdw_acc_year, gdw_company_id, gdw_branch_id, gdw_status)
       SELECT gdr_id, gdr_voucher_id, gdr_acc_year, gdr_company_id, gdr_branch_id, 'PENDING' FROM accounts.acc_voucher_doc_register g
        WHERE gdr_id = $1::uuid
          AND NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_doc_ewaybill WHERE gdw_gdr_id = g.gdr_id AND NOT gdw_is_deleted)
       RETURNING gdw_id::text`,
      reg.id,
    );
    const of = async (kind: string) => {
      const res = await h.http
        .get(`${API}/gst/documents/preview`)
        .set('Authorization', BEARER)
        .query({ gdrId: reg.id, accYear: ACC_YEAR, kind });
      return { status: res.status, payload: res.body.data?.payload, faults: res.body.data?.faults };
    };
    return { eway: await of('EWAYBILL'), einvoice: await of('EINVOICE') };
  };

  beforeAll(async () => {
    h = await bootApp(`e2e-ttd-${tag}`);
    rights = await grantMenuRights(h.prisma, [12, 13, 182, 251, 305, 273], ACTOR);
    branchName = (
      await rows(`SELECT br_name AS n FROM public.branch_master WHERE br_id = $1::uuid`, BRANCH)
    )[0].n;
    const reason = (
      await rows(`SELECT srm_id::text AS id FROM stock.stock_reason_master
                   WHERE srm_code = 'DCR_OTHER' AND srm_is_deleted = false AND srm_company_id IS NULL`)
    )[0].id;
    item = await makeItem(h.prisma, `ZT-TTD-${tag}`);
    await postOpeningStock(h, item, 100, 20, `ZT-TTD-${tag} opening`);
    const customer = { custId: LISTED_CUSTOMER, custName: LISTED_CUSTOMER_NAME };

    body = billBody({
      ...customer,
      lines: [{ item, qty: 2, rate: 100 }],
      tenders: [{ tenderId: TENDER.CREDIT, amount: 236 }],
      usrRefno: `ZT-TTD-${tag}-B`,
    });
    const made = await done('bills/create', body);
    const posted = await done('bills/post', billKeys(made.sbId));
    // The save carries the band: a return of a bill, a challan and its return.
    const inward = { direction: 'INWARD', distanceKm: 7, lrNo: 'ZT-SAVE' };
    const other = await done('bills/create', { ...body, sbUsrRefno: `ZT-TTD-${tag}-RB` });
    const otherPosted = await done('bills/post', billKeys(other.sbId));
    const sr = await done('sale-returns/create', {
      ...saleReturnBody({
        ...customer,
        bill: { sbId: other.sbId, refno: otherPosted.sbBillRefno },
        lines: [{ item, qty: 1, rate: 100, sbiId: otherPosted.items[0].sbiId, costRate: 20 }],
        settleMode: 'ADJUST',
        usrRefno: `ZT-TTD-${tag}-SR`,
        reason: 'ZT',
      }),
      transport: inward,
    });
    const dc = await done('delivery-challans/create', {
      ...dcBody({
        ...customer,
        lines: [{ item, qty: 2, rate: 100 }],
        usrRefno: `ZT-TTD-${tag}-DC`,
      }),
      sdcVehicleNo: 'TN01AB1234',
      transport: { ...inward, direction: 'OUTWARD' },
    });
    await done('delivery-challans/post', dcKeys(dc.sdcId));
    const dr = await done('dc-returns/create', {
      ...dcReturnBody({
        sdcId: dc.sdcId,
        lines: [{ item, qty: 1, rate: 100, sdiId: dc.items[0].sdiId, costRate: 20 }],
        usrRefno: `ZT-TTD-${tag}-DR`,
        reason: 'ZT',
      }),
      sdrReasonId: reason,
      transport: inward,
    });
    docs = {
      bill: { path: 'bills', id: made.sbId, keys: billKeys(made.sbId), ours: 'from' },
      saleReturn: { path: 'sale-returns', id: sr.srId, keys: saleReturnKeys(sr.srId), ours: 'to' },
      challan: { path: 'delivery-challans', id: dc.sdcId, keys: dcKeys(dc.sdcId), ours: 'from' },
      challanReturn: {
        path: 'dc-returns',
        id: dr.sdrId,
        keys: dcReturnKeys(dr.sdrId),
        ours: 'to',
      },
    };
    expect(posted.sbBillRefno).toBeTruthy();
  }, 240_000);

  afterAll(async () => {
    if (h?.prisma && rights) await restoreMenuRights(h.prisma, rights);
    await shutdown(h);
  }, 60_000);

  it('a save with only a distance and an LR names our branch; then the returns are posted', async () => {
    for (const d of [docs.saleReturn, docs.challan, docs.challanReturn]) {
      expect((await read(d)).transport).toMatchObject({ ...ends(d), distanceKm: 7 });
    }
    await done('sale-returns/post', docs.saleReturn.keys);
    await done('dc-returns/post', docs.challanReturn.keys);
  }, 60_000);

  it.each(['bill', 'saleReturn', 'challan', 'challanReturn'] as const)(
    'PUT /transport without an end on a posted %s: saved, read and saved again the same, the same JSON',
    async (which) => {
      const d = docs[which];
      // The row as it could be saved before: our godown, which the JSON does not read.
      await saved(d, band(d, { [d.ours]: { godownId: GODOWN } }));
      const before = await papers(d);
      expect(before.eway.status).toBe(200);
      expect(before.eway.payload).toMatchObject({ transactionType: 1, transDistance: '42' });

      const first = await saved(d, band(d));
      expect(first.transport).toMatchObject({ ...ends(d), distanceKm: 42, lrNo: `LR-${tag}` });
      expect(await papers(d)).toEqual(before);

      const { direction, from, to, mode, lrNo, lrDate, distanceKm } = first.transport;
      const again = await saved(d, { direction, from, to, mode, lrNo, lrDate, distanceKm });
      expect(again.transport).toEqual(first.transport);
      expect(await papers(d)).toEqual(before);
    },
    60_000,
  );

  it('bill, Edit + Save with the flat fields as they were read: our name is not among them, the row stays', async () => {
    const d = docs.bill;
    const was = await read(d);
    const flat = Object.fromEntries(
      Object.entries(was).filter(([k]) => /^sb(Ship|Dispatch|Lr|Distance|Transport)/.test(k)),
    );
    expect(Object.values(flat)).not.toContain(branchName);
    expect(flat).toMatchObject({ sbShipName: null, sbDispatchGodownId: null, sbDistanceKm: 42 });
    await done('bills/amend', {
      ...body,
      ...d.keys,
      sbLrNo: 'LR-EDIT',
      sbDistanceKm: 55,
      baseRevision: was.sbRevisionNo,
      editRemark: `ZT ${tag}`,
    });
    const now = await read(d);
    expect(now.transport).toMatchObject({ ...ends(d), distanceKm: 55, lrNo: 'LR-EDIT' });
    expect(now.sbShipName).toBeNull();
  }, 60_000);

  it('stays refused: nothing said, an address without a name, a branch without a name', async () => {
    const no = async (d: Doc, t: Record<string, unknown>) => {
      const res = await put(d, t);
      expect([res.status, codesOf(res)]).toEqual([422, ['SALES_TRANSPORT_NO_END']]);
    };
    for (const d of Object.values(docs)) {
      const { direction } = band(d);
      await no(d, { direction });
      await no(d, band(d, { to: { place: 'Salem', pin: '636001' } }));
    }
    try {
      await rows(
        `UPDATE public.branch_master SET br_name = ' ' WHERE br_id = $1::uuid RETURNING 1`,
        BRANCH,
      );
      await no(docs.bill, band(docs.bill));
    } finally {
      await rows(
        `UPDATE public.branch_master SET br_name = $2 WHERE br_id = $1::uuid RETURNING 1`,
        BRANCH,
        branchName,
      );
    }
  }, 60_000);
});
