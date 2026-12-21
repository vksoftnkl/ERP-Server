import {
  LABEL_BIND_NAMES,
  labelBindValues,
  labelLineAnswers,
  labelLineCode,
} from './label-sql-binds';

/** Owner 19-12: what a sticker line answers and binds for a label design's SQL. */
describe('label-sql-binds', () => {
  const all = new Set(['code', 'copies', 'price_level']);
  const binds = { itemId: 'i', unitId: 'u', lotId: 'l', batchNo: 'B1', priceLevel: 3 };

  it('code = the barcode, else the item code (trimmed); copies = 1; price_level = the job’s', () => {
    expect(labelLineAnswers(all, { barcode: ' ZTQR-B298 ', item_code: '298' }, binds)).toEqual({
      code: 'ZTQR-B298',
      copies: 1,
      price_level: 3,
    });
    expect(labelLineAnswers(all, { barcode: '  ', item_code: 'ZTQR-100245' }, binds).code).toBe('ZTQR-100245');
    expect(labelLineAnswers(all, { barcode: null, item_code: null }, binds).code).toBeNull();
    expect(labelLineCode({ barcode: null, item_code: 301 })).toBe('301');
  });

  it('answers only what the design declares; no level known = the prompt keeps its default', () => {
    expect(labelLineAnswers(new Set(['code']), { barcode: '1' }, binds)).toEqual({ code: '1' });
    expect(labelLineAnswers(new Set(), { barcode: '1' }, binds)).toEqual({});
    expect(labelLineAnswers(all, { barcode: '1' }, undefined)).toEqual({ code: '1', copies: 1 });
  });

  it('the label binds are always all there, null when unknown', () => {
    expect(Object.keys(labelBindValues(null, null))).toEqual([...LABEL_BIND_NAMES]);
    expect(labelBindValues(null, null)).toEqual({
      item_id: null,
      unit_id: null,
      lot_id: null,
      batch_no: null,
      labels: null,
    });
    expect(labelBindValues({ ...binds, batchNo: '  ' }, 4)).toEqual({
      item_id: 'i',
      unit_id: 'u',
      lot_id: 'l',
      batch_no: null,
      labels: 4,
    });
  });
});
