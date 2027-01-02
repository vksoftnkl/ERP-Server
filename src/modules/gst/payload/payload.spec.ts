import { checkBill, groupFaults, type CheckFacts } from './gst-check';
import { einvoicePayload } from './einvoice.payload';
import { ewaybillPayload } from './ewaybill.payload';
import { gstBillOf } from './gst-payload.loader';

type Head = Parameters<typeof gstBillOf>[0];
type Line = Parameters<typeof gstBillOf>[1][number];
const n = (v: number | string) => v as unknown as Head['taxable'];
const none = {
  gstin: null,
  name: null,
  addr1: null,
  addr2: null,
  addr3: null,
  place: null,
  pin: null,
  stateCode: null,
};

const head = (o: Partial<Head> = {}): Head => ({
  gdrId: 'g1',
  accYear: '2026-2027',
  docNo: 'ZT-bil00054',
  docDate: '2026-12-30',
  docType: 'INVOICE',
  docFlow: 'OUTWARD',
  sourceModule: 'SALES',
  tranNature: 'SALE',
  supplyNature: 'INTRA_STATE',
  posCode: '33',
  reverseCharge: false,
  igstOnIntra: false,
  partyId: 'c1',
  partyType: 'CUSTOMER',
  gstType: 'REGULAR',
  party: {
    gstin: '33AAPCA6346P1Z2',
    name: 'ANNAI AGENCIES',
    addr1: '1/112 Sri Musnam Road',
    addr2: null,
    addr3: null,
    place: 'Andimadam',
    pin: '621801',
    stateCode: '33',
  },
  ledger: null,
  branch: { ...none, id: 'b1', name: 'Coimbatore', ownGstin: null },
  company: {
    id: 'co',
    gstin: '33AAPCA6346P1Z2',
    name: 'VK Stores',
    tradeName: 'VK',
    addr1: '5 Main Road',
    addr2: null,
    addr3: null,
    place: 'Tambaram',
    pin: '601206',
    stateCode: '33',
  },
  taxable: n(1000),
  cgst: n(90),
  sgst: n(90),
  igst: n(0),
  cess: n(0),
  roundOff: n(0),
  total: n(1180),
  purpose: null,
  vehicleNo: null,
  origNo: null,
  origDate: null,
  band: null,
  ...o,
});
const line = (o: Partial<Line> = {}): Line => ({
  gdrId: 'g1',
  no: 1,
  itemId: 'i1',
  name: 'Rice',
  hsn: '21069099',
  masterHsn: null,
  isService: false,
  qty: n(2),
  unitId: 'u1',
  unitName: 'PCS',
  uqc: 'PCS',
  rate: n(500),
  discount: n(0),
  taxable: n(1000),
  taxRate: n(18),
  cgstRate: n(9),
  sgstRate: n(9),
  igstRate: n(0),
  cessRate: n(0),
  cgst: n(90),
  sgst: n(90),
  igst: n(0),
  cess: n(0),
  ...o,
});
const facts = (o: Partial<CheckFacts> = {}): CheckFacts => ({
  einvoice: true,
  eway: false,
  today: '2026-12-31',
  hsnDigits: 4,
  twin: null,
  docAgeDays: 180,
  ...o,
});
const codes = (h: Head, l = [line()], f = facts()) =>
  checkBill(gstBillOf(h, l), f).map((x) => `${x.code}/${x.kind}`);

describe('gst payload and check', () => {
  it.each([
    ['bill', { tranNature: 'SALE' }, 'from'],
    ['challan', { docType: 'CHALLAN', sourceModule: 'DELIVERY' }, 'from'],
    ['sale return', { docType: 'CREDIT_NOTE', tranNature: 'SALES_RETURN' }, 'to'],
    ['challan return', { docType: 'CHALLAN', docFlow: 'INWARD' }, 'to'],
  ] as const)('an end that says only our branch changes no JSON: %s', (_what, o, ours) => {
    const band = {
      from: none,
      to: none,
      mode: 'ROAD',
      transporterName: null,
      transporterGstin: null,
      lrNo: 'LR-9',
      lrDate: '2026-12-30',
      distance: 42,
    };
    const without = gstBillOf(head({ ...o, band }), [line()]);
    const named = gstBillOf(
      head({ ...o, band: { ...band, [ours]: { ...none, name: 'Coimbatore Branch' } } }),
      [line()],
    );
    expect(named).toEqual(without);
    expect([named.dispatch, named.ship]).toEqual([null, null]);
    expect(ewaybillPayload(named)).toEqual(ewaybillPayload(without));
    expect(einvoicePayload(named)).toEqual(einvoicePayload(without));
    expect(ewaybillPayload(named)).toMatchObject({ transactionType: 1 });
  });

  it('writes the e-invoice in the form of the portal, without empty fields', () => {
    const p = einvoicePayload(
      gstBillOf(head({ total: n(1340.45), roundOff: n(0.45) }), [line()]),
    ) as Record<string, any>;
    expect(p).toMatchObject({
      Version: '1.1',
      TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N' },
      DocDtls: { Typ: 'INV', No: 'ZT-bil00054', Dt: '30/12/2026' },
      BuyerDtls: { Gstin: '33AAPCA6346P1Z2', Pos: '33', Pin: 621801, Loc: 'Andimadam' },
      // 160 of charges: whatever the lines and the round-off leave.
      ValDtls: {
        AssVal: 1000,
        CgstVal: 90,
        OthChrg: 160,
        Discount: 0,
        RndOffAmt: 0.45,
        TotInvVal: 1340.45,
      },
    });
    expect(p.ItemList[0]).toMatchObject({
      UnitPrice: 500,
      TotAmt: 1000,
      AssAmt: 1000,
      GstRt: 18,
      TotItemVal: 1180,
      Unit: 'PCS',
    });
    expect(JSON.stringify(p)).not.toMatch(/""|null/);
    expect(p).not.toHaveProperty('EwbDtls');
  });

  it('works the price back from the taxable value when the tax is inside the rate', () => {
    const p = einvoicePayload(
      gstBillOf(head(), [line({ rate: n(590), discount: n(0) })]),
    ) as Record<string, any>;
    expect(p.ItemList[0]).toMatchObject({
      UnitPrice: 500,
      TotAmt: 1000,
      Discount: 0,
      AssAmt: 1000,
    });
  });

  it('names the original bill on a credit note', () => {
    const p = einvoicePayload(
      gstBillOf(
        head({
          docType: 'CREDIT_NOTE',
          tranNature: 'SALES_RETURN',
          origNo: 'bil00012',
          origDate: '2026-12-01',
        }),
        [line()],
      ),
    ) as Record<string, any>;
    expect(p.DocDtls.Typ).toBe('CRN');
    expect(p.RefDtls.PrecDocDtls).toEqual([{ InvNo: 'bil00012', InvDt: '01/12/2026' }]);
  });

  it('turns the two sides of an e-way bill for goods that come back', () => {
    const p = ewaybillPayload(
      gstBillOf(head({ docType: 'CHALLAN', docFlow: 'INWARD', purpose: 'JOB_WORK' }), [line()]),
    );
    expect(p).toMatchObject({
      supplyType: 'I',
      subSupplyType: '6',
      docType: 'CHL',
      fromTrdName: 'ANNAI AGENCIES',
      toTrdName: 'VK Stores',
    });
  });

  it('finds nothing wrong in a good bill', () => {
    expect(codes(head())).toEqual([]);
  });

  it('uses the corrected customer where the copy on the bill is wrong, and only there', () => {
    const bad = head({
      party: { ...head().party, pin: '12', gstin: '33AAPCA6346P1Z3', place: '' },
    });
    expect(codes(bad)).toEqual([
      'GST_CHECK_GSTIN_WRONG/CUSTOMER',
      'GST_CHECK_PLACE/CUSTOMER',
      'GST_CHECK_PIN_WRONG/CUSTOMER',
    ]);
    const ledger = { ...head().party, name: 'NEW NAME' };
    const bill = gstBillOf({ ...bad, ledger }, [line()]);
    expect(checkBill(bill, facts())).toEqual([]);
    expect(bill.buyer).toMatchObject({
      pin: '621801',
      gstin: '33AAPCA6346P1Z2',
      legalName: 'ANNAI AGENCIES',
    });
  });

  it('names the card each fault is corrected in', () => {
    expect(codes(head({ party: { ...head().party, pin: '682001' } }))).toEqual([
      'GST_CHECK_PIN_STATE/CUSTOMER',
    ]);
    expect(
      codes(head(), [
        line({ hsn: null }),
        line({ no: 2, hsn: null, taxable: n(0), cgst: n(0), sgst: n(0) }),
      ]),
    ).toEqual(['GST_CHECK_HSN_MISSING/ITEM']);
    expect(codes(head(), [line({ hsn: '2106' })], facts({ hsnDigits: 6 }))).toEqual([
      'GST_CHECK_HSN_SHORT/ITEM',
    ]);
    expect(codes(head(), [line({ uqc: null })])).toEqual(['GST_CHECK_UNIT/UNIT']);
    // An amount on a ledger (a note made in Vouchers): no item card and no unit to correct.
    expect(
      codes(head(), [
        line({ itemId: null, unitId: null, unitName: null, uqc: null, hsn: null, masterHsn: null }),
      ]),
    ).toEqual(['GST_CHECK_HSN_MISSING/BILL']);
    expect(codes(head(), [line({ taxRate: n(17) })])).toEqual(['GST_CHECK_TAX/BILL']);
    expect(codes(head({ docNo: 'PRN/2026-2027/D14/00001' }))).toEqual(['GST_DOC_NO_TOO_LONG/BILL']);
    expect(codes(head(), [line()], facts({ twin: { branch: 'Counter2' } }))).toEqual([
      'GST_DOC_NO_TWO_BRANCHES/BILL',
    ]);
    expect(codes(head({ docDate: '2027-01-02' }))).toEqual(['GST_CHECK_DATE_FUTURE/BILL']);
    expect(codes(head({ docDate: '2026-06-01' }), [line()], facts({ eway: true }))).toEqual([
      'GST_EWB_TOO_OLD/BILL',
    ]);
  });

  it('needs no GST number for the e-way bill alone', () => {
    const b2c = head({ party: { ...head().party, gstin: null } });
    expect(codes(b2c)).toEqual(['GST_CHECK_GSTIN_MISSING/CUSTOMER']);
    expect(codes(b2c, [line()], facts({ einvoice: false, eway: true }))).toEqual([]);
  });

  it('puts one customer with three bills in one group', () => {
    const found = ['a', 'b', 'c'].map((id) => {
      const bill = gstBillOf(
        head({ gdrId: id, docNo: id, party: { ...head().party, pin: null } }),
        [line()],
      );
      return { bill, faults: checkBill(bill, facts()) };
    });
    const groups = groupFaults(found);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      code: 'GST_CHECK_PIN_MISSING',
      kind: 'CUSTOMER',
      id: 'c1',
      name: 'ANNAI AGENCIES',
    });
    expect(groups[0].docs.map((d) => d.docNo)).toEqual(['a', 'b', 'c']);
  });
});
