import { BillReadLearnRepository } from '../bill-read.repository';

// OCR Read bill — what was learned, read back; every read bound to the company it is asked for
const CO = '01a2aaaa-0000-7000-8000-0000000000c0', SUP = '01a2aaaa-0000-7000-8000-00000000005a';
const layout = { kind: 'PDF', table: { x0: 0.05, y0: 0.1, x1: 0.95, y1: 0.4 }, headWords: ['Item'], columns: [{ meaning: 'name', x0: 0.1, x1: 0.4 }], spots: {} };
function build(rows: unknown[]) {
  const $queryRaw = jest.fn(async (..._a: unknown[]) => rows);
  const sql = () => ($queryRaw.mock.calls[0][0] as unknown as string[]).join('?');
  const values = () => $queryRaw.mock.calls[0].slice(1);
  return { repo: new BillReadLearnRepository({ $queryRaw } as never), $queryRaw, sql, values };
}

describe('learnedNames', () => {
  it('asks for nothing when there are no names', async () => {
    const t = build([]);
    expect(await t.repo.learnedNames(CO, SUP, [])).toEqual([]);
    expect(t.$queryRaw).not.toHaveBeenCalled();
  });
  it('reads the live rows of that company + supplier for those names', async () => {
    const t = build([{ name_norm: 'GREEN TEA 500 G', item_id: 'i1', uom_id: null }]);
    expect(await t.repo.learnedNames(CO, SUP, ['GREEN TEA 500 G', 'X'])).toEqual([{ nameNorm: 'GREEN TEA 500 G', itemId: 'i1', uomId: null }]);
    expect(t.sql()).toMatch(/psn_company_id = \?::uuid AND psn_supplier_id = \?::uuid\s+AND psn_name_norm = ANY\(\?::text\[\]\) AND NOT psn_is_deleted/);
    expect(t.sql()).toMatch(/JOIN inventory\.item_master im ON im\.item_id = psn_item_id/);       // a switched-off item is not an answer
    expect(t.sql()).toMatch(/im\.item_is_active AND NOT im\.item_is_deleted AND \(im\.item_company_id IS NULL OR im\.item_company_id = psn_company_id\)/);
    expect(t.values()).toEqual([CO, SUP, ['GREEN TEA 500 G', 'X']]);
  });
});

describe('activeLayout', () => {
  it('is the ACTIVE live layout of that company + supplier + kind', async () => {
    const t = build([{ id: 'l1', kind: 'PDF', version: 3, layout }]);
    expect(await t.repo.activeLayout(CO, SUP, 'PDF')).toEqual({ id: 'l1', kind: 'PDF', version: 3, layout });
    expect(t.sql()).toMatch(/pbl_company_id = \?::uuid AND pbl_supplier_id = \?::uuid AND pbl_kind = \?\s+AND pbl_is_active AND NOT pbl_is_deleted/);
    expect(t.values()).toEqual([CO, SUP, 'PDF']);
  });
  it('none, or a stored layout that is not a Layout: null (the bill is read the general way)', async () => {
    expect(await build([]).repo.activeLayout(CO, SUP, 'SCAN')).toBeNull();
    expect(await build([{ id: 'l1', kind: 'PDF', version: 1, layout: { kind: 'PDF' } }]).repo.activeLayout(CO, SUP, 'PDF')).toBeNull();
  });
});

describe('activeSheetLayout (Excel, kind XLSX)', () => {
  const sheet = { kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'item', col: 'B', meaning: 'name' }, { heading: 'qty', col: 'D', meaning: 'qty' }], header: {} };
  it('is his active layout of that kind; a stored one that is not a sheet layout: null', async () => {
    const t = build([{ id: 'l9', kind: 'XLSX', version: 2, layout: sheet }]);
    expect(await t.repo.activeSheetLayout(CO, SUP)).toEqual({ id: 'l9', kind: 'XLSX', version: 2, layout: sheet });
    expect(t.values()).toEqual([CO, SUP, 'XLSX']);
    expect(await build([{ id: 'l9', kind: 'XLSX', version: 2, layout }]).repo.activeSheetLayout(CO, SUP)).toBeNull();
    expect(await build([]).repo.activeSheetLayout(CO, SUP)).toBeNull();
  });
  it('holds no charges: layoutCharges passes it over, also when it is the newest', async () => {
    const charges = [{ name: 'LABOUR', chargeId: null }];
    expect(await build([{ layout: sheet }, { layout: { ...layout, charges } }]).repo.layoutCharges(CO, SUP)).toEqual(charges);
  });
});

describe('layoutCharges: the charges taught, from the newest layout of either kind (owner 26-12: PDF and photo alike)', () => {
  const picks = [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: '385cc2f6-7517-47d1-8008-03e06315882b' }, { name: 'LABOUR', chargeId: null }];
  it('reads the active live layouts of that company + supplier, of both kinds, the last saved first', async () => {
    const t = build([{ layout: { ...layout, kind: 'SCAN', charges: picks } }, { layout: { ...layout, charges: [] } }]);
    expect(await t.repo.layoutCharges(CO, SUP)).toEqual(picks);
    expect(t.sql()).toMatch(/pbl_company_id = \?::uuid AND pbl_supplier_id = \?::uuid\s+AND pbl_is_active AND NOT pbl_is_deleted\s+ORDER BY COALESCE\(pbl_modified_on, pbl_created_on\) DESC, pbl_id/);
    expect(t.sql()).not.toMatch(/pbl_kind/);                                                    // either kind
    expect(t.values()).toEqual([CO, SUP]);
  });
  it('the newest rules even when it holds no picks (a pick taken out is out for both kinds)', async () => {
    expect(await build([{ layout }, { layout: { ...layout, kind: 'SCAN', charges: picks } }]).repo.layoutCharges(CO, SUP)).toEqual([]);
    expect(await build([{ layout: { ...layout, charges: [] } }, { layout: { ...layout, kind: 'SCAN', charges: picks } }]).repo.layoutCharges(CO, SUP)).toEqual([]);
  });
  it('a pick\'s spot (a box drawn on the Teach, 28-12) comes with it; a bad spot makes the layout no Layout', async () => {
    const drawn = [{ name: 'Freight Charges', chargeId: null, spot: { x: 0.5, y: 0.6, w: 0.4, h: 0.02 } }, { name: 'LABOUR', chargeId: null, spot: null }];
    expect(await build([{ layout: { ...layout, charges: drawn } }]).repo.layoutCharges(CO, SUP)).toEqual([drawn[0], { name: 'LABOUR', chargeId: null }]);
    expect(await build([{ layout: { ...layout, charges: [{ name: 'X', chargeId: null, spot: { x: 0.9, y: 0, w: 0.5, h: 0.1 } }] } }, { layout: { ...layout, charges: picks } }]).repo.layoutCharges(CO, SUP)).toEqual(picks);
  });
  it('an item pick (a row taught as an item, 28-12) comes with item true, the key only when true; one with a charge id makes the layout no Layout', async () => {
    const mixed = [{ name: 'PACKING & FORWARDING', chargeId: null, item: true }, { name: 'LABOUR', chargeId: null, item: false }];
    expect(await build([{ layout: { ...layout, charges: mixed } }]).repo.layoutCharges(CO, SUP)).toEqual([mixed[0], { name: 'LABOUR', chargeId: null }]);
    expect(await build([{ layout: { ...layout, charges: [{ name: 'X', chargeId: '385cc2f6-7517-47d1-8008-03e06315882b', item: true }] } }, { layout: { ...layout, charges: picks } }]).repo.layoutCharges(CO, SUP)).toEqual(picks);
  });
  it('a stored layout that is not a Layout is passed over; none at all: []', async () => {
    expect(await build([{ layout: { kind: 'PDF', charges: [{ name: 'X', chargeId: null }] } }, { layout: { ...layout, charges: picks } }]).repo.layoutCharges(CO, SUP)).toEqual(picks);
    expect(await build([{ layout: { ...layout, charges: [{ name: 'X', chargeId: 'not-a-uuid' }] } }]).repo.layoutCharges(CO, SUP)).toEqual([]);
    expect(await build([]).repo.layoutCharges(CO, SUP)).toEqual([]);
  });
});

describe('readBillEnabled (purchase.read_bill, company scope)', () => {
  it.each([['true', true], ['TRUE', true], ['false', false], ['', false], [null, false]])('value %j → %s', async (value, want) => {
    const t = build([{ value }]);
    expect(await t.repo.readBillEnabled(CO)).toBe(want);
    expect(t.sql()).toContain("fn_app_settings_effective(?::uuid, NULL::uuid, NULL::uuid, NULL::uuid)");
    expect(t.sql()).toContain("out_asd_key = 'purchase.read_bill'");
    expect(t.values()).toEqual([CO]);
  });
  it('not defined in this database: null', async () => expect(await build([]).repo.readBillEnabled(CO)).toBeNull());
});
