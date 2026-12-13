import {
  STOCK_TYPE_SPLITS,
  TXN_DOC_REGISTRY,
  TXN_DOC_TYPES,
  TXN_LEGACY_ANCHOR_FALLBACK,
} from './txn-adjacent.registry';

/**
 * The registry's strings go into the walk's SQL through Prisma.raw. These
 * checks are what keep that safe: every identifier is a plain name, and the
 * fixed fragments use only the aliases the query defines.
 */
describe('TXN_DOC_REGISTRY', () => {
  const COLUMN = /^[a-z][a-z0-9_]*$/;
  const QUALIFIED = /^(h|vt)\.[a-z][a-z0-9_]*$/;

  it('has a spec for every docType and nothing else', () => {
    expect(Object.keys(TXN_DOC_REGISTRY).sort()).toEqual([...TXN_DOC_TYPES].sort());
  });

  it.each(TXN_DOC_TYPES)('%s names only plain identifiers', (docType) => {
    const spec = TXN_DOC_REGISTRY[docType];
    expect(spec.table).toMatch(/^[a-z]+\.[a-z][a-z0-9_]*$/);
    for (const column of [
      spec.id,
      spec.company,
      spec.branch,
      spec.year,
      spec.date,
      ...(spec.serial ? [spec.serial.column] : []),
      spec.createdOn,
      spec.status,
      spec.deleted,
      spec.refno,
    ]) {
      expect(column).toMatch(COLUMN);
    }
    expect(spec.type).toMatch(QUALIFIED);
    expect(spec.statuses.length).toBeGreaterThan(0);
  });

  it.each(TXN_DOC_TYPES)('%s reads `vt.` only through its own voucher-types join', (docType) => {
    const spec = TXN_DOC_REGISTRY[docType];
    const usesVt =
      [spec.type, spec.where ?? ''].some((s) => s.includes('vt.')) || spec.menu === 'VOUCHER_TYPE';
    if (usesVt) {
      expect(spec.join).toBe(
        'JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = h.avh_voucher_type_id',
      );
    } else {
      expect(spec.join).toBeUndefined();
    }
  });

  // A stock voucher type walks under ONE docType — unless STOCK_TYPE_SPLITS
  // names it, and then under exactly the two docTypes listed there, whose
  // `where`s are a condition and its NOT, so each row is in one walk and
  // never in two or none (BO-I07: TRANSFER_OUT = Godown Transfer on 41 +
  // Branch Outward on 192).
  it('keeps the stock types apart: a voucher type walks under one stock docType, or under a declared split', () => {
    const stock = TXN_DOC_TYPES.filter((t) => TXN_DOC_REGISTRY[t].table === 'stock.stock_voucher');
    expect(stock.every((t) => TXN_DOC_REGISTRY[t].types?.length)).toBe(true);

    const owners = new Map<string, string[]>();
    for (const docType of stock) {
      for (const type of TXN_DOC_REGISTRY[docType].types ?? []) {
        owners.set(type, [...(owners.get(type) ?? []), docType]);
      }
    }
    const shared = [...owners].filter(([, docTypes]) => docTypes.length > 1);
    expect(Object.fromEntries(shared.map(([type, docTypes]) => [type, [...docTypes].sort()]))).toEqual(
      Object.fromEntries(Object.entries(STOCK_TYPE_SPLITS).map(([type, pair]) => [type, [...pair].sort()])),
    );
  });

  it.each(Object.entries(STOCK_TYPE_SPLITS))(
    'splits %s by a condition and its exact NOT, each half on its own menu',
    (type, [half, rest]) => {
      const a = TXN_DOC_REGISTRY[half];
      const b = TXN_DOC_REGISTRY[rest];
      expect(a.types).toEqual([type]);
      expect(b.types).toEqual([type]);
      expect(a.where).toMatch(/^\(.+\)$/); // spliced after an AND: must be parenthesised
      expect(b.where).toBe(`(NOT ${a.where})`);
      expect(a.menu).not.toBe(b.menu);
    },
  );

  // Review S2: the split has ONE declared exception — an old build's
  // STOCK_TRANSFER with a branch outward on screen walks as BRANCH_OUTWARD
  // (the service probes the anchor against BRANCH_OUTWARD's own rows). The
  // rows walked are still exactly one half's, so the split stays exact; a
  // fallback may only name the other half of the same declared split.
  it('lets a legacy fallback pair only the two halves of one declared split', () => {
    expect(TXN_LEGACY_ANCHOR_FALLBACK).toEqual({ STOCK_TRANSFER: 'BRANCH_OUTWARD' });
    const halves = Object.values(STOCK_TYPE_SPLITS).map((pair) => [...pair].sort().join('|'));
    for (const [from, to] of Object.entries(TXN_LEGACY_ANCHOR_FALLBACK)) {
      expect(halves).toContain([from, to].sort().join('|'));
      expect(TXN_DOC_REGISTRY[to as keyof typeof TXN_DOC_REGISTRY].where).toBeDefined();
    }
  });

  it('walks a branch outward on 192, a godown transfer on 41, a branch inward on 193', () => {
    expect(TXN_DOC_REGISTRY.BRANCH_OUTWARD).toMatchObject({
      types: ['TRANSFER_OUT'],
      menu: 192,
      where: '(h.svh_to_branch_id IS NOT NULL AND h.svh_to_branch_id <> h.svh_branch_id)',
    });
    expect(TXN_DOC_REGISTRY.STOCK_TRANSFER).toMatchObject({
      types: ['TRANSFER_OUT'],
      menu: 41,
      where: '(NOT (h.svh_to_branch_id IS NOT NULL AND h.svh_to_branch_id <> h.svh_branch_id))',
    });
    expect(TXN_DOC_REGISTRY.STOCK_TRANSFER_RECEIPT).toMatchObject({ types: ['TRANSFER_IN'], menu: 193 });
    expect(TXN_DOC_REGISTRY.STOCK_TRANSFER_RECEIPT.where).toBeUndefined();
  });

  it('puts drafts where each list draws them', () => {
    expect(TXN_DOC_REGISTRY.RECEIPT.serial).toEqual({ column: 'avh_voucher_slno', draft: 'HIGH' });
    expect(TXN_DOC_REGISTRY.PAYMENT.serial).toEqual({ column: 'avh_voucher_slno', draft: 'HIGH' });
    expect(TXN_DOC_REGISTRY.VOUCHER.serial).toEqual({ column: 'avh_voucher_slno', draft: 'LOW' });
  });

  // Notes 152: ux_svh_slno counts svh_slno per device, and a POS bill's
  // sb_bill_slno comes from the device's own series. Neither can order a
  // date's documents across devices, so neither is in the walk key.
  it('leaves a per-device serial out of the key', () => {
    const stock = TXN_DOC_TYPES.filter((t) => TXN_DOC_REGISTRY[t].table === 'stock.stock_voucher');
    expect(stock).toHaveLength(6);
    for (const docType of stock) {
      expect(TXN_DOC_REGISTRY[docType].serial).toBeNull();
    }
    expect(TXN_DOC_REGISTRY.SALE_BILL.serial).toBeNull();
    // Numbered per device since plan v5 D16 (SRT/<year>/<device>/00001).
    expect(TXN_DOC_REGISTRY.SALE_RETURN.serial).toBeNull();
    // Per device since the challan plan §5.1 (DC2627D14-00001 / DR2627D14-00001).
    expect(TXN_DOC_REGISTRY.DELIVERY_CHALLAN.serial).toBeNull();
    expect(TXN_DOC_REGISTRY.DC_RETURN.serial).toBeNull();
  });

  it('keeps a branch-wide sales serial, NOT NULL, in the key', () => {
    for (const docType of ['QUOTATION', 'SALE_ORDER'] as const) {
      const serial = TXN_DOC_REGISTRY[docType].serial;
      expect(serial).not.toBeNull();
      expect(serial?.draft).toBeNull();
    }
  });
});
