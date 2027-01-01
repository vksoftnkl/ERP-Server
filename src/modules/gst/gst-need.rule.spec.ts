import { einvoiceKindOf, einvoiceOnFor, ewayPossible, type GstNeedDoc } from './gst-need.rule';

const doc = (o: Partial<GstNeedDoc> = {}): GstNeedDoc => ({
  docType: 'INVOICE',
  docFlow: 'OUTWARD',
  sourceModule: 'SALES',
  supplyNature: 'INTRA_STATE',
  partyGstin: '33ABCDE1234F1Z5',
  isReverseCharge: false,
  lines: [{ taxability: 'TAXABLE' }],
  ...o,
});

describe('gst-need.rule', () => {
  it.each<[string, Partial<GstNeedDoc>, string]>([
    ['an invoice to a GST customer', {}, 'SALE'],
    ['a credit note', { docType: 'CREDIT_NOTE' }, 'SALE'],
    ['a debit note', { docType: 'DEBIT_NOTE' }, 'SALE'],
    ['a bill to a customer without a GST number', { partyGstin: null }, 'NONE'],
    ['a blank GST number', { partyGstin: '   ' }, 'NONE'],
    ['an export without a GST number', { partyGstin: null, supplyNature: 'EXPORT' }, 'SALE'],
    ['a bill of supply', { docType: 'BILL_OF_SUPPLY' }, 'NONE'],
    ['a challan', { docType: 'DELIVERY_CHALLAN' }, 'NONE'],
    ['only exempt goods', { lines: [{ taxability: 'EXEMPT' }] }, 'NONE'],
    [
      'one taxable line among exempt ones',
      { lines: [{ taxability: 'EXEMPT' }, { taxability: 'TAXABLE' }] },
      'SALE',
    ],
    ['no lines', { lines: [] }, 'NONE'],
    ['a normal purchase', { docFlow: 'INWARD', sourceModule: 'PURCHASE' }, 'NONE'],
    [
      'reverse charge from a seller without a number',
      { docFlow: 'INWARD', sourceModule: 'ACCOUNTS', isReverseCharge: true, partyGstin: null },
      'SELF',
    ],
    [
      'reverse charge from a registered seller',
      { docFlow: 'INWARD', sourceModule: 'ACCOUNTS', isReverseCharge: true },
      'NONE',
    ],
    [
      'reverse charge on an import',
      {
        docFlow: 'INWARD',
        sourceModule: 'ACCOUNTS',
        isReverseCharge: true,
        supplyNature: 'IMPORT',
      },
      'SELF',
    ],
    [
      'a challan return',
      { docFlow: 'INWARD', docType: 'CHALLAN', isReverseCharge: true, partyGstin: null },
      'NONE',
    ],
  ])('%s', (_label, over, kind) => {
    expect(einvoiceKindOf(doc(over))).toBe(kind);
  });

  it('counts from the start date on, and only with the tick', () => {
    expect(einvoiceOnFor({ on: true, startDate: '2026-04-01' }, '2026-04-01')).toBe(true);
    expect(einvoiceOnFor({ on: true, startDate: '2026-04-01' }, '2026-03-31')).toBe(false);
    expect(einvoiceOnFor({ on: true, startDate: null }, '2020-01-01')).toBe(true);
    expect(einvoiceOnFor({ on: false, startDate: null }, '2026-04-01')).toBe(false);
    expect(einvoiceOnFor(null, '2026-04-01')).toBe(false);
  });

  it('asks the e-way limit for what goes out and for sales goods coming back', () => {
    expect(ewayPossible({ docFlow: 'OUTWARD', sourceModule: 'PURCHASE' })).toBe(true);
    expect(ewayPossible({ docFlow: 'INWARD' })).toBe(true);
    expect(ewayPossible({ docFlow: 'INWARD', sourceModule: 'PURCHASE' })).toBe(false);
    // No source module named means SALES.
    expect(ewayPossible({ docFlow: 'OUTWARD' })).toBe(true);
  });

  it.each(['OUTWARD', 'INWARD', 'INTERNAL'] as const)(
    'never asks the e-way limit for an accounts document (%s): no goods move',
    (docFlow) => {
      expect(ewayPossible({ docFlow, sourceModule: 'ACCOUNTS' })).toBe(false);
    },
  );

  it('never asks the e-way limit when the goods all went out on challans; the e-invoice rule does not change', () => {
    expect(ewayPossible({ docFlow: 'OUTWARD', goodsAlreadyMoved: true })).toBe(false);
    expect(ewayPossible({ docFlow: 'OUTWARD', goodsAlreadyMoved: false })).toBe(true);
    expect(einvoiceKindOf(doc({ goodsAlreadyMoved: true }))).toBe('SALE');
  });

  it('still needs an e-invoice for an accounts sale to a GST customer', () => {
    expect(einvoiceKindOf(doc({ sourceModule: 'ACCOUNTS' }))).toBe('SALE');
  });
});
