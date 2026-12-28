import { msmeDueDays, PurchaseLookupService } from './purchase-lookup';

// The MSME pay-within rule (analysis §5, R27): micro / small manufacturers and service
// providers only; 15 days without a written agreement, the agreed days up to 45 with one.
describe('msmeDueDays', () => {
  it('micro manufacturer, no agreement → 15', () => expect(msmeDueDays('Micro', 'MANUFACTURER', false, null)).toBe(15));
  it('small service provider with an agreement of 30 → 30', () => expect(msmeDueDays('SMALL', 'Service', true, 30)).toBe(30));
  it('an agreement above 45 is capped at 45', () => expect(msmeDueDays('Micro', 'Manufacturer', true, 60)).toBe(45));
  it('an agreement without days → 45', () => expect(msmeDueDays('Small', 'Manufacturer', true, null)).toBe(45));
  it('medium enterprises are outside the rule', () => expect(msmeDueDays('Medium', 'Manufacturer', false, null)).toBeNull());
  it('traders are outside the rule', () => expect(msmeDueDays('Micro', 'TRADER', false, null)).toBeNull());
  it('activity not recorded → no date', () => expect(msmeDueDays('Micro', null, false, null)).toBeNull());
  it('not MSME → no date', () => expect(msmeDueDays(null, 'Manufacturer', false, null)).toBeNull());
});

// 2026-11-30 (PO rework P2b): pii_landed_cost_wot is already per BASE unit (calcPurchase landedCostWot ÷ the base qty),
// so item-context's baseCostWot must not divide it by pii_to_base_factor again (a Box ×12 line read 1/12 of its cost).
describe('PurchaseLookupService.itemContext — lastPurchases baseCostWot', () => {
  it('reads pii_landed_cost_wot as it is stored, per base unit', async () => {
    const queryRaw = jest.fn().mockImplementation((strings: TemplateStringsArray) =>
      Promise.resolve(
        // Txn date rule P0: no onDate = the business day (shop clock − till.day_cutoff).
        strings.join('?').includes("AT TIME ZONE 'Asia/Kolkata'") ? [{ d: '2026-12-04' }]
        : strings.join('?').includes('FROM inventory.item_master im') ? [{ item_name: 'ZT-PO-BOX', base_iuc: 'u', base_unit: 'PCS' }] : []));
    const service = new PurchaseLookupService({ $queryRaw: queryRaw } as never, { pendingLines: jest.fn().mockResolvedValue([]) } as never);
    await service.itemContext({ companyId: 'c', branchId: 'b', itemId: 'i' });
    const last = queryRaw.mock.calls.map((c) => (c[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ')).find((t) => t.includes('"baseCostWot"'))!;
    expect(last).toContain('pii.pii_landed_cost_wot AS "baseCostWot"');
    expect(last).not.toContain('pii_landed_cost_wot / NULLIF');
    // the strip's price: branch, then the company's own row before one with no company; ipm_id settles a tie
    const price = queryRaw.mock.calls.map((c) => (c[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ')).find((t) => t.includes('FROM inventory.item_price_master'))!;
    expect(price).toContain('ORDER BY (ipm_branch_id IS NULL), (ipm_company_id IS NULL), ipm_godown_id NULLS FIRST');
    expect(price).toMatch(/ipm_id LIMIT 1/);
  });
});
