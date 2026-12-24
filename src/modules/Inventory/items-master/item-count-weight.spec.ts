import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ITEM_COUNT_CHECKS, resolveItemCountFields } from './item-count-weight';
import { ItemErrorCode } from './types/item-error-codes';

// Meat shop step 1 (plan 2026-12-23 §5): Count with weight on the item card.
const UNIT = '019c6f6c-be87-7a11-8905-36092c46f301';
const UNIT_2 = '019c6f6c-be87-7a11-8905-36092c46f302';

const stored = (over: Partial<Parameters<typeof resolveItemCountFields>[1] & object> = {}) => ({
  itemCountWithWeight: true,
  itemCountUnitId: UNIT,
  itemCountMinKg: new Prisma.Decimal('0.800'),
  itemCountMaxKg: new Prisma.Decimal('4.000'),
  ...over,
});

const refusal = (run: () => unknown): { status: number; code: string; field: string } => {
  try {
    run();
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    const body = error.getResponse() as { errors: Array<{ code: string; field: string }> };
    return { status: error.getStatus(), code: body.errors[0].code, field: body.errors[0].field };
  }
  throw new Error('expected a refusal');
};

const text = (state: ReturnType<typeof resolveItemCountFields>) =>
  state && {
    tick: state.itemCountWithWeight,
    unit: state.itemCountUnitId,
    min: state.itemCountMinKg?.toFixed(3) ?? null,
    max: state.itemCountMaxKg?.toFixed(3) ?? null,
  };

describe('resolveItemCountFields', () => {
  describe('no key sent (an older desktop)', () => {
    it('writes nothing on a create: the column defaults stand', () => {
      expect(resolveItemCountFields({}, null)).toBeNull();
    });

    it('writes nothing on an edit: a ticked item keeps its unit and limits', () => {
      expect(resolveItemCountFields({}, stored())).toBeNull();
    });
  });

  describe('ticked', () => {
    it('takes the tick, the unit and both limits as Decimals', () => {
      expect(
        text(
          resolveItemCountFields(
            { item_count_with_weight: true, item_count_unit_id: UNIT, item_count_min_kg: 0.8, item_count_max_kg: 4 },
            null,
          ),
        ),
      ).toEqual({ tick: true, unit: UNIT, min: '0.800', max: '4.000' });
    });

    it('allows both limits empty, and one empty', () => {
      const base = { item_count_with_weight: true, item_count_unit_id: UNIT };
      expect(text(resolveItemCountFields({ ...base, item_count_min_kg: null, item_count_max_kg: null }, null)))
        .toMatchObject({ min: null, max: null });
      expect(text(resolveItemCountFields(base, null))).toMatchObject({ min: null, max: null });
      expect(text(resolveItemCountFields({ ...base, item_count_min_kg: 0.8 }, null)))
        .toMatchObject({ min: '0.800', max: null });
      expect(text(resolveItemCountFields({ ...base, item_count_max_kg: 4 }, null)))
        .toMatchObject({ min: null, max: '4.000' });
    });

    it('refuses a tick without a unit: 422 ITEM_COUNT_UNIT_REQUIRED on item_count_unit_id', () => {
      for (const sent of [
        { item_count_with_weight: true },
        { item_count_with_weight: true, item_count_unit_id: null },
        { item_count_with_weight: true, item_count_unit_id: '' },
      ]) {
        expect(refusal(() => resolveItemCountFields(sent, null))).toEqual({
          status: 422,
          code: ItemErrorCode.COUNT_UNIT_REQUIRED,
          field: 'item_count_unit_id',
        });
      }
    });

    it('refuses the unit cleared on a ticked item that is left ticked', () => {
      expect(refusal(() => resolveItemCountFields({ item_count_unit_id: null }, stored()))).toMatchObject({
        code: ItemErrorCode.COUNT_UNIT_REQUIRED,
      });
    });

    it.each([
      ['from 0', { item_count_min_kg: 0, item_count_max_kg: 4 }, 'item_count_min_kg'],
      ['from below 0', { item_count_min_kg: -1, item_count_max_kg: null }, 'item_count_min_kg'],
      ['to 0, from empty', { item_count_min_kg: null, item_count_max_kg: 0 }, 'item_count_max_kg'],
      ['to below from', { item_count_min_kg: 2, item_count_max_kg: 1.5 }, 'item_count_max_kg'],
      ['to equal to from', { item_count_min_kg: 2, item_count_max_kg: 2 }, 'item_count_max_kg'],
      ['from that rounds to 0.000', { item_count_min_kg: 0.0004, item_count_max_kg: 4 }, 'item_count_min_kg'],
      ['to equal to from after rounding', { item_count_min_kg: 2, item_count_max_kg: 2.0004 }, 'item_count_max_kg'],
    ])('refuses %s: 422 ITEM_COUNT_KG_INVALID', (_name, kg, field) => {
      expect(
        refusal(() =>
          resolveItemCountFields({ item_count_with_weight: true, item_count_unit_id: UNIT, ...kg }, null),
        ),
      ).toEqual({ status: 422, code: ItemErrorCode.COUNT_KG_INVALID, field });
    });

    it('rounds a limit to the 3 decimals the column holds', () => {
      expect(
        text(
          resolveItemCountFields(
            { item_count_with_weight: true, item_count_unit_id: UNIT, item_count_min_kg: 0.8004, item_count_max_kg: 3.9996 },
            null,
          ),
        ),
      ).toMatchObject({ min: '0.800', max: '4.000' });
    });
  });

  describe('an edit that sends some of the keys', () => {
    it('judges a new "to" against the stored "from"', () => {
      expect(refusal(() => resolveItemCountFields({ item_count_max_kg: 0.5 }, stored()))).toMatchObject({
        code: ItemErrorCode.COUNT_KG_INVALID,
        field: 'item_count_max_kg',
      });
      expect(text(resolveItemCountFields({ item_count_max_kg: 5 }, stored()))).toEqual({
        tick: true,
        unit: UNIT,
        min: '0.800',
        max: '5.000',
      });
    });

    it('keeps the stored unit and limits when only the unit changes', () => {
      expect(text(resolveItemCountFields({ item_count_unit_id: UNIT_2 }, stored()))).toEqual({
        tick: true,
        unit: UNIT_2,
        min: '0.800',
        max: '4.000',
      });
    });

    it('a tick sent alone on an unticked item still needs a unit', () => {
      const plain = stored({ itemCountWithWeight: false, itemCountUnitId: null, itemCountMinKg: null, itemCountMaxKg: null });
      expect(refusal(() => resolveItemCountFields({ item_count_with_weight: true }, plain))).toMatchObject({
        code: ItemErrorCode.COUNT_UNIT_REQUIRED,
      });
    });
  });

  describe('tick off', () => {
    const empty = { tick: false, unit: null, min: null, max: null };

    it('stores the unit and the limits empty, whatever was sent', () => {
      expect(
        text(
          resolveItemCountFields(
            { item_count_with_weight: false, item_count_unit_id: UNIT, item_count_min_kg: 0.8, item_count_max_kg: 4 },
            null,
          ),
        ),
      ).toEqual(empty);
    });

    it('clears a ticked item that is unticked, with or without the other keys', () => {
      expect(text(resolveItemCountFields({ item_count_with_weight: false }, stored()))).toEqual(empty);
    });

    it('does not judge bad limits on an unticked item', () => {
      expect(
        text(resolveItemCountFields({ item_count_with_weight: false, item_count_min_kg: 5, item_count_max_kg: 1 }, null)),
      ).toEqual(empty);
    });

    it('a unit or a limit sent without the tick on an unticked item stores nothing', () => {
      expect(text(resolveItemCountFields({ item_count_unit_id: UNIT, item_count_min_kg: 1 }, null))).toEqual(empty);
    });
  });
});

describe('ITEM_COUNT_CHECKS', () => {
  it('maps the three CHECKs of the migration to the two refusals', () => {
    expect(ITEM_COUNT_CHECKS).toEqual({
      ck_item_count_unit: { field: 'item_count_unit_id', code: 'ITEM_COUNT_UNIT_REQUIRED' },
      ck_item_count_fields: { field: 'item_count_unit_id', code: 'ITEM_COUNT_UNIT_REQUIRED' },
      ck_item_count_kg: { field: 'item_count_max_kg', code: 'ITEM_COUNT_KG_INVALID' },
    });
  });
});
