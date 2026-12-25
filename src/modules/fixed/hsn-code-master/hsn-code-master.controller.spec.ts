import { HsnCodeMasterController } from './hsn-code-master.controller';
import { HsnCodeMasterService } from './hsn-code-master.service';
import { HsnCodeMasterPayload } from './types/hsn-code-master-api.types';

const ITEM = { hsnId: 12, hsnCode: '3004' } as HsnCodeMasterPayload;

const save = jest.fn().mockResolvedValue({ hsnCode: '998877' });

describe('HsnCodeMasterController', () => {
  let get: jest.Mock;
  let controller: HsnCodeMasterController;

  beforeEach(() => {
    get = jest.fn().mockResolvedValue({ items: [ITEM], meta: { activeOnly: true, count: 1 } });
    controller = new HsnCodeMasterController(
      { get, save } as unknown as HsnCodeMasterService,
      { $queryRaw: jest.fn(async () => [{ um_can_create: true, um_can_edit: false }]) } as never,
      { getUserId: () => 'u' } as never,
    );
  });

  it('words an unfiltered fetch in the plural', async () => {
    await expect(controller.get({})).resolves.toEqual({
      success: true,
      message: 'HSN codes fetched successfully',
      data: [ITEM],
      meta: { activeOnly: true, count: 1 },
    });
  });

  it.each([{ hsnId: 12 }, { hsnCode: '3004' }])(
    'words a fetch by %o in the singular',
    async (query) => {
      await expect(controller.get(query)).resolves.toMatchObject({
        message: 'HSN code fetched successfully',
      });
      expect(get).toHaveBeenCalledWith(query);
    },
  );

  it('asks the HSN Codes menu for Create on a new code and Edit on an old one', async () => {
    const body = { hsnCode: '998877', hsnName: 'ZT' };

    await expect(controller.save(body)).resolves.toMatchObject({ message: 'HSN 998877 saved' });
    await expect(controller.save({ ...body, hsnId: 5 })).rejects.toMatchObject({ status: 403 });
    expect(save).toHaveBeenCalledTimes(1);
  });
});
