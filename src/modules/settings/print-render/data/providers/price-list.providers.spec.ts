import { GoneException } from '@nestjs/common';
import type { StoredRun } from '../../../../reports/price-list/price-list-run.store';
import type { PriceListRow, RunChoices, UnitCell } from '../../../../reports/price-list/types/price-list.types';
import {
  PRICE_LIST_PRINT_PROVIDERS,
  PriceListPrintSource,
  PriceListStaffRowsProvider,
  compactRows,
  headRow,
  productRows,
  refusalText,
  schemeRows,
  staffRows,
} from './price-list.providers';

/**
 * Plan §5.4: the customer providers (head, rows, schemes, compact_rows) carry
 * NO stock, cost or min field — even on a run made by a user with OVERRIDE
 * and Stock ticked. staff_rows adds stock, never cost or min.
 */

const FORBIDDEN = /stock|in_hand|ordered|available|cost|min(?!e)|margin/i;

function unit(over: Partial<UnitCell>): UnitCell {
  return {
    iucId: 'pc',
    unitName: 'Pc',
    factor: '1',
    role: 'BASE',
    mrp: '20.00',
    levels: { '1': '16.50', '2': '18.00' },
    cust: null,
    custOwn: false,
    cost: '12.00',
    min: '15.00',
    changed: {},
    aheadLevels: [],
    ...over,
  };
}

function row(id: string, over: Partial<PriceListRow> = {}): PriceListRow {
  return {
    rowKey: id,
    itemId: id,
    code: `C-${id}`,
    name: `Product ${id}`,
    nameTa: null,
    groupKey: 'g1',
    groupName: 'Biscuits',
    unitsText: 'Box 24 · Pc',
    units: [unit({ iucId: 'box', unitName: 'Box', role: 'FIRST', mrp: '480.00', levels: { '1': '396.00', '2': '420.00' } }), unit({})],
    gstPerc: '18',
    offerChip: 'QTY',
    offers: [{ levelId: 1, text: 'Pc 12+: 15.50' }],
    schemeNos: [1],
    chips: [],
    noPrice: false,
    changed: false,
    ahead: false,
    stock: { inHand: '-12', ordered: '30', available: '-42', unit: 'Pc' },
    ...over,
  };
}

const choices: RunChoices = {
  companyId: 'c1', branchId: 'b1', asOn: '2026-12-14', customerId: null, units: 'TWO', paper: 'STANDARD',
  stock: true, groupIds: [], brandIds: [], categoryIds: [], groupBy: 'GROUP', priceListOnly: true, godownId: null,
  withGst: true, noPrice: 'LEAVE_OUT', changedSince: { mode: 'NONE', date: null }, onlyChanged: false,
  columns: { mrp: true, gst: true, offers: true, costMin: true }, paperLevelIds: null, compactLevelId: null,
  print: { qtyOffers: true, schemes: true, itemCode: true, newPagePerGroup: true, tamil: null },
  greeting: 'Dear customer', message: null, validUntil: '2026-12-31', templateId: null,
};

function run(over: Partial<StoredRun> = {}): StoredRun {
  return {
    runId: 'r1', userId: 'u1', companyId: 'c1', createdAt: 0, lastUsed: 0,
    choices,
    head: {
      companyId: 'c1', companyName: 'Acme Foods', branchId: 'b1', branchName: 'Coimbatore', asOn: '2026-12-14',
      asOnText: '14/12/2026', customer: null, withGst: true, units: 'TWO', paper: 'STANDARD', tamil: false,
    },
    levels: [
      { id: 1, name: 'Whole Sale', short: 'WS', letter: 'A' },
      { id: 2, name: 'Retail', short: 'RET', letter: 'B' },
    ],
    tiles: {} as StoredRun['tiles'],
    changedSinceFrom: { mode: 'NONE', date: null, sentOnText: null },
    groups: [{ key: 'g1', name: 'Biscuits', count: 3 }],
    schemes: [{ no: 1, id: 's1', name: 'Diwali', datesText: '01/12/2026 to 31/12/2026', offerText: 'Buy 10+: 5% off', conditionsText: '', coversText: 'All products', kind: 'ITEM', levelId: null }],
    warnings: [],
    rows: [row('a'), row('b', { noPrice: true, units: [unit({ levels: { '1': null, '2': null } })] }), row('c')],
    extra: new Map(),
    stockRead: true,
    at: '2026-12-14T11:42:00',
    fyText: '2026-27',
    company: { addr1: '1 Main Rd', addr2: null, addr3: 'Coimbatore 641001', gstin: '33AAAAA0000A1Z5', phone: '0422 123' },
    ...over,
  };
}

const keysOf = (rows: Record<string, unknown>[] | Record<string, unknown>) =>
  [...new Set((Array.isArray(rows) ? rows : [rows]).flatMap((r) => Object.keys(r)))];

describe('price-list print providers', () => {
  it('registers the five codes', () => {
    const codes = PRICE_LIST_PRINT_PROVIDERS.map((P) => new P({} as never).code);
    expect(codes).toEqual([
      'reports.price_list.head',
      'reports.price_list.rows',
      'reports.price_list.schemes',
      'reports.price_list.compact_rows',
      'reports.price_list.staff_rows',
    ]);
  });

  it('the customer providers carry no stock, cost or min key', () => {
    const r = run();
    for (const rows of [
      headRow(r, 'vk', new Date('2026-12-14T06:12:00Z')),
      productRows(r),
      schemeRows(r),
      compactRows(r, 54, 62),
    ]) {
      const keys = keysOf(rows);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter((k) => FORBIDDEN.test(k))).toEqual([]);
      expect(JSON.stringify(rows)).not.toContain('12.00'); // the cost value never leaks into a text
      expect(JSON.stringify(rows)).not.toContain('-42');
    }
  });

  it('the head: company block, levels as rate heads, texts', () => {
    const h = headRow(run(), 'vk', new Date('2026-12-14T06:12:00Z'));
    expect(h).toMatchObject({
      company_name: 'Acme Foods',
      company_addr3: 'Coimbatore 641001',
      company_phone: '0422 123',
      title: 'PRICE LIST',
      as_on_text: '14/12/2026',
      valid_until_text: 'Valid until 31/12/2026',
      for_text: '',
      greeting: 'Dear customer',
      rate_cols: 2,
      rate1_head: 'Whole Sale',
      rate2_head: 'Retail',
      rate3_head: '',
      printed_text: 'Printed 14/12/2026 11:42 AM by vk',
      product_count: 2,
      scheme_count: 1,
      staff: false,
    });
  });

  it('rows: No price "Leave out" drops the product; one line per rate; new page per group', () => {
    const rows = productRows(run());
    expect(rows.map((r) => r.code)).toEqual(['C-a', 'C-c']);
    expect(rows[0]).toMatchObject({
      no: 1,
      star_text: '*1',
      pack_text: 'Box 24 · Pc',
      rate1_text: '(Box) 396.00, (Pc) 16.50',
      rate2_text: '(Box) 420.00, (Pc) 18.00',
      mrp_text: '20.00',
      gst_text: '18%',
      offer_text: 'WS: Pc 12+: 15.50',
      new_page: false,
      group_count: 2,
    });
    const ask = productRows(run({ choices: { ...choices, noPrice: 'ASK_US' } }));
    expect(ask.map((r) => r.rate1_text)).toContain('Ask us');
  });

  it('a customer list prints one "Rate" column with their rate', () => {
    const r = run({
      choices: { ...choices, customerId: 'cu1' },
      head: { ...run().head, customer: { id: 'cu1', name: 'Ravi Stores', area: 'RS Puram', levelId: 1, levelName: 'Whole Sale', lang: 'en' } },
      rows: [row('a', { units: [unit({ cust: '16.00', custOwn: true })] })],
    });
    expect(headRow(r, null, new Date())).toMatchObject({ rate_cols: 1, rate1_head: 'Rate', for_text: 'For Ravi Stores, RS Puram' });
    expect(productRows(r)[0]).toMatchObject({ rate1_text: '16.00', rate2_text: '' });
  });

  describe('review N5 ("dont show cost price"): a Cost / Min customer rate never prints', () => {
    const forLevel = (levelId: number, paper: 'STANDARD' | 'COMPACT' = 'STANDARD') =>
      run({
        choices: { ...choices, customerId: 'cu1', paper },
        head: { ...run().head, customer: { id: 'cu1', name: 'Ravi Stores', area: 'RS Puram', levelId, levelName: `L${levelId}`, lang: 'en' } },
        rows: [row('a', { units: [unit({ cust: '12.00', custOwn: false })], offers: [{ levelId, text: 'Pc 12+: 11.40' }] })],
      });

    it.each([7, 6])('level %i: the dataset rows print "—" and no qty offer (rows, staff rows, compact)', (levelId) => {
      const std = productRows(forLevel(levelId))[0];
      expect(std).toMatchObject({ rate1_text: '—', offer_text: '' });
      expect(JSON.stringify(std)).not.toContain('12.00');
      const stock = new Map([['a', { inHand: '1', ordered: '0', available: '1', unit: 'Pc' }]]);
      expect(staffRows(forLevel(levelId), stock)[0]).toMatchObject({ rate1_text: '—', offer_text: '' });
      const compact = compactRows(forLevel(levelId, 'COMPACT'), 54, 62);
      const rates = compact.flatMap((x) => [x.left_rate_text, x.right_rate_text]);
      expect(rates).toContain('—');
      expect(JSON.stringify(compact)).not.toContain('12.00');
    });

    it('any other level prints the rate and its offers as before', () => {
      expect(productRows(forLevel(1))[0]).toMatchObject({ rate1_text: '12.00', offer_text: 'Pc 12+: 11.40' });
      const rates = compactRows(forLevel(2, 'COMPACT'), 54, 62).flatMap((x) => [x.left_rate_text, x.right_rate_text]);
      expect(rates).toContain('12.00');
    });

    it('a general list (no customer) is untouched: the level columns stay', () => {
      expect(productRows(run())[0]).toMatchObject({ rate1_text: '(Box) 396.00, (Pc) 16.50' });
    });
  });

  it('schemes are empty when the Schemes tick is off', () => {
    expect(schemeRows(run({ choices: { ...choices, print: { ...choices.print, schemes: false } } }))).toEqual([]);
  });

  it('compact rows pair the group heading and the products', () => {
    const r = run({ choices: { ...choices, paper: 'COMPACT', compactLevelId: 2 } });
    const rows = compactRows(r, 54, 62);
    expect(rows[0]).toMatchObject({ page_no: 1, line_no: 1, left_kind: 'GROUP', left_name: 'Biscuits' });
    expect(rows.flatMap((x) => [x.left_rate_text, x.right_rate_text])).toContain('(Box) 420.00, (Pc) 18.00');
  });

  it('staff rows add stock with its unit, never cost or min', () => {
    const r = run();
    const stock = new Map(r.rows.map((x) => [x.itemId, x.stock!]));
    const rows = staffRows(r, stock);
    expect(rows[0]).toMatchObject({ in_hand_text: '-12 Pc', ordered_text: '30 Pc', available_text: '-42 Pc' });
    expect(keysOf(rows).filter((k) => /cost|min(?!e)/i.test(k))).toEqual([]);
  });

  it('a refusal reaches the render with its code first', () => {
    const gone = new GoneException({
      success: false,
      message: 'Price List run expired',
      errors: [{ field: 'runId', code: 'PRICE_LIST_RUN_EXPIRED', message: 'Press Show again.' }],
    });
    expect(refusalText(gone)).toBe('PRICE_LIST_RUN_EXPIRED: Press Show again.');
  });

  describe('review N1: staff_rows only in a PRICE_LIST_STAFF design', () => {
    const VERSION = '01a27511-5b95-7a6a-b7fd-7e27f57ce0fb';
    const sourceWith = (code: string | null) => {
      const prisma = { $queryRaw: jest.fn().mockResolvedValue(code === null ? [] : [{ code }]) };
      return { source: new PriceListPrintSource({} as never, prisma as never), prisma };
    };

    it('the staff purpose passes (one read of version -> template -> purpose)', async () => {
      const { source, prisma } = sourceWith('PRICE_LIST_STAFF');
      await expect(source.assertStaffDesign(VERSION)).resolves.toBeUndefined();
      const sql = (prisma.$queryRaw.mock.calls[0][0] as string[]).join('?');
      expect(sql).toContain('public.print_template_version v');
      expect(sql).toContain('p.ppo_id = t.ptl_purpose_id');
    });

    it('a customer design, an unknown revision or none at all is refused with the code first', async () => {
      for (const code of ['PRICE_LIST', null]) {
        const { source } = sourceWith(code);
        await expect(source.assertStaffDesign(VERSION)).rejects.toThrow(/^PRICE_LIST_STAFF_DESIGN_ONLY: /);
      }
      const { source, prisma } = sourceWith('PRICE_LIST_STAFF');
      await expect(source.assertStaffDesign(undefined)).rejects.toThrow(/^PRICE_LIST_STAFF_DESIGN_ONLY: /);
      await expect(source.assertStaffDesign('not-a-uuid')).rejects.toThrow(/^PRICE_LIST_STAFF_DESIGN_ONLY: /);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it('the provider checks the design before it reads the run', async () => {
      const source = {
        assertStaffDesign: jest.fn().mockRejectedValue(new Error('PRICE_LIST_STAFF_DESIGN_ONLY: x')),
        data: jest.fn(),
      };
      const provider = new PriceListStaffRowsProvider(source as never);
      const request = { context: {} as never, params: {}, lang: 'en', rowLimit: 500, versionId: VERSION };
      await expect(provider.resolve(request)).rejects.toThrow('PRICE_LIST_STAFF_DESIGN_ONLY');
      expect(source.assertStaffDesign).toHaveBeenCalledWith(VERSION);
      expect(source.data).not.toHaveBeenCalled();
      source.assertStaffDesign.mockResolvedValue(undefined);
      source.data.mockResolvedValue({ run: run(), stock: null });
      await expect(provider.resolve(request)).resolves.toHaveLength(2); // b has no price (Leave out)
      expect(source.data).toHaveBeenCalledWith(request, true);
    });
  });
});
