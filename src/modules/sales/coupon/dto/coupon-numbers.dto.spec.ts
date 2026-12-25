import { BadRequestException, type Type } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { BlockCouponsDto, CouponRangeDto, GiveCouponsDto } from './coupon-numbers.dto';

const pipe = createHouseValidationPipe();
const validate = (metatype: Type, body: Record<string, unknown>): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype });

async function refusedFields(metatype: Type, body: Record<string, unknown>): Promise<string[]> {
  const error = await validate(metatype, body).then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (!(error instanceof BadRequestException)) throw error ?? new Error('expected a refusal');
  return (error.getResponse() as { errors: { field: string }[] }).errors.map((e) => e.field);
}

const UUID = '01963d86-caf0-7b26-89f0-58ac380a2d5e';
const range = { lcb_id: UUID, from_no: 1001, to_no: 1500 };

describe('Coupon number DTOs', () => {
  it('accepts a range', async () => {
    await expect(validate(CouponRangeDto, range)).resolves.toMatchObject(range);
  });

  it('gives to a customer, or by hand to nobody named', async () => {
    await expect(validate(GiveCouponsDto, { ...range, cust_id: UUID })).resolves.toMatchObject({
      cust_id: UUID,
    });
    await expect(validate(GiveCouponsDto, { ...range, cust_id: null })).resolves.toMatchObject({
      cust_id: null,
    });
    await expect(validate(GiveCouponsDto, range)).resolves.toMatchObject(range);
  });

  it('blocks with a trimmed reason', async () => {
    await expect(
      validate(BlockCouponsDto, { ...range, reason: ' Bundle lost ' }),
    ).resolves.toMatchObject({ reason: 'Bundle lost' });
  });

  it.each<[string, unknown]>([
    ['lcb_id', undefined],
    ['lcb_id', 'x'],
    ['from_no', undefined],
    ['from_no', 0],
    ['from_no', 1.5],
    ['from_no', 'abc'],
    ['to_no', undefined],
    ['to_no', 1000000000],
    ['lcb_comp_id', UUID],
    ['cust_id', UUID],
  ])('refuses %s = %p in a plain range', async (key, value) => {
    expect(await refusedFields(CouponRangeDto, { ...range, [key]: value })).toEqual([key]);
  });

  it('refuses a customer that is no id', async () => {
    expect(await refusedFields(GiveCouponsDto, { ...range, cust_id: 'x' })).toEqual(['cust_id']);
  });

  it.each([undefined, '', '   ', 'A'.repeat(251)])(
    'refuses to block with reason %p',
    async (reason) => {
      expect(await refusedFields(BlockCouponsDto, { ...range, reason })).toEqual(['reason']);
    },
  );
});
