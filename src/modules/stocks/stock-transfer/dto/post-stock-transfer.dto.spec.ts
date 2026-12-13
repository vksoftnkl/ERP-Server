import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DespatchStockTransferDto } from './post-stock-transfer.dto';

// Owner 13-12 (e): the despatch's expectedOn is checked for its form, so a
// malformed day is a 400 and never a BO-G06 rule quietly skipped.
describe('DespatchStockTransferDto.expectedOn', () => {
  const REF = {
    svhId: '01000000-0000-7000-8000-0000000000f1',
    accYear: '2026-2027',
    companyId: '01000000-0000-7000-8000-0000000000c1',
    branchId: '01000000-0000-7000-8000-0000000000b1',
  };
  const check = (expectedOn: unknown) => {
    const dto = plainToInstance(DespatchStockTransferDto, { ...REF, expectedOn });
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it.each([['2026-12-13'], ['2028-02-29']])('takes the calendar day %s', (day) => {
    const { dto, errors } = check(day);
    expect(errors).toEqual([]);
    expect(dto.expectedOn).toBe(day);
  });

  it.each([[undefined], [null], ['']])('takes no day (%p): whatever the draft carried stands', (value) => {
    expect(check(value).errors).toEqual([]);
  });

  it.each([
    ['13/12/2026', 'matches'],
    ['2026-12-1', 'matches'],
    ['next week', 'matches'],
    ['2026-13-01', 'isIso8601'],
    ['2026-02-30', 'isIso8601'],
    ['2027-02-29', 'isIso8601'],
  ])('refuses %p on expectedOn (%s)', (value, constraint) => {
    const { errors } = check(value);
    expect(errors.map((e) => e.property)).toEqual(['expectedOn']);
    // the house pipe reports a field's FIRST constraint as its code
    expect(Object.keys(errors[0].constraints ?? {})[0]).toBe(constraint);
  });

  it('refuses a timestamp: a lorry arrives on a day', () => {
    const { errors } = check('2026-12-13T10:00:00Z');
    expect(errors.map((e) => e.property)).toEqual(['expectedOn']);
  });
});
