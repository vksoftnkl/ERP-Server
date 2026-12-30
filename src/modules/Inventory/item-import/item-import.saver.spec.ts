import { ConflictException, Logger } from '@nestjs/common';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import type { SaveItemCompositeDto } from '../items-master/dto/save-item-composite.dto';
import { NEW_MASTER_ID, type NewMasterRef } from './item-import.new-masters';
import { ItemImportSaver, type ImportSaveRow } from './item-import.saver';

const AACHI: NewMasterRef = { kind: 'BRAND', key: 'aachi', name: 'Aachi' };
const SNACKS: NewMasterRef = { kind: 'GROUP', key: 'snacks', name: 'Snacks' };
const row = (rowNo: number, newMasters: NewMasterRef[] = []): ImportSaveRow => ({
  rowNo,
  newMasters,
  dto: {
    item_name_en: `Item ${rowNo}`,
    item_group_id: newMasters.includes(SNACKS) ? NEW_MASTER_ID : 'g-old',
    item_brand_id: newMasters.includes(AACHI) ? NEW_MASTER_ID : null,
    item_default_barcode: `B${rowNo}`,
  } as SaveItemCompositeDto,
});
const taken = () => new ConflictException({ errors: [{ code: 'ITEM_NAME_TAKEN' }] });

/** A world with a real commit / roll back: what a transaction wrote counts only when it ends well. */
function build() {
  const committed: string[] = [];
  let pending: string[] = [];
  let stored: { id: string; name: string; active: boolean }[] = [];
  const tx = {
    $queryRaw: jest.fn((strings: TemplateStringsArray) =>
      Promise.resolve(strings.join('?').includes('FROM inventory.item_brand_master') ? stored : []),
    ),
  };
  const prisma = {
    $transaction: jest.fn(async (work: (client: unknown) => Promise<unknown>) => {
      pending = [];
      const answer = await work(tx);
      committed.push(...pending);
      return answer;
    }),
  };
  const items = {
    lockForImport: jest.fn().mockResolvedValue(undefined),
    saveComposite: jest.fn((dto: SaveItemCompositeDto) => {
      pending.push(`${dto.item_name_en} ${dto.item_group_id} ${dto.item_brand_id}`);
      return Promise.resolve({ item: { item_id: `id ${dto.item_name_en}`, item_name_en: dto.item_name_en } });
    }),
  };
  const master = (id: string, field: string) => ({
    save: jest.fn((dto: Record<string, string>) => {
      pending.push(`new ${dto[field]}`);
      return Promise.resolve({ itg_id: id, brand_id: id });
    }),
  });
  const groups = master('g-new', 'itg_name');
  const brands = master('b-new', 'brand_name');
  const saver = new ItemImportSaver(prisma as never, items as never, groups as never, brands as never);
  const problemsOf = jest.fn().mockResolvedValue([{ severity: 'DUPLICATE', code: 'ITEM_IMPORT_ALREADY_ITEM' }]);
  return {
    saver, prisma, tx, items, groups, brands, committed, problemsOf,
    store: (rows: typeof stored) => (stored = rows),
    save: (rows: ImportSaveRow[]) => saver.saveAll(rows, 'items.xlsx', problemsOf),
  };
}

describe('Item Import: one request, one transaction (plan 2026-12-29)', () => {
  beforeAll(() => setErrorWording([], null));

  it('creates each new master once, before the items, and links them', async () => {
    const world = build();
    const answer = await world.save([row(3, [SNACKS, AACHI]), row(4, [AACHI]), row(5)]);
    expect(world.committed).toEqual(['new Snacks', 'new Aachi', 'Item 3 g-new b-new', 'Item 4 g-old b-new', 'Item 5 g-old null']);
    expect(answer.created).toEqual({ groups: ['Snacks'], brands: ['Aachi'] });
    expect(answer.results.map((r) => [r.rowNo, r.status, r.itemId])).toEqual([
      [3, 'ADDED', 'id Item 3'], [4, 'ADDED', 'id Item 4'], [5, 'ADDED', 'id Item 5'],
    ]);
    expect(world.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(world.brands.save.mock.calls[0][1 as never]).toEqual({ tx: world.tx, auditNote: 'Created by item import from items.xlsx' });
    expect(world.items.saveComposite).toHaveBeenLastCalledWith(expect.anything(), { auditNote: 'Imported from items.xlsx, row 5', importTx: world.tx });
    expect(world.items.lockForImport).toHaveBeenCalledWith(world.tx, ['barcode:b3', 'name:item 3', 'barcode:b4', 'name:item 4', 'barcode:b5', 'name:item 5']);
  });

  it('one refused item undoes everything: its own reason, the others name its row, no master created', async () => {
    const world = build();
    world.items.saveComposite.mockResolvedValueOnce({ item: { item_id: '1', item_name_en: 'Item 3' } }).mockRejectedValueOnce(taken());
    const answer = await world.save([row(3, [AACHI]), row(4), row(5)]);
    expect(world.committed).toEqual([]);
    expect(answer.created).toEqual({ groups: [], brands: [] });
    expect(answer.results.map((r) => [r.rowNo, r.status, r.problems![0].code, r.problems![0].params])).toEqual([
      [3, 'NOT_ADDED', 'ITEM_IMPORT_ROLLED_BACK', { row: '4' }],
      [4, 'NOT_ADDED', 'ITEM_IMPORT_ALREADY_ITEM', undefined],
      [5, 'NOT_ADDED', 'ITEM_IMPORT_ROLLED_BACK', { row: '4' }],
    ]);
    expect(world.items.saveComposite).toHaveBeenCalledTimes(2);
  });

  it('an unexpected failure undoes everything too, as ROW_FAILED with the server\'s message', async () => {
    const world = build();
    world.items.saveComposite.mockRejectedValueOnce(new Error('boom'));
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const answer = await world.save([row(3), row(4)]);
    expect(logged).toHaveBeenCalledWith(expect.stringMatching(/undone at row 3 .*: boom$/), expect.any(String));
    expect(answer.results[0].problems).toEqual([expect.objectContaining({ code: 'ITEM_IMPORT_ROW_FAILED', message: 'boom' })]);
    expect(answer.results[1].problems![0].code).toBe('ITEM_IMPORT_ROLLED_BACK');
  });

  it('a brand someone made since the check is linked, not created', async () => {
    const world = build();
    world.store([{ id: 'b-theirs', name: 'AACHI', active: true }]);
    const answer = await world.save([row(3, [AACHI])]);
    expect(world.committed).toEqual(['Item 3 g-old b-theirs']);
    expect(answer.created.brands).toEqual([]);
  });

  it('made at the very same moment (name taken): tried again from the start, then linked', async () => {
    const world = build();
    world.brands.save.mockImplementationOnce(() => {
      world.store([{ id: 'b-theirs', name: 'Aachi', active: true }]);
      return Promise.reject(new ConflictException({ errors: [{ code: 'ITEM_BRAND_NAME_TAKEN' }] }));
    });
    await world.save([row(3, [AACHI])]);
    expect(world.prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(world.committed).toEqual(['Item 3 g-old b-theirs']);
  });

  it('switched off since the check: its rows say so, the others are undone', async () => {
    const world = build();
    world.store([{ id: 'b-off', name: 'Aachi', active: false }]);
    const answer = await world.save([row(3), row(4, [AACHI]), row(5, [AACHI])]);
    expect(answer.results.map((r) => r.problems![0].line)).toEqual([
      'Nothing was saved, because row 4 could not be saved.', "Brand 'Aachi' is switched off.", "Brand 'Aachi' is switched off.",
    ]);
    expect(world.committed).toEqual([]);
  });

  it('held too long, or out of time: the whole request is refused in words', async () => {
    const world = build();
    world.items.lockForImport.mockRejectedValueOnce({ code: 'P2010', meta: { code: '55P03' } });
    await expect(world.save([row(3)])).rejects.toMatchObject({ status: 409, response: { errors: [{ code: 'ITEM_IMPORT_BUSY' }] } });
    world.items.saveComposite.mockRejectedValueOnce({ code: 'P2028' });
    await expect(world.save([row(3)])).rejects.toMatchObject({ status: 422, response: { errors: [{ code: 'ITEM_IMPORT_TOOK_TOO_LONG' }] } });
  });

  it('no row to save: no transaction', async () => {
    const world = build();
    await expect(world.save([])).resolves.toEqual({ results: [], created: { groups: [], brands: [] } });
    expect(world.prisma.$transaction).not.toHaveBeenCalled();
  });
});
