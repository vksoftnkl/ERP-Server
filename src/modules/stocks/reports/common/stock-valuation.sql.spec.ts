import {
  itemValuationAtDatesSql,
  itemValuationSql,
  poolValuationCtes,
} from './stock-valuation.sql';

const scope = {
  companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292',
  branchId: '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab',
  itemId: '01a0d242-5613-71ef-93af-d41e1cca9f16',
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
/** Parameter numbers aside, and `$n::date` (one date) read as the date column of the list. */
const rule = (s: string) =>
  flat(s)
    .replace(/\$\d+::date/g, 't.d')
    .replace(/\$\d+/g, '$');

describe('stock valuation SQL', () => {
  it('several dates run the one rule: the same CTEs as for one date', () => {
    const one = rule(itemValuationSql({ ...scope, asOf: '2026-11-30', wot: true }).text);
    const many = rule(
      itemValuationAtDatesSql({ ...scope, dates: ['2026-11-30', '2026-12-26'], wot: true }).text,
    );
    const ctes = (t: string) => t.slice(t.indexOf('iv_pol AS'), t.indexOf('SELECT lot, godown'));
    expect(ctes(one)).toContain('iv_val AS MATERIALIZED');
    expect(ctes(many).trim()).toBe(ctes(one).trim());
  });

  it('reads the ledger once, up to the last date asked, on the chosen basis', () => {
    const sql = itemValuationAtDatesSql({
      ...scope,
      dates: ['2026-12-26', '2026-11-30'],
      wot: false,
    });
    expect(sql.values).toContainEqual(['2026-12-26', '2026-11-30']);
    expect(sql.values).toContain('2026-12-26');
    expect(sql.values).not.toContain('2026-11-30');
    expect(sql.text).toContain('l.sml_direction * l.sml_cost_value)');
    expect(sql.text).not.toContain('sml_cost_value_wot');
  });

  it('refuses a CTE name that is not an identifier', () => {
    expect(() =>
      poolValuationCtes({
        holdings: 'x; drop',
        prefix: 'v',
        companyId: scope.companyId,
        asOf: '2026-11-30',
        wot: true,
      }),
    ).toThrow('bad CTE name');
  });
});
