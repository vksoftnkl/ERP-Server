import { Prisma } from '@prisma/client';
import { chainOf, isWhole, ratioText, templateHolds, templateWeights, unitChain, unitWeights } from './item-import.units';

const D = (v: string | number) => new Prisma.Decimal(v);
/** A unit as typed: name, its count ("in one" the unit before; Unit 1: null), its kg. */
const typed = (unitId: string, count: number | string | null, weight: string | null = null) => ({
  unitId,
  name: unitId,
  count: count === null ? null : D(count),
  weight: weight === null ? null : D(weight),
});

describe('Item Import units rev 3 (R3-1 / R3-2: biggest first, the counts are the card\'s unit factors)', () => {
  it('test17: BOX / DZ 10 / PCS 12 → to-base 120 / 12 / 1, PCS the base and the default, weights 50 / 5 / 0.416667', () => {
    const chain = chainOf([typed('BOX', null, '50'), typed('DZ', 10), typed('PCS', 12)]);
    expect(chain.map((u) => [u.unitId, String(u.count), String(u.holds)])).toEqual([
      ['BOX', '1', '120'],
      ['DZ', '10', '12'],
      ['PCS', '12', '1'],
    ]);
    const rows = unitChain(chain, { defaultUnitId: null, bigUnitId: null });
    expect(rows.map((r) => [r.iuc_unit_id, r.iuc_unit_slno, r.iuc_unit_factor, r.iuc_to_base_factor])).toEqual([
      ['BOX', 1, 1, 120],
      ['DZ', 2, 10, 12],
      ['PCS', 3, 12, 1],
    ]);
    expect(rows.map((r) => r.iuc_base_unit_id)).toEqual(['PCS', 'PCS', 'PCS']);
    // R3-4: a blank Default unit = the base (the last unit).
    expect(rows.map((r) => [r.iuc_is_base_unit, r.iuc_is_default_unit, r.iuc_is_big_unit])).toEqual([
      [false, false, false],
      [false, false, false],
      [true, true, false],
    ]);
    expect(rows.map((r) => r.iuc_uom_weight)).toEqual([50, 5, 0.416667]);
    const { weights, worked } = unitWeights(chain);
    expect(weights.map(String)).toEqual(['50', '5', '0.416667']);
    expect(worked).toEqual([false, true, true]);
  });

  it('two units: BOX / PCS 24 → PCS the base; default and big as picked', () => {
    const rows = unitChain(chainOf([typed('BOX', null), typed('PCS', 24)]), { defaultUnitId: 'BOX', bigUnitId: 'BOX' });
    expect(rows.map((r) => [r.iuc_unit_id, r.iuc_unit_factor, r.iuc_to_base_factor, r.iuc_is_base_unit, r.iuc_is_default_unit, r.iuc_is_big_unit])).toEqual([
      ['BOX', 1, 24, false, true, true],
      ['PCS', 24, 1, true, false, false],
    ]);
  });

  it('one unit: the base, default, factor 1, 0 kg when none typed', () => {
    expect(unitChain(chainOf([typed('KG', null)]), { defaultUnitId: null, bigUnitId: null })).toEqual([
      expect.objectContaining({ iuc_unit_id: 'KG', iuc_unit_slno: 1, iuc_unit_factor: 1, iuc_to_base_factor: 1, iuc_is_base_unit: true, iuc_is_default_unit: true, iuc_uom_weight: 0 }),
    ]);
  });

  it('a count that is not whole is kept (9 places), and a typed Unit 2 kg is kept as an override (Q41)', () => {
    const chain = chainOf([typed('CASE', null, '10'), typed('BOX', '4.5', '2'), typed('PCS', 24)]);
    expect(chain.map((u) => String(u.holds))).toEqual(['108', '24', '1']);
    expect(isWhole(D('4.5'))).toBe(false);
    expect(isWhole(D(10))).toBe(true);
    expect(ratioText(D(100).div(24))).toBe('4.1667');
    expect(ratioText(D(10))).toBe('10');
    const { weights, worked } = unitWeights(chain);
    // CASE typed 10 kg = 0.092593 kg a PCS; BOX typed 2 is kept; PCS worked out.
    expect(weights.map(String)).toEqual(['10', '2', '0.092593']);
    expect(worked).toEqual([false, false, true]);
    const rows = unitChain(chain, { defaultUnitId: null, bigUnitId: null });
    expect(rows.map((r) => r.iuc_unit_factor)).toEqual([1, 4.5, 24]);
  });

  it('no Unit 1 kg: the biggest typed weight (Unit 2 kg) is split; nothing typed = 0 kg', () => {
    const { weights, worked } = unitWeights(chainOf([typed('BOX', null), typed('DZ', 10, '6'), typed('PCS', 12)]));
    expect(weights.map(String)).toEqual(['60', '6', '0.5']);
    expect(worked).toEqual([true, false, true]);
    const none = unitWeights(chainOf([typed('BOX', null), typed('PCS', 12)]));
    expect(none.weights.map(String)).toEqual(['0', '0']);
    expect(none.worked).toEqual([false, false]);
  });

  it('R3-12: a typed Unit 1 kg goes on the template\'s first (biggest) row; the others are its share', () => {
    const t = (unitId: string, isBase: boolean, row: Record<string, unknown>) => ({ unitId, name: unitId, isBase, row });
    const stored = [
      t('CASE', false, { iuc_unit_factor: 1, iuc_to_base_factor: 288, iuc_uom_weight: 30 }),
      t('BOX', false, { iuc_unit_factor: 12, iuc_to_base_factor: 24, iuc_uom_weight: 2 }),
      t('PCS', true, { iuc_unit_factor: 24, iuc_to_base_factor: 1, iuc_uom_weight: 0.08 }),
    ];
    expect(templateWeights(stored, D('21.6')).map(String)).toEqual(['21.6', '1.8', '0.075']);
    // No to-base factor stored: the product of the unit factors below the row.
    const factorsOnly = [
      t('CASE', false, { iuc_unit_factor: 1 }),
      t('BOX', false, { iuc_unit_factor: '12' }),
      t('PCS', true, { iuc_unit_factor: 24 }),
    ];
    expect(templateHolds(factorsOnly).map(String)).toEqual(['288', '24', '1']);
    expect(templateWeights(factorsOnly, D('28.8')).map(String)).toEqual(['28.8', '2.4', '0.1']);
    // A typed 0 is kept and the others follow it (0).
    expect(templateWeights(stored, D(0)).map(String)).toEqual(['0', '0', '0']);
    // The first row's holds cannot be read: every row keeps its stored weight (null).
    const unreadable = [t('BOX', false, { iuc_unit_factor: 'x' }), t('PCS', true, { iuc_unit_factor: 0 })];
    expect(templateWeights(unreadable, D('0.5'))).toEqual([null, null]);
  });
});
