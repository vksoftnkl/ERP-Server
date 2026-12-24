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
