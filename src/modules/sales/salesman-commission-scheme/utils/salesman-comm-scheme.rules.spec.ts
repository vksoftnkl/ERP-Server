import type { SaveSalesmanCommSchemeDto } from '../dto/save-salesman-comm-scheme.dto';
import {
  collectDraftErrors,
  collectGroupItemErrors,
  collectSlabErrors,
  draftOf,
} from './salesman-comm-scheme.rules';

type Row = NonNullable<SaveSalesmanCommSchemeDto['rows']>[number];
type Group = NonNullable<SaveSalesmanCommSchemeDto['groups']>[number];

const row = (slno: number, change: Partial<Row> = {}): Row => ({
  slno,
  targetId: 'gold',
  from: '0',
  to: null,
  targetType: 'QTY',
  commission: '1.00',
  commissionType: 'AMOUNT',
  ...change,
});
const group = (slno: number, change: Partial<Group> = {}): Group => ({
  slno,
  name: `G${slno}`,
  targetQty: '40',
  commission: '500.00',
  ...change,
});
const dto = (change: Partial<SaveSalesmanCommSchemeDto> = {}): SaveSalesmanCommSchemeDto => ({
  name: 'ZT-OIL',
  companyId: 'c',
  fromDate: '2026-12-01',
  toDate: '2026-12-01',
  basedOn: 'BRAND',
  manualGroup: false,
  isActive: true,
  salesmen: [{ empId: 'arun' }],
  rows: [row(1)],
  ...change,
});
const manual = (groups: Group[], rows: Row[]) =>
  dto({ basedOn: 'ITEM', manualGroup: true, groups, rows });
const brief = (errors: { field: string; code: string; params?: object }[]) =>
  errors.map((e) => [e.field, e.code, ...(e.params ? [e.params] : [])]);
const draftErrors = (d: SaveSalesmanCommSchemeDto) => brief(collectDraftErrors(draftOf(d)));
const slabErrors = (...rows: Row[]) =>
  brief(collectSlabErrors(draftOf(dto({ rows })).rows, (r) => r.targetId ?? 'All Items'));

describe('Salesman commission scheme: the request alone', () => {
  it('takes a one-day scheme with one row', () => {
    expect(draftErrors(dto())).toEqual([]);
  });

  it.each<[string, Partial<SaveSalesmanCommSchemeDto>, unknown[]]>([
    ['no name', { name: null }, ['name', 'SMC_NAME_REQUIRED']],
    ['To before From', { toDate: '2026-11-30' }, ['toDate', 'SMC_DATES']],
    ['no salesman', { salesmen: [] }, ['salesmen', 'SMC_SALESMAN_REQUIRED']],
    ['salesmen not sent', { salesmen: undefined }, ['salesmen', 'SMC_SALESMAN_REQUIRED']],
    ['no rows', { rows: [] }, ['rows', 'SMC_ROWS_REQUIRED']],
  ])('refuses %s', (_what, change, expected) => {
    expect(draftErrors(dto(change))).toEqual([expected]);
  });

  it.each<[string, Partial<Row>, unknown[]]>([
    ['no brand', { targetId: null }, ['rows.0.targetId', 'SMC_ROW_TARGET', { n: 7 }]],
    ['End = Start', { from: '5', to: '5' }, ['rows.0.to', 'SMC_ROW_RANGE', { n: 7 }]],
    ['End 0', { to: '0' }, ['rows.0.to', 'SMC_ROW_RANGE', { n: 7 }]],
    ['Start below 0', { from: '-1' }, ['rows.0.from', 'VALIDATION_MIN']],
    ['no target type', { targetType: null }, ['rows.0.targetType', 'SMC_ROW_TYPES', { n: 7 }]],
    [
      'a wrong type',
      { commissionType: 'RATE' },
      ['rows.0.commissionType', 'SMC_ROW_TYPES', { n: 7 }],
    ],
    [
      '100.0001 %',
      { commissionType: 'PERCENT', commission: '100.0001' },
      ['rows.0.commission', 'SMC_ROW_COMMISSION', { n: 7 }],
    ],
    [
      '-1 %',
      { commissionType: 'PERCENT', commission: '-1' },
      ['rows.0.commission', 'SMC_ROW_COMMISSION', { n: 7 }],
    ],
    [
      'no percentage',
      { commissionType: 'PERCENT', commission: null },
      ['rows.0.commission', 'SMC_ROW_COMMISSION', { n: 7 }],
    ],
    ['no amount', { commission: null }, ['rows.0.commission', 'VALIDATION_IS_NOT_EMPTY']],
    ['a minus amount', { commission: '-1' }, ['rows.0.commission', 'VALIDATION_MIN']],
  ])('refuses a row with %s', (_what, change, expected) => {
    expect(draftErrors(dto({ rows: [row(7, change)] }))).toEqual([expected]);
  });

  it('takes 0 %, 100 % and an amount above 100', () => {
    const rows = [
      row(1, { targetId: 'a', commissionType: 'PERCENT', commission: '0' }),
      row(2, { targetId: 'b', commissionType: 'PERCENT', commission: '100' }),
      row(3, { targetId: 'c', commission: '250' }),
    ];
    expect(draftErrors(dto({ rows }))).toEqual([]);
  });

  it('needs a unit for an item only', () => {
    expect(draftErrors(dto({ basedOn: 'ITEM' }))).toEqual([
      ['rows.0.itemUnitId', 'SMC_ROW_UNIT', { n: 1 }],
    ]);
    expect(draftOf(dto({ rows: [row(1, { itemUnitId: 'box' })] })).rows[0].itemUnitId).toBeNull();
  });

  it('All Items needs no target and does not read one', () => {
    const d = draftOf(dto({ basedOn: 'ALL' }));

    expect(d.rows[0].targetId).toBeNull();
    expect(collectDraftErrors(d)).toEqual([]);
  });
});

describe('Salesman commission scheme: manual groups', () => {
  const item = (slno: number, groupSlno: number | null, targetId = `i${slno}`) =>
    row(slno, { groupSlno, targetId, itemUnitId: 'bag' });

  it('does not read the slab columns, nor groups without the tick', () => {
    const d = draftOf(manual([group(1)], [item(1, 1)]));

    expect(collectDraftErrors(d)).toEqual([]);
    expect(d.rows[0]).toMatchObject({
      targetType: null,
      commissionType: null,
      to: null,
    });
    expect(draftOf(dto({ groups: [group(1)] })).groups).toEqual([]);
  });

  it.each<[string, SaveSalesmanCommSchemeDto, unknown[]]>([
    ['without groups', manual([], []), [['groups', 'SMC_GROUP_REQUIRED']]],
    [
      'with a group without rows',
      manual([group(1), group(2)], [item(1, 1)]),
      [['groups.1', 'SMC_GROUP_EMPTY', { name: 'G2' }]],
    ],
    [
      'with target 0',
      manual([group(1, { targetQty: '0' })], [item(1, 1)]),
      [['groups.0.targetQty', 'SMC_GROUP_TARGET', { name: 'G1' }]],
    ],
    [
      'without a target',
      manual([group(1, { targetQty: null })], [item(1, 1)]),
      [['groups.0.targetQty', 'SMC_GROUP_TARGET', { name: 'G1' }]],
    ],
    [
      'with a minus commission',
      manual([group(1, { commission: '-1' })], [item(1, 1)]),
      [['groups.0.commission', 'VALIDATION_MIN']],
    ],
    [
      'with a row of no group',
      manual([group(1)], [item(1, 1), item(2, null)]),
      [['rows.1.groupSlno', 'VALIDATION_IS_IN']],
    ],
    [
      'based on All Items',
      { ...manual([group(1)], [item(1, 1)]), basedOn: 'ALL' },
      [['manualGroup', 'VALIDATION_IS_IN']],
    ],
  ])('refuses one %s', (_what, d, expected) => {
    expect(draftErrors(d)).toEqual(expected);
  });

  it('refuses an item in two groups, and twice in one, naming the first group', () => {
    const d = draftOf(
      manual([group(1), group(2)], [item(1, 1, 'rice'), item(2, 2, 'rice'), item(3, 1, 'rice')]),
    );
    const params = { item: 'RICE', name: 'G1' };

    expect(brief(collectGroupItemErrors(d, () => 'RICE'))).toEqual([
      ['rows.1.targetId', 'SMC_GROUP_ITEM_TWICE', params],
      ['rows.2.targetId', 'SMC_GROUP_ITEM_TWICE', params],
    ]);
  });
});

describe('Salesman commission scheme: slabs', () => {
  const slab = (slno: number, from: string, to: string | null, change: Partial<Row> = {}) =>
    row(slno, { from, to, ...change });

  it.each<[string, Row[]]>([
    ['0-100, 100-', [slab(1, '0', '100'), slab(2, '100', null)]],
    ['0-100, 101-', [slab(1, '0', '100'), slab(2, '101', null)]],
    ['rows in any order', [slab(1, '100', null), slab(2, '0', '100')]],
    ['a first Start above 0', [slab(1, '50', null)]],
    ['two targets', [slab(1, '0', null), slab(2, '0', null, { targetId: 'sun' })]],
  ])('takes %s', (_what, rows) => {
    expect(slabErrors(...rows)).toEqual([]);
  });

  it.each<[string, Row[], unknown[]]>([
    [
      'overlap',
      [slab(1, '0', '100'), slab(2, '99.999', null)],
      ['rows.1.from', 'SMC_SLAB_OVERLAP', { a: 1, b: 2, target: 'gold' }],
    ],
    [
      'the same Start',
      [slab(3, '0', null), slab(4, '0', null)],
      ['rows.1.from', 'SMC_SLAB_OVERLAP', { a: 3, b: 4, target: 'gold' }],
    ],
    [
      'no End before another row',
      [slab(1, '100', null), slab(2, '0', null)],
      ['rows.0.from', 'SMC_SLAB_OVERLAP', { a: 1, b: 2, target: 'gold' }],
    ],
    [
      'a gap of 1.001',
      [slab(1, '0', '100'), slab(2, '101.001', null)],
      ['rows.1.from', 'SMC_SLAB_GAP', { target: 'gold', x: '100', y: '101.001' }],
    ],
    [
      'an End in the last row',
      [slab(1, '0', '100'), slab(2, '100', '200')],
      ['rows.1.to', 'SMC_SLAB_GAP', { target: 'gold', x: '200', y: 'no limit' }],
    ],
    [
      'two target types',
      [slab(1, '0', '100'), slab(2, '100', null, { targetType: 'AMOUNT' })],
      ['rows.1', 'SMC_SLAB_MIXED', { target: 'gold' }],
    ],
    [
      'two commission types',
      [slab(1, '0', '100'), slab(2, '100', null, { commissionType: 'PERCENT' })],
      ['rows.1', 'SMC_SLAB_MIXED', { target: 'gold' }],
    ],
  ])('refuses %s', (_what, rows, expected) => {
    expect(slabErrors(...rows)).toEqual([expected]);
  });

  it('refuses two units of one item', () => {
    const rows = [
      slab(1, '0', '100', { itemUnitId: 'pcs' }),
      slab(2, '100', null, { itemUnitId: 'box' }),
    ];
    const errors = collectSlabErrors(draftOf(dto({ basedOn: 'ITEM', rows })).rows, () => 'OIL 1L');

    expect(brief(errors)).toEqual([['rows.1', 'SMC_SLAB_MIXED', { target: 'OIL 1L' }]]);
  });
});
