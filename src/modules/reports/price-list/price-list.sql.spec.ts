import {
  changesSql,
  custRatesSql,
  inHandSql,
  lastSentSql,
  orderedSql,
  pricesSql,
  productsSql,
  qtySlabsSql,
  schemesSql,
  unitsSql,
} from './price-list.sql';

/**
 * The bulk reads (plan §5.3): every step reads the whole list at once
 * (`= ANY($n::uuid[])`), never one query per product. These pin the shape;
 * the live run on :3011 proves them against the DB.
 */
const CO = 'c0000000-0000-0000-0000-000000000001';
const BR = 'b0000000-0000-0000-0000-000000000001';
const IDS = ['i1', 'i2', 'i3'];
const flat = (s: { text: string }) => s.text.replace(/\s+/g, ' ');

describe('price-list.sql', () => {
  it('every per-item step binds the id list once as an array', () => {
    for (const q of [
      unitsSql(IDS),
      pricesSql(IDS, CO, BR),
      qtySlabsSql(IDS),
      changesSql(IDS, CO, BR, '2026-12-01'),
      inHandSql(IDS, CO, BR, null),
      orderedSql(IDS, CO, BR),
    ]) {
      expect(flat(q)).toMatch(/= ANY\(\$\d+::uuid\[\]\)/);
      expect(q.values.filter((v) => Array.isArray(v))).toEqual([IDS]);
    }
  });

  it('products: scope, Allow sales, the tick, subtrees by parent id, cap + 1', () => {
    const q = productsSql({
      companyId: CO,
      branchId: BR,
      priceListOnly: true,
      groupIds: ['g1'],
      brandIds: [],
      categoryIds: ['c1'],
      take: 20_001,
    });
    const sql = flat(q);
    expect(sql).toContain('WITH RECURSIVE gt AS');
    expect(sql).toContain('ct AS');
    expect(sql).not.toContain('bt AS');
    expect(sql).toContain('c.itg_parent_id = gt.id');
    expect(sql).toContain('i.item_allow_sales = true');
    expect(sql).toContain('i.item_price_list = true');
    expect(sql).toContain('i.item_company_id IS NULL OR i.item_company_id =');
    expect(q.values).toContain(20_001);
    const all = flat(productsSql({ companyId: CO, branchId: BR, priceListOnly: false, groupIds: [], brandIds: [], categoryIds: [], take: 5 }));
    expect(all).not.toContain('item_price_list = true');
    expect(all).not.toContain('WITH RECURSIVE');
  });

  it('prices: in scope and not deleted, ordered as the lookup reads them', () => {
    const sql = flat(pricesSql(IDS, CO, BR));
    expect(sql).toContain('p.ipm_is_deleted = false');
    expect(sql).toContain('ORDER BY p.ipm_item_id, p.ipm_uc_unit_id, p.ipm_id');
  });

  it('changes: headline rows only, from an IST point, the first per unit', () => {
    const sql = flat(changesSql(IDS, CO, BR, '2026-12-14T11:42:00'));
    expect(sql).toContain("c.ipcl_price_table = 'IPM'");
    expect(sql).toContain('c.ipcl_bucket_mrp IS NULL');
    expect(sql).toContain("::timestamp AT TIME ZONE 'Asia/Kolkata'");
    expect(sql).toContain('DISTINCT ON (c.ipcl_item_id, c.ipcl_unit_id)');
  });

  it('stock: SALEABLE in hand (godown optional), open orders CONFIRMED / PARTIAL', () => {
    expect(flat(inHandSql(IDS, CO, BR, 'gd1'))).toContain('b.sbl_godown_id =');
    expect(flat(inHandSql(IDS, CO, BR, null))).not.toContain('b.sbl_godown_id =');
    const ord = flat(orderedSql(IDS, CO, BR));
    expect(ord).toContain("o.so_status IN ('CONFIRMED', 'PARTIAL')");
    expect(ord).toContain("i.soi_line_status <> 'CANCELLED'");
    expect(ord).toContain('o.so_acc_year = i.soi_acc_year');
  });

  it('schemes: the phone filter plus the dates on As on', () => {
    const q = schemesSql(CO, '2026-12-14');
    const sql = flat(q);
    for (const part of [
      "p.prm_status = 'APPROVED'",
      'p.prm_auto_apply = true',
      'p.prm_coupon_batch_id IS NULL',
      'p.prm_is_active = true',
      'p.prm_is_deleted = false',
    ]) {
      expect(sql).toContain(part);
    }
    expect(sql).toMatch(/prm_start_date <= \$\d+::date/);
  });

  it('the customer\'s rates and the last Sent list are one read each', () => {
    expect(flat(custRatesSql('cu1'))).toContain('DISTINCT ON (r.csr_unit_rate_id)');
    expect(flat(lastSentSql(CO, BR, 'cu1'))).toContain('s.pls_customer_id =');
    expect(flat(lastSentSql(CO, BR, null))).toContain('s.pls_branch_id =');
  });

  it('review N8: the last Sent instant keeps its microseconds (no whole-second truncation)', () => {
    const sql = flat(lastSentSql(CO, BR, 'cu1'));
    expect(sql).toContain('\'YYYY-MM-DD"T"HH24:MI:SS.US\') AS at');
    expect(sql).not.toMatch(/HH24:MI:SS'\)/);
    // the change read takes that exact instant as an IST timestamp
    expect(flat(changesSql(IDS, CO, BR, '2026-12-15T12:05:03.432000'))).toContain("::timestamp AT TIME ZONE 'Asia/Kolkata'");
  });
});
