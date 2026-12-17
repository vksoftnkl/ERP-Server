import { plainToInstance } from 'class-transformer';
import { HOUSE_VALIDATION_OPTIONS } from 'src/common/validation/house-validation';
import { ReorderQueryDto } from './purchase-reorder';

const base = { companyId: '11111111-1111-4111-8111-111111111111', branchId: '22222222-2222-4222-8222-222222222222' };
const read = (belowOnly?: unknown) =>
  plainToInstance(ReorderQueryDto, belowOnly === undefined ? { ...base } : { ...base, belowOnly }, HOUSE_VALIDATION_OPTIONS.transformOptions).belowOnly;

describe('ReorderQueryDto.belowOnly', () => {
  it.each([[false, false], ['false', false], ['0', false], ['FALSE', false], ['true', true], ['1', true], [true, true], ['', undefined], [undefined, undefined]])(
    '%p -> %p',
    (input, expected) => expect(read(input)).toBe(expected),
  );
});
