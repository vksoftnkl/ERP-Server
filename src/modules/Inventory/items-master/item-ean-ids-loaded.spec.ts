import { ItemMasterUpdateService } from './item-master-update.service';
import { ItemsMasterService, uniqueLockKeys } from './items-master.service';

const row = (id: string, isDefault = false) => ({
  ean_id: id,
  ean_unit_id: 'iuc',
  ean_code: `CODE-${id}`,
  ean_sl_no: 1,
  ean_is_default: isDefault,
  ean_is_active: true,
  ean_remarks: null,
});

/** The EAN step of an item card save. `stored` = the live rows, `loaded` = the ids the card was opened with. */
async function sync(
  stored: ReturnType<typeof row>[],
  sent: unknown[],
  loaded?: string[] | null,
  box?: string,
) {
  const eans = {
    findByItemId: jest.fn().mockResolvedValue(stored),
    save: jest.fn().mockResolvedValue([]),
    toggleDelete: jest.fn().mockResolvedValue([]),
  };
  const service = Object.create(ItemMasterUpdateService.prototype) as Record<string, unknown>;
  service.itemsEanCodeMasterService = eans;
  service.resolveUnitConversionId = () => 'iuc';
  await (service.syncEanCodes as (...args: unknown[]) => Promise<unknown>)(
    'item',
    sent,
    {},
    {},
    loaded,
    box,
  );
  return {
    removed: eans.toggleDelete.mock.calls.flatMap(
      (call) => JSON.stringify(call[0]).match(/made|shown/g) ?? [],
    ),
    saved: eans.save.mock.calls.flatMap((call) => call[0] as Array<Record<string, unknown>>),
  };
}

describe('item card save: ean_ids_loaded', () => {
  it('a row the card never showed stays; a shown row that is not sent goes', async () => {
    const { removed } = await sync([row('shown'), row('made', true)], [], ['shown']);
    expect(removed).toEqual(['shown']);
  });

  it.each([[undefined], [null]])('%s: every row not sent goes, as before', async (loaded) => {
    const { removed } = await sync([row('shown'), row('made', true)], [], loaded);
    expect(removed.sort()).toEqual(['made', 'shown']);
  });

  it('a default on the card takes the default from the row it never showed', async () => {
    const sent = [{ ean_unit_id: 'u', ean_code: 'TYPED', ean_is_default: true }];
    const { saved, removed } = await sync([row('made', true)], sent, []);
    expect(removed).toEqual([]);
    expect(saved.map((r) => [r.ean_code, r.ean_is_default])).toEqual([
      ['CODE-made', false],
      ['TYPED', true],
    ]);
  });
});

it('item card save: the Barcode box typed alone takes the default too; the made number in it does not', async () => {
  const typed = await sync([row('made', true)], [], [], 'TYPED');
  expect(typed.saved.map((r) => [r.ean_code, r.ean_is_default])).toEqual([['CODE-made', false]]);
  expect((await sync([row('made', true)], [], [], 'CODE-made')).saved).toEqual([]);
  expect((await sync([row('made', true)], [], [], '')).saved).toEqual([]);
});

describe('item card save: the Barcode box', () => {
  const units = [
    { iuc_id: 'iuc', iuc_unit_id: 'piece', iuc_is_base_unit: true },
    { iuc_id: 'iuc-box', iuc_unit_id: 'box', iuc_is_base_unit: false },
  ];
  type Kept = {
    item_default_barcode?: string;
    ean_codes?: Array<{ ean_code: string; ean_is_default: boolean }>;
  };
  const save = (dto: Record<string, unknown>, stored = [row('made', true)]) =>
    (
      Object.create(ItemsMasterService.prototype) as {
        keepDefaultMadeSince(d: unknown, s: unknown): Kept;
      }
    ).keepDefaultMadeSince(dto, {
      unit_conversions: units,
      ean_codes: stored.map((r) => ({ ...r, ean_unit_id: 'piece' })),
    });
  const keep = (dto: Record<string, unknown>) => save(dto).item_default_barcode;

  it('empty because the made default was not there yet: keeps it', () => {
    expect(keep({ item_default_barcode: '', ean_codes: [], ean_ids_loaded: [] })).toBe('CODE-made');
  });
  const typed = { ean_unit_id: 'piece', ean_code: 'TYPED', ean_is_default: true };
  it('emptied by the user, typed, not sent, or another default on the card: as sent', () => {
    expect(keep({ item_default_barcode: '', ean_codes: [], ean_ids_loaded: ['made'] })).toBe('');
    expect(keep({ item_default_barcode: 'X', ean_codes: [], ean_ids_loaded: [] })).toBe('X');
    expect(keep({ ean_codes: [], ean_ids_loaded: [] })).toBeUndefined();
    expect(keep({ item_default_barcode: '', ean_codes: [typed], ean_ids_loaded: [] })).toBe('');
  });

  // NexERP with an empty Barcode box: the first barcode row is sent as the default, copied to the box.
  const box = { ean_id: 'box', ean_unit_id: 'box', ean_code: 'CODE-box', ean_is_default: true };
  const stored = [row('box'), row('made', true)];
  it.each([
    ['by id', box],
    ['by code', { ...box, ean_id: undefined, ean_code: ' code-BOX ' }],
    ['a new box code typed as an extra row', { ...box, ean_id: undefined, ean_code: 'NEW-BOX' }],
    ['the unit as iuc_id', { ...box, ean_id: undefined, ean_code: 'N', ean_unit_id: 'iuc-box' }],
  ])('nobody typed a default (%s): the made number stays', (_name, sent) => {
    const out = save(
      { item_default_barcode: sent.ean_code, ean_codes: [sent], ean_ids_loaded: ['box'] },
      stored,
    );
    expect(out.item_default_barcode).toBe('CODE-made');
    expect(out.ean_codes).toEqual([{ ...sent, ean_is_default: false }]);
  });

  it('a default the card already showed is not demoted by one made since', () => {
    const dto = { item_default_barcode: 'CODE-box', ean_codes: [box], ean_ids_loaded: ['BOX'] };
    expect(save(dto, [row('box', true), row('made', true)])).toBe(dto);
  });

  it('ids in capitals are the same ids', () => {
    const sent = { ...box, ean_id: 'BOX', ean_code: 'RENAMED', ean_unit_id: 'PIECE' };
    const out = save(
      { item_default_barcode: '', ean_codes: [sent], ean_ids_loaded: ['BOX'] },
      stored,
    );
    expect(out.item_default_barcode).toBe('CODE-made');
    const own = { ...typed, ean_unit_id: 'IUC' };
    const dto = { item_default_barcode: 'TYPED', ean_codes: [own], ean_ids_loaded: ['BOX'] };
    expect(save(dto, stored)).toBe(dto);
  });

  it.each([['piece'], ['iuc']])('typed in the box (unit %s): the typed one wins', (unit) => {
    const dto = {
      item_default_barcode: 'TYPED',
      ean_codes: [
        { ...typed, ean_unit_id: unit },
        { ...box, ean_is_default: false },
      ],
      ean_ids_loaded: ['box'],
    };
    expect(save(dto, stored)).toBe(dto);
  });

  it('the made number itself typed on the card: as sent, it is the default', () => {
    const own = { ...typed, ean_code: 'CODE-MADE' };
    const dto = { item_default_barcode: 'CODE-MADE', ean_codes: [own], ean_ids_loaded: [] };
    expect(save(dto, [{ ...row('made', true), ean_code: 'CODE-MADE' }])).toBe(dto);
  });

  it('nothing made since the card was opened, or an old client: untouched', () => {
    const dto = { item_default_barcode: 'CODE-box', ean_codes: [box] };
    const all = { ...dto, ean_ids_loaded: ['box', 'made'] };
    expect(save(all, stored)).toBe(all);
  });
});

it('uniqueLockKeys: only what has a value, lower case, in one order', () => {
  expect(uniqueLockKeys({ name: ' Rice ', code: null, sku: '', barcode: 'AbC' })).toEqual([
    'barcode:abc',
    'name:rice',
  ]);
});
