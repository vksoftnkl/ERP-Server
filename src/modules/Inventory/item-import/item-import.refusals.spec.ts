import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import type { SaveItemCompositeDto } from '../items-master/dto/save-item-composite.dto';
import { itemColumns } from './item-import.columns';
import type { ItemImportHolders, TaxEntry } from './item-import.lookups';
import { problemsOfRefusal, refusalProblems, type RefusalContext } from './item-import.refusals';

const D = (v: number) => new Prisma.Decimal(v);
const levels = [
  { slot: 'a', id: 1, name: 'Whole Sale', short: 'WS', on: true },
  { slot: 'b', id: 2, name: 'Retail', short: 'RET', on: true },
  { slot: 'c', id: 3, name: 'Bulk Whole Sale', short: 'BWH', on: false },
  { slot: 'd', id: 4, name: 'Hotel', short: 'HOT', on: false },
];
const specs = itemColumns({ formFields: [], levels, skipMrp: false });
const cessTax: TaxEntry = { id: 't-cess', name: 'GST 12% + Cess 5', others: [], rate: D(12), cessPerc: D(0), cessQty: D(5) };

const holdersOf = (over: Partial<ItemImportHolders> = {}): ItemImportHolders => ({
  names: new Map(),
  codes: new Map(),
  skus: new Map(),
  barcodes: new Map(),
  ...over,
});
const ctxOf = (loadHolders: RefusalContext['loadHolders']): RefusalContext => ({ specs, taxes: [cessTax], loadHolders });
const refusal = (status: number, ...errors: { field: string; code: string; message: string }[]) =>
  new HttpException({ success: false, message: 'Refused', errors }, status);

const dto = (over: Record<string, unknown> = {}) =>
  ({
    item_name_en: 'ZT-II Refused',
    item_default_tax_id: 't-cess',
    item_base_unit_id: 'u-pcs',
    item_default_barcode: 'M100',
    unit_conversions: [
      { iuc_unit_id: 'u-case', iuc_unit_slno: 1, iuc_to_base_factor: 288 },
      { iuc_unit_id: 'u-box', iuc_unit_slno: 2, iuc_to_base_factor: 24 },
      { iuc_unit_id: 'u-pcs', iuc_unit_slno: 3, iuc_to_base_factor: 1, iuc_is_base_unit: true },
    ],
    ean_codes: [{ ean_code: 'M100' }, { ean_code: 'X200' }, { ean_code: 'b300' }],
    prices: [],
    ...over,
  }) as unknown as SaveItemCompositeDto;
// Rev 3: one comma list per unit (R3-6), Unit 1 = the biggest (CASE), Unit 3 = the base (PCS).
const values = { u1_barcode: 'X200', u2_barcode: 'B300, C400', u3_barcode: 'M100' };

describe('Item Import: a refused save as row problems (review fix batch 14-12)', () => {
  beforeAll(() => setErrorWording([], null));

  it('fix 2: ITEM_EAN_CODE_TAKEN = BARCODE_TAKEN on the column the code was typed in, with its holder', async () => {
    const loadHolders = jest.fn().mockResolvedValue(holdersOf({ barcodes: new Map([['B300', 'ZT-II Other']]) }));
    const problems = await problemsOfRefusal(
      refusal(409, { field: 'ean_code', code: 'ITEM_EAN_CODE_TAKEN', message: 'Duplicate ean_code is not allowed' }),
      { dto: dto(), values },
      ctxOf(loadHolders),
    );
    expect(loadHolders).toHaveBeenCalledWith({ names: ['ZT-II Refused'], codes: [], skus: [], barcodes: ['M100', 'X200', 'b300'] });
    expect(problems).toEqual([
      {
        severity: 'ERROR',
        code: 'ITEM_IMPORT_BARCODE_TAKEN',
        field: 'u2_barcode',
        column: 'Unit 2 barcode',
        params: { column: 'Unit 2 barcode', value: 'b300', holder: 'ZT-II Other' },
      },
    ]);
    // Nobody holds any code now (taken and freed again): ROW_FAILED with the server's words.
    const freed = await problemsOfRefusal(
      refusal(409, { field: 'ean_code', code: 'ITEM_EAN_CODE_TAKEN', message: 'Duplicate ean_code is not allowed' }),
      { dto: dto(), values },
      ctxOf(jest.fn().mockResolvedValue(holdersOf())),
    );
    expect(freed).toEqual([
      expect.objectContaining({ code: 'ITEM_IMPORT_ROW_FAILED', message: 'ITEM_EAN_CODE_TAKEN: Duplicate ean_code is not allowed' }),
    ]);
  });

  it('the taken name / main barcode (on the cell it was typed in) / code keep their mapping, the holder read by its own key', async () => {
    const holders = holdersOf({
      names: new Map([['zt-ii refused', { name: 'ZT-II Refused', createdOn: new Date('2026-12-01T06:00:00Z') }]]),
      barcodes: new Map([
        ['X200', 'Not this one'],
        ['M100', 'ZT-II Holder'],
      ]),
      codes: new Map([['c-1', 'ZT-II Coded']]),
    });
    const problems = await problemsOfRefusal(
      refusal(
        409,
        { field: 'item_name_en', code: 'ITEM_NAME_TAKEN', message: 'taken' },
        { field: 'item_default_barcode', code: 'ITEM_BARCODE_TAKEN', message: 'taken' },
        { field: 'item_code', code: 'ITEM_CODE_TAKEN', message: 'taken' },
      ),
      { dto: dto({ item_code: 'C-1' }), values },
      ctxOf(jest.fn().mockResolvedValue(holders)),
    );
    expect(problems.map((p) => [p.code, p.severity, p.field, p.params])).toEqual([
      ['ITEM_IMPORT_ALREADY_ITEM', 'DUPLICATE', 'item_name_en', { column: 'Item name', addedOn: '01/12/2026' }],
      ['ITEM_IMPORT_BARCODE_TAKEN', 'ERROR', 'u3_barcode', { column: 'Unit 3 barcode', value: 'M100', holder: 'ZT-II Holder' }],
      ['ITEM_IMPORT_VALUE_TAKEN', 'ERROR', 'item_code', { column: 'Item code', value: 'C-1', holder: 'ZT-II Coded' }],
    ]);
  });

  it('fix 1 backstop: ITEM_PRICE_NEGATIVE_FIGURE = PRICE_BELOW_CESS on each price whose w/o tax is below 0', async () => {
    const loadHolders = jest.fn();
    const problems = await problemsOfRefusal(
      refusal(422, { field: 'request', code: 'ITEM_PRICE_NEGATIVE_FIGURE', message: 'Prices, charges and points cannot be negative.' }),
      {
        dto: dto({
          prices: [
            { ipm_uc_unit_id: 'u-case', ipm_cost_price: 3, ipm_cost_wot: -1.79, ipm_sales_price_a: 10, ipm_price_a_wot: 4.46 },
            { ipm_uc_unit_id: 'u-box', ipm_cost_price: 72, ipm_cost_wot: 59.82, ipm_sales_price_b: 4.5, ipm_price_b_wot: -0.45 },
          ],
        }),
        values,
      },
      ctxOf(loadHolders),
    );
    expect(loadHolders).not.toHaveBeenCalled();
    expect(problems.map((p) => [p.code, p.field, p.params])).toEqual([
      ['ITEM_IMPORT_PRICE_BELOW_CESS', 'u1_cost', { column: 'Unit 1 cost', value: '3.00', cess: '5.00' }],
      ['ITEM_IMPORT_PRICE_BELOW_CESS', 'u2_price_b', { column: 'Unit 2 Retail', value: '4.50', cess: '5.00' }],
    ]);
    // Nothing below 0 to point at: ROW_FAILED with the server's words, as before.
    const unknown = await problemsOfRefusal(
      refusal(422, { field: 'request', code: 'ITEM_PRICE_NEGATIVE_FIGURE', message: 'Prices, charges and points cannot be negative.' }),
      { dto: dto(), values },
      ctxOf(loadHolders),
    );
    expect(unknown.map((p) => [p.code, p.message])).toEqual([
      ['ITEM_IMPORT_ROW_FAILED', 'ITEM_PRICE_NEGATIVE_FIGURE: Prices, charges and points cannot be negative.'],
    ]);
  });

  it('fix 5: a throw while reading the refusal is ROW_FAILED for that row, never a lost batch', async () => {
    const error = refusal(409, { field: 'item_name_en', code: 'ITEM_NAME_TAKEN', message: 'ZT-II Refused already has this name.' });
    const loadHolders = jest.fn().mockRejectedValue(new Error('connection lost'));
    await expect(problemsOfRefusal(error, { dto: dto(), values }, ctxOf(loadHolders))).rejects.toThrow('connection lost');
    const onFail = jest.fn();
    const problems = await refusalProblems(error, { dto: dto(), values }, ctxOf(loadHolders), onFail);
    expect(problems).toEqual([
      expect.objectContaining({
        severity: 'ERROR',
        code: 'ITEM_IMPORT_ROW_FAILED',
        message: 'ITEM_NAME_TAKEN: ZT-II Refused already has this name.',
      }),
    ]);
    expect(onFail).toHaveBeenCalledWith(expect.objectContaining({ message: 'connection lost' }));
    // A refusal with no errors[] reads as before (no throw, no lookup).
    const bare = await refusalProblems(new HttpException('Plain refusal', 400), { dto: dto(), values }, ctxOf(loadHolders));
    expect(bare.map((p) => [p.code, p.message])).toEqual([['ITEM_IMPORT_ROW_FAILED', 'Plain refusal']]);
  });
});
