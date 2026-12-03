import { ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { SaveItemQtyPriceDto } from './dto/save-item-qty-price.dto';
import { ItemsQtyPriceMasterController } from './items-qty-price-master.controller';
import { ItemsQtyPriceMasterService } from './items-qty-price-master.service';
import { ItemQtyPricePayload } from './types/item-qty-price-api.types';
import { ItemQtyPriceErrorCode } from './types/item-qty-price-error-codes';

const IQP_ID = '019c6f6c-be87-7a11-8905-36092c46aa01';
const OTHER_IQP_ID = '019c6f6c-be87-7a11-8905-36092c46aa09';
const ITEM_ID = '019c6f6c-be87-7a11-8905-36092c46aa02';
const UNIT_ID = '019c6f6c-be87-7a11-8905-36092c46aa03';

const PAYLOAD = { iqp_id: IQP_ID, iqp_item_id: ITEM_ID } as ItemQtyPricePayload;
const SLAB = { iqp_item_id: ITEM_ID, iqp_item_unit_id: UNIT_ID, iqp_effective_from: '2026-04-01' };

/** The status and body of the HttpException a call was refused with. */
async function refusalOf(promise: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  return { status: error.getStatus(), body: error.getResponse() };
}

describe('ItemsQtyPriceMasterController', () => {
  let service: {
    save: jest.Mock;
    getById: jest.Mock;
    list: jest.Mock;
    softDelete: jest.Mock;
    restore: jest.Mock;
    // Plan 2026-11-05 §4.3 — the menu 244 rights and the slab rules (C6, Q9).
    assertRight: jest.Mock;
    assertSaveRights: jest.Mock;
    assertSellingLevelsOf: jest.Mock;
    assertChainSlabsAllowedOf: jest.Mock;
    // Review 2026-11-06 — rights before the body; D16 own branch (C-d).
    assertSaveRightsOfBody: jest.Mock;
    assertOwnBranchSlabsOf: jest.Mock;
    assertOwnBranchSlabIdsOf: jest.Mock;
    // Qty-wise Prices test fixes S3 (2026-12-03) — another company's slab.
    assertOwnCompanySlabsOf: jest.Mock;
    assertOwnCompanySlabIdsOf: jest.Mock;
    // S3b (2026-12-03) — a slab's branch is a branch of its company.
    assertSlabBranchesOfCompanyOf: jest.Mock;
    // Review R3 (2026-12-03) — the slab's item is one the login sees.
    assertItemsVisibleOf: jest.Mock;
    assertSlabItemsVisibleOf: jest.Mock;
  };
  let controller: ItemsQtyPriceMasterController;

  beforeEach(() => {
    service = {
      save: jest.fn().mockResolvedValue([PAYLOAD]),
      getById: jest.fn().mockResolvedValue(PAYLOAD),
      list: jest.fn().mockResolvedValue({
        items: [PAYLOAD],
        meta: { page: 1, limit: 20, total: 1, total_pages: 1 },
      }),
      softDelete: jest.fn(async (ids: string | string[]) =>
        Array.isArray(ids)
          ? ids.map((iqp_id) => ({ iqp_id, deleted: true }))
          : { iqp_id: ids, deleted: true },
      ),
      restore: jest.fn(async (ids: string | string[]) =>
        Array.isArray(ids)
          ? ids.map((iqp_id) => ({ iqp_id, deleted: false }))
          : { iqp_id: ids, deleted: false },
      ),
      assertRight: jest.fn().mockResolvedValue({}),
      assertSaveRights: jest.fn().mockResolvedValue(undefined),
      assertSellingLevelsOf: jest.fn().mockResolvedValue(undefined),
      assertChainSlabsAllowedOf: jest.fn().mockResolvedValue(undefined),
      assertSaveRightsOfBody: jest.fn().mockResolvedValue(undefined),
      assertOwnBranchSlabsOf: jest.fn().mockResolvedValue(undefined),
      assertOwnBranchSlabIdsOf: jest.fn().mockResolvedValue(undefined),
      assertOwnCompanySlabsOf: jest.fn().mockResolvedValue(undefined),
      assertOwnCompanySlabIdsOf: jest.fn().mockResolvedValue(undefined),
      assertSlabBranchesOfCompanyOf: jest.fn().mockResolvedValue(undefined),
      assertItemsVisibleOf: jest.fn().mockResolvedValue(undefined),
      assertSlabItemsVisibleOf: jest.fn().mockResolvedValue(undefined),
    };
    controller = new ItemsQtyPriceMasterController(
      service as unknown as ItemsQtyPriceMasterService,
    );
  });

  // ── POST create ───────────────────────────────────────────────────────────
  describe('save', () => {
    it('validates the array into DTOs and wraps what the service saved', async () => {
      await expect(controller.save([{ ...SLAB, iqp_price_mode: 'f' }])).resolves.toEqual({
        success: true,
        message: 'Item qty prices saved successfully',
        data: [PAYLOAD],
      });

      const [sent] = service.save.mock.calls[0] as [SaveItemQtyPriceDto[]];
      expect(sent).toHaveLength(1);
      expect(sent[0]).toBeInstanceOf(SaveItemQtyPriceDto);
      expect(sent[0]).toMatchObject({ ...SLAB, iqp_price_mode: 'F' });
    });

    it('refuses a body that is not an array', async () => {
      const refusal = await refusalOf(controller.save(SLAB));

      expect(refusal).toEqual({
        status: 400,
        body: {
          success: false,
          message: 'Validation failed',
          errors: [
            {
              field: 'request',
              code: ItemQtyPriceErrorCode.PAYLOAD_NOT_ARRAY,
              message: 'Request payload must be an array of item qty prices',
            },
          ],
        },
      });
      expect(service.save).not.toHaveBeenCalled();
    });

    it.each([
      ['a slab without its item', { iqp_item_unit_id: UNIT_ID, iqp_effective_from: '2026-04-01' }],
      ['a price mode outside P, R, F', { ...SLAB, iqp_price_mode: 'X' }],
      ['a negative lower bound', { ...SLAB, iqp_from_qty: -1 }],
      ['an effective-from that is not a date string', { ...SLAB, iqp_effective_from: 'soon' }],
    ])('refuses %s before the service is called', async (_label, slab) => {
      const refusal = await refusalOf(controller.save([slab]));

      expect(refusal.status).toBe(400);
      expect(service.save).not.toHaveBeenCalled();
    });
  });

  // ── GET get ───────────────────────────────────────────────────────────────
  describe('getById', () => {
    it('answers one slab when iqp_id is sent', async () => {
      await expect(controller.getById({ iqp_id: IQP_ID })).resolves.toEqual({
        success: true,
        message: 'Item qty price fetched successfully',
        data: PAYLOAD,
      });
      expect(service.getById).toHaveBeenCalledWith(IQP_ID);
      expect(service.list).not.toHaveBeenCalled();
    });

    it('lists with the query strings turned into typed filters otherwise', async () => {
      await expect(
        controller.getById({
          iqp_item_id: ITEM_ID,
          iqp_price_level: '2',
          iqp_is_active: 'false',
          page: '2',
          limit: '10',
        }),
      ).resolves.toEqual({
        success: true,
        message: 'Item qty prices fetched successfully',
        data: [PAYLOAD],
        meta: { page: 1, limit: 20, total: 1, total_pages: 1 },
      });
      expect(service.list).toHaveBeenCalledWith(
        expect.objectContaining({
          iqp_item_id: ITEM_ID,
          iqp_price_level: 2,
          iqp_is_active: false,
          page: 2,
          limit: 10,
        }),
      );
    });

    it('refuses a filter id that is not a uuid', async () => {
      const refusal = await refusalOf(controller.getById({ iqp_item_id: 'item-1' }));

      expect(refusal.status).toBe(400);
      expect(service.list).not.toHaveBeenCalled();
    });
  });

  // ── DELETE delete / POST restore ──────────────────────────────────────────
  describe('remove', () => {
    it('deletes the one slab a body names', async () => {
      await expect(controller.remove({ iqp_id: ` ${IQP_ID} ` })).resolves.toEqual({
        success: true,
        message: 'Item qty price deleted successfully',
        data: { iqp_id: IQP_ID, deleted: true },
      });
      expect(service.softDelete).toHaveBeenCalledWith(IQP_ID);
    });

    it('deletes every slab an array body names', async () => {
      await expect(
        controller.remove([{ iqp_id: IQP_ID }, { iqp_id: OTHER_IQP_ID }]),
      ).resolves.toMatchObject({ message: 'Item qty prices deleted successfully' });
      expect(service.softDelete).toHaveBeenCalledWith([IQP_ID, OTHER_IQP_ID]);
    });

    it('takes the query iqp_id when the body is empty', async () => {
      await controller.remove({}, IQP_ID);

      expect(service.softDelete).toHaveBeenCalledWith(IQP_ID);
    });

    it.each([
      ['no body and no iqp_id', undefined],
      ['a blank iqp_id', '   '],
    ])('refuses %s with ITEM_QTY_PRICE_ID_REQUIRED', async (_label, iqpId) => {
      const refusal = await refusalOf(controller.remove(undefined, iqpId));

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'iqp_id', code: ItemQtyPriceErrorCode.ID_REQUIRED }] },
      });
      expect(service.softDelete).not.toHaveBeenCalled();
    });

    it('refuses an iqp_id that is not a uuid', async () => {
      const refusal = await refusalOf(controller.remove(undefined, 'slab-1'));

      expect(refusal.status).toBe(400);
      expect(service.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('restore', () => {
    it('restores the one slab the query names', async () => {
      await expect(controller.restore(undefined, IQP_ID)).resolves.toEqual({
        success: true,
        message: 'Item qty price restored successfully',
        data: { iqp_id: IQP_ID, deleted: false },
      });
      expect(service.restore).toHaveBeenCalledWith(IQP_ID);
    });

    it('restores every slab an array body names', async () => {
      await expect(controller.restore([{ iqp_id: IQP_ID }])).resolves.toMatchObject({
        message: 'Item qty prices restored successfully',
        data: [{ iqp_id: IQP_ID, deleted: false }],
      });
    });

    it('says "updated" for a batch that came back mixed', async () => {
      service.restore.mockResolvedValue([
        { iqp_id: IQP_ID, deleted: false },
        { iqp_id: OTHER_IQP_ID, deleted: true },
      ]);

      await expect(
        controller.restore([{ iqp_id: IQP_ID }, { iqp_id: OTHER_IQP_ID }]),
      ).resolves.toMatchObject({ message: 'Item qty prices updated successfully' });
    });
  });

  // ── plan 2026-11-05 §4.3 — menu 244 rights on the existing routes (A-13 / A-14 / Q9) ─
  describe('rights', () => {
    const refused = () =>
      new ForbiddenException({
        success: false,
        message: 'no',
        errors: [{ field: 'userId', code: 'ITEM_QTY_PRICE_RIGHT_CREATE', message: 'no' }],
      });

    it('checks CREATE / EDIT, the company, the level rule, the HQ rule and the own branch before the save, in that order', async () => {
      const order: string[] = [];
      service.assertSaveRightsOfBody.mockImplementation(async () => void order.push('rights:raw'));
      service.assertSaveRights.mockImplementation(async () => void order.push('rights'));
      service.assertItemsVisibleOf.mockImplementation(async () => void order.push('item'));
      service.assertOwnCompanySlabsOf.mockImplementation(async () => void order.push('company'));
      service.assertSlabBranchesOfCompanyOf.mockImplementation(
        async () => void order.push('branch-of-company'),
      );
      service.assertSellingLevelsOf.mockImplementation(async () => void order.push('levels'));
      service.assertChainSlabsAllowedOf.mockImplementation(async () => void order.push('hq'));
      service.assertOwnBranchSlabsOf.mockImplementation(async () => void order.push('branch'));
      service.save.mockImplementation(async () => {
        order.push('save');
        return [PAYLOAD];
      });

      await controller.save([SLAB]);

      expect(order).toEqual([
        'rights:raw',
        'rights',
        'item',
        'company',
        'branch-of-company',
        'levels',
        'hq',
        'branch',
        'save',
      ]);
      const [rows] = service.assertSaveRights.mock.calls[0] as [SaveItemQtyPriceDto[]];
      expect(rows[0]).toBeInstanceOf(SaveItemQtyPriceDto);
    });

    it('answers 403 before 400: the rights are read off the raw body, before it is validated', async () => {
      service.assertSaveRightsOfBody.mockRejectedValue(refused());

      const refusal = await refusalOf(controller.save([{ iqp_price_mode: 'X' }]));

      expect(refusal.status).toBe(403);
      expect(service.assertSaveRightsOfBody).toHaveBeenCalledWith([{ iqp_price_mode: 'X' }]);
      expect(service.assertSaveRights).not.toHaveBeenCalled();
      expect(service.save).not.toHaveBeenCalled();
    });

    it('D16: a slab of another branch is refused before the save; deletes and restores too', async () => {
      const other = new ForbiddenException({
        success: false,
        message: 'no',
        errors: [{ field: '0.iqp_branch_id', code: 'ITEM_QTY_PRICE_OTHER_BRANCH', message: 'no' }],
      });
      service.assertOwnBranchSlabsOf.mockRejectedValue(other);
      expect((await refusalOf(controller.save([SLAB]))).status).toBe(403);
      expect(service.save).not.toHaveBeenCalled();

      service.assertOwnBranchSlabIdsOf.mockRejectedValue(other);
      expect((await refusalOf(controller.remove(undefined, IQP_ID))).status).toBe(403);
      expect((await refusalOf(controller.restore([{ iqp_id: IQP_ID }]))).status).toBe(403);
      expect(service.assertOwnBranchSlabIdsOf.mock.calls).toEqual([[IQP_ID], [[IQP_ID]]]);
      expect(service.softDelete).not.toHaveBeenCalled();
      expect(service.restore).not.toHaveBeenCalled();
    });

    it("S3: another company's slab is refused before the save; deletes and restores too, before the branch rule", async () => {
      const other = new ForbiddenException({
        success: false,
        message: 'no',
        errors: [
          {
            field: '0.iqp_company_id',
            code: 'AUTH_COMPANY_NOT_ALLOWED',
            rule: 'OTHER_COMPANY_SLAB',
            message: 'no',
          },
        ],
      });
      service.assertOwnCompanySlabsOf.mockRejectedValue(other);
      expect((await refusalOf(controller.save([SLAB]))).status).toBe(403);
      expect(service.assertSellingLevelsOf).not.toHaveBeenCalled();
      expect(service.save).not.toHaveBeenCalled();

      service.assertOwnCompanySlabIdsOf.mockRejectedValue(other);
      expect((await refusalOf(controller.remove(undefined, IQP_ID))).status).toBe(403);
      expect((await refusalOf(controller.restore([{ iqp_id: IQP_ID }]))).status).toBe(403);
      expect(service.assertOwnCompanySlabIdsOf.mock.calls).toEqual([[IQP_ID], [[IQP_ID]]]);
      expect(service.assertOwnBranchSlabIdsOf).not.toHaveBeenCalled();
      expect(service.softDelete).not.toHaveBeenCalled();
      expect(service.restore).not.toHaveBeenCalled();
    });

    it("S3b: a slab on another company's branch is refused after the company check, before the save", async () => {
      service.assertSlabBranchesOfCompanyOf.mockRejectedValue(
        new ForbiddenException({
          success: false,
          message: 'no',
          errors: [
            {
              field: '0.iqp_branch_id',
              code: 'AUTH_BRANCH_NOT_ALLOWED',
              rule: 'SLAB_BRANCH_OF_COMPANY',
              message: 'no',
            },
          ],
        }),
      );
      expect((await refusalOf(controller.save([SLAB]))).status).toBe(403);
      expect(service.assertOwnCompanySlabsOf).toHaveBeenCalled();
      expect(service.assertSellingLevelsOf).not.toHaveBeenCalled();
      expect(service.save).not.toHaveBeenCalled();
      // deletes and restores are not judged by it
      await controller.remove(undefined, IQP_ID);
      expect(service.assertSlabBranchesOfCompanyOf).toHaveBeenCalledTimes(1);
    });

    it("R3: a slab whose item the login cannot see is 404 before the company check; deletes and restores too", async () => {
      const hidden = new NotFoundException({
        success: false,
        message: 'Item not found',
        errors: [{ field: '0.iqp_item_id', code: 'LOOKUP_ITEM_NOT_FOUND', message: 'no' }],
      });
      service.assertItemsVisibleOf.mockRejectedValue(hidden);
      expect((await refusalOf(controller.save([SLAB]))).status).toBe(404);
      expect(service.assertOwnCompanySlabsOf).not.toHaveBeenCalled();
      expect(service.save).not.toHaveBeenCalled();

      const order: string[] = [];
      service.assertSlabItemsVisibleOf.mockImplementation(async () => void order.push('item'));
      service.assertOwnCompanySlabIdsOf.mockImplementation(async () => void order.push('company'));
      await controller.remove(undefined, IQP_ID);
      await controller.restore([{ iqp_id: IQP_ID }]);
      expect(order).toEqual(['item', 'company', 'item', 'company']);
      expect(service.assertSlabItemsVisibleOf.mock.calls).toEqual([[IQP_ID], [[IQP_ID]]]);

      service.assertSlabItemsVisibleOf.mockRejectedValue(hidden);
      expect((await refusalOf(controller.remove(undefined, IQP_ID))).status).toBe(404);
      expect(service.softDelete).toHaveBeenCalledTimes(1);
    });

    it('writes nothing when a right is refused', async () => {
      service.assertSaveRights.mockRejectedValue(refused());

      const refusal = await refusalOf(controller.save([SLAB]));

      expect(refusal.status).toBe(403);
      expect(service.save).not.toHaveBeenCalled();
    });

    it('needs VIEW to read', async () => {
      await controller.getById({ iqp_id: IQP_ID });
      expect(service.assertRight).toHaveBeenCalledWith('view', expect.any(String));

      service.assertRight.mockRejectedValue(refused());
      await expect(controller.getById({ iqp_id: IQP_ID })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('needs DELETE to delete and to restore', async () => {
      await controller.remove(undefined, IQP_ID);
      await controller.restore(undefined, IQP_ID);
      expect(service.assertRight.mock.calls.map((call) => call[0])).toEqual(['delete', 'delete']);

      service.assertRight.mockRejectedValue(refused());
      await expect(controller.remove(undefined, IQP_ID)).rejects.toBeInstanceOf(ForbiddenException);
      expect(service.softDelete).toHaveBeenCalledTimes(1);
      // Rights first: a bad payload from a caller without DELETE is a 403, not a 400.
      await expect(controller.remove(undefined, 'slab-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });
});
