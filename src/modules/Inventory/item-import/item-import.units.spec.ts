import { Prisma } from '@prisma/client';
import { isWhole, ratioText, templateHolds, templateWeights, unitChain, unitWeights, type ChainUnit } from './item-import.units';

const D = (v: string | number) => new Prisma.Decimal(v);
const unit = (unitId: string, holds: number, weight: string | null = null): ChainUnit => ({
  unitId,
  name: unitId,
  holds: D(holds),
  weight: weight === null ? null : D(weight),
});

describe('Item Import units (decision 4: holds → the card\'s chain)', () => {
  it('CASE holds 288, BOX holds 24, PCS base → CASE 1 · BOX 12 · PCS 24, base last', () => {
    const rows = unitChain([unit('PCS', 1, '0.075'), unit('BOX', 24), unit('CASE', 288)], { defaultUnitId: 'BOX', bigUnitId: 'CASE' });
    expect(rows.map((r) => [r.iuc_unit_id, r.iuc_unit_slno, r.iuc_unit_factor, r.iuc_to_base_factor])).toEqual([
      ['CASE', 1, 1, 288],
      ['BOX', 2, 12, 24],
      ['PCS', 3, 24, 1],
    ]);
    expect(rows.map((r) => r.iuc_base_unit_id)).toEqual(['PCS', 'PCS', 'PCS']);
    expect(rows.map((r) => [r.iuc_is_base_unit, r.iuc_is_default_unit, r.iuc_is_big_unit])).toEqual([
      [false, false, true],
      [false, true, false],
      [true, false, false],
    ]);
    // Weights follow the sizes (the card's recalcUnitWeights): 0.075 kg a PCS.
    expect(rows.map((r) => r.iuc_uom_weight)).toEqual([21.6, 1.8, 0.075]);
  });

  it('one unit: the base, default, factor 1', () => {
    expect(unitChain([unit('KG', 1)], { defaultUnitId: null, bigUnitId: null })).toEqual([
      expect.objectContaining({ iuc_unit_id: 'KG', iuc_unit_factor: 1, iuc_to_base_factor: 1, iuc_is_base_unit: true, iuc_is_default_unit: true, iuc_uom_weight: 0 }),
    ]);
  });

  it('a step that is not whole, and a typed weight kept', () => {
    const rows = unitChain([unit('PCS', 1), unit('BOX', 24), unit('CASE', 100, '10')], { defaultUnitId: null, bigUnitId: null });
    expect(rows[1].iuc_unit_factor).toBe(4.166666667);
    expect(isWhole(D(100).div(24))).toBe(false);
    expect(ratioText(D(100).div(24))).toBe('4.1667');
    const { weights, worked } = unitWeights([unit('PCS', 1), unit('BOX', 24, '2'), unit('CASE', 100, '10')]);
    expect(weights.map(String)).toEqual(['0.1', '2', '10']);
    expect(worked).toEqual([true, false, false]);
  });

  it('review fix 3: a typed base weight re-works the template\'s unit rows (holds from to-base, else the unit factors)', () => {
    const t = (unitId: string, isBase: boolean, row: Record<string, unknown>) => ({ unitId, name: unitId, isBase, row });
    const stored = [
      t('CASE', false, { iuc_unit_factor: 1, iuc_to_base_factor: 288, iuc_uom_weight: 30 }),
      t('BOX', false, { iuc_unit_factor: 12, iuc_to_base_factor: 24, iuc_uom_weight: 2 }),
      t('PCS', true, { iuc_unit_factor: 24, iuc_to_base_factor: 1, iuc_uom_weight: 0.08 }),
    ];
    expect(templateWeights(stored, D('0.075')).map(String)).toEqual(['21.6', '1.8', '0.075']);
    // No to-base factor stored: the product of the unit factors below the row.
    const factorsOnly = [
      t('CASE', false, { iuc_unit_factor: 1 }),
      t('BOX', false, { iuc_unit_factor: '12' }),
      t('PCS', true, { iuc_unit_factor: 24 }),
    ];
    expect(templateHolds(factorsOnly).map(String)).toEqual(['288', '24', '1']);
    expect(templateWeights(factorsOnly, D('0.075')).map(String)).toEqual(['21.6', '1.8', '0.075']);
    // A typed 0 is kept and the others follow it (0), as for typed units.
    expect(templateWeights(stored, D(0)).map(String)).toEqual(['0', '0', '0']);
    // A row whose holds cannot be read keeps its stored weight (null).
    const unreadable = [t('BOX', false, { iuc_unit_factor: 'x' }), t('PCS', true, { iuc_unit_factor: 0 })];
    expect(templateWeights(unreadable, D('0.5')).map((w) => (w === null ? null : String(w)))).toEqual([null, '0.5']);
  });
});
