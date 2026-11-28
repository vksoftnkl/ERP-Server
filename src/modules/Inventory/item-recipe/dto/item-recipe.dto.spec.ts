import { BadRequestException } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { SaveItemCompositeDto } from '../../items-master/dto/save-item-composite.dto';
import { MAX_FACT_INPUTS, MAX_FACT_SCOPES, RecipeFactsQueryDto } from './recipe-facts-query.dto';

/**
 * Kit phase 1 A review, test gap 5 — the Made from DTOs through the house ValidationPipe as
 * main.ts runs it (whitelist + forbidNonWhitelisted + implicit conversion):
 * CompositeItemRecipeInputDto (recipe_inputs[]), CompositeItemBulkGodownDto (bulk_godowns[]),
 * the new SaveItemDto / SaveItemCompositeDto keys, and RecipeFactsQueryDto.
 */
const ID = '019c6f6c-be87-7a11-8905-36092c46aa03';
const ID2 = '01a22000-0000-7000-8000-000000000002';
const pipe = createHouseValidationPipe();

const card = (body: Record<string, unknown>) =>
  pipe.transform(
    { item_name_en: 'Widget', item_group_id: ID, ...body },
    { type: 'body', metatype: SaveItemCompositeDto },
  ) as Promise<SaveItemCompositeDto>;
const facts = (query: Record<string, unknown>) =>
  pipe.transform(query, {
    type: 'query',
    metatype: RecipeFactsQueryDto,
  }) as Promise<RecipeFactsQueryDto>;
const refusals = async (run: Promise<unknown>): Promise<string[]> => {
  const error = await run.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(BadRequestException);
  const response = (error as BadRequestException).getResponse() as {
    errors: Array<{ field: string; code: string }>;
  };
  return response.errors.map((e) => `${e.field}:${e.code}`);
};

describe('CompositeItemRecipeInputDto (recipe_inputs[])', () => {
  it('takes a row; numbers sent as text are read as numbers; choice and loss may be left out', async () => {
    const dto = await card({
      recipe_inputs: [
        { iri_line_no: '2', iri_input_item_id: ID, iri_qty: '0.5' },
        {
          iri_id: ID2,
          iri_line_no: 2,
          iri_choice_no: 2,
          iri_input_item_id: ID2,
          iri_qty: 1,
          iri_loss_pct: 1.5,
        },
      ],
    });
    expect(dto.recipe_inputs).toEqual([
      { iri_line_no: 2, iri_input_item_id: ID, iri_qty: 0.5 },
      {
        iri_id: ID2,
        iri_line_no: 2,
        iri_choice_no: 2,
        iri_input_item_id: ID2,
        iri_qty: 1,
        iri_loss_pct: 1.5,
      },
    ]);
    expect((await card({ recipe_inputs: [] })).recipe_inputs).toEqual([]);
    expect((await card({})).recipe_inputs).toBeUndefined();
  });

  it('needs line, input and qty', async () => {
    expect(await refusals(card({ recipe_inputs: [{}] }))).toEqual([
      'recipe_inputs.0.iri_line_no:VALIDATION_IS_INT',
      'recipe_inputs.0.iri_input_item_id:VALIDATION_IS_UUID',
      'recipe_inputs.0.iri_qty:VALIDATION_IS_NUMBER',
    ]);
  });

  it('refuses a bad line / choice / id / number, and the names the answer carries (not sent back)', async () => {
    expect(
      await refusals(
        card({
          recipe_inputs: [
            {
              iri_id: 'not-a-uuid',
              iri_line_no: 0,
              iri_choice_no: 40000,
              iri_input_item_id: 'x',
              iri_qty: 'abc',
              iri_loss_pct: 'z',
              input_item_name: 'SUGAR',
              input_base_unit_name: 'Kilogram',
            },
          ],
        }),
      ),
    ).toEqual(
      expect.arrayContaining([
        'recipe_inputs.0.input_item_name:VALIDATION_WHITELIST',
        'recipe_inputs.0.input_base_unit_name:VALIDATION_WHITELIST',
        'recipe_inputs.0.iri_id:VALIDATION_IS_UUID',
        'recipe_inputs.0.iri_line_no:VALIDATION_MIN',
        'recipe_inputs.0.iri_choice_no:VALIDATION_MAX',
        'recipe_inputs.0.iri_input_item_id:VALIDATION_IS_UUID',
        'recipe_inputs.0.iri_qty:VALIDATION_IS_NUMBER',
        'recipe_inputs.0.iri_loss_pct:VALIDATION_IS_NUMBER',
      ]),
    );
  });

  it('iri_line_no stays inside its integer column (1..32767); choice 0 is refused', async () => {
    expect(
      await refusals(
        card({
          recipe_inputs: [
            { iri_line_no: 3000000000, iri_input_item_id: ID, iri_qty: 1 },
            { iri_line_no: 1, iri_choice_no: 0, iri_input_item_id: ID, iri_qty: 1 },
          ],
        }),
      ),
    ).toEqual([
      'recipe_inputs.0.iri_line_no:VALIDATION_MAX',
      'recipe_inputs.1.iri_choice_no:VALIDATION_MIN',
    ]);
  });

  it('qty 0, a negative qty and a loss of 100 pass the DTO: the service refuses them with its own codes', async () => {
    const dto = await card({
      recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: ID, iri_qty: 0, iri_loss_pct: 100 }],
    });
    expect(dto.recipe_inputs?.[0]).toMatchObject({ iri_qty: 0, iri_loss_pct: 100 });
  });

  it('recipe_inputs must be an array', async () => {
    expect(await refusals(card({ recipe_inputs: { iri_line_no: 1 } }))).toEqual(
      expect.arrayContaining(['recipe_inputs:VALIDATION_IS_ARRAY']),
    );
  });
});

describe('CompositeItemBulkGodownDto (bulk_godowns[])', () => {
  it('takes branch + godown; ibg_id is optional', async () => {
    const dto = await card({
      bulk_godowns: [
        { ibg_branch_id: ID, ibg_godown_id: ID2 },
        { ibg_id: ID, ibg_branch_id: ID2, ibg_godown_id: ID },
      ],
    });
    expect(dto.bulk_godowns).toEqual([
      { ibg_branch_id: ID, ibg_godown_id: ID2 },
      { ibg_id: ID, ibg_branch_id: ID2, ibg_godown_id: ID },
    ]);
  });

  it('refuses missing / bad ids and the names the answer carries', async () => {
    expect(
      await refusals(
        card({
          bulk_godowns: [
            { ibg_id: 'q', ibg_branch_id: 'x', branch_name: 'CBE', godown_name: 'Warehouse' },
          ],
        }),
      ),
    ).toEqual([
      'bulk_godowns.0.branch_name:VALIDATION_WHITELIST',
      'bulk_godowns.0.godown_name:VALIDATION_WHITELIST',
      'bulk_godowns.0.ibg_id:VALIDATION_IS_UUID',
      'bulk_godowns.0.ibg_branch_id:VALIDATION_IS_UUID',
      'bulk_godowns.0.ibg_godown_id:VALIDATION_IS_UUID',
    ]);
  });
});

describe('SaveItemDto — the Made from / Scrap keys (kit phase 1 A)', () => {
  it('takes the new keys; null clears policy / food type / note / scrap fields', async () => {
    const dto = await card({
      item_stock_policy: 'MAKE_WHEN_SHORT',
      item_is_pack_of_input: true,
      item_packing_charge: 0.6,
      item_food_type: 'VEG',
      item_label_note: 'Store dry.',
      item_is_scrap: true,
      item_scrap_rate: 4.5,
      item_scrap_of_item_id: ID2,
      item_recipe_gst_confirmed: true,
    });
    expect(dto).toMatchObject({
      item_stock_policy: 'MAKE_WHEN_SHORT',
      item_is_pack_of_input: true,
      item_packing_charge: 0.6,
      item_food_type: 'VEG',
      item_label_note: 'Store dry.',
      item_is_scrap: true,
      item_scrap_rate: 4.5,
      item_scrap_of_item_id: ID2,
      item_recipe_gst_confirmed: true,
    });
    const cleared = await card({
      item_stock_policy: null,
      item_food_type: null,
      item_label_note: null,
      item_scrap_rate: null,
      item_scrap_of_item_id: null,
    });
    expect(cleared).toMatchObject({
      item_stock_policy: null,
      item_food_type: null,
      item_label_note: null,
      item_scrap_rate: null,
      item_scrap_of_item_id: null,
    });
  });

  it('refuses a value outside each key', async () => {
    expect(
      await refusals(
        card({
          item_stock_policy: 'SOMETIMES',
          item_is_pack_of_input: 'x',
          item_packing_charge: -1,
          item_food_type: 'MEAT',
          item_label_note: 'x'.repeat(501),
          item_is_scrap: 'maybe',
          item_scrap_rate: -2,
          item_scrap_of_item_id: 'nope',
        }),
      ),
    ).toEqual([
      'item_stock_policy:VALIDATION_IS_IN',
      'item_is_pack_of_input:VALIDATION_IS_BOOLEAN',
      'item_packing_charge:VALIDATION_MIN',
      'item_food_type:VALIDATION_IS_IN',
      'item_label_note:VALIDATION_MAX_LENGTH',
      'item_is_scrap:VALIDATION_IS_BOOLEAN',
      'item_scrap_rate:VALIDATION_MIN',
      'item_scrap_of_item_id:VALIDATION_IS_UUID',
    ]);
  });

  it('yes/no keys: the string "false" stays false; item_recipe_gst_confirmed is never confirmed by a string', async () => {
    const dto = await card({
      item_is_scrap: 'false',
      item_is_pack_of_input: 'true',
      item_recipe_gst_confirmed: 'false',
    });
    expect(dto.item_is_scrap).toBe(false);
    expect(dto.item_is_pack_of_input).toBe(true);
    expect(dto.item_recipe_gst_confirmed).toBe(false);
    expect(await refusals(card({ item_recipe_gst_confirmed: 'maybe' }))).toEqual([
      'item_recipe_gst_confirmed:VALIDATION_IS_BOOLEAN',
    ]);
  });

  it('the retired kit ticks are still accepted (an older card sends them)', async () => {
    const dto = await card({ item_is_kit: true, item_auto_break: false, item_auto_make: true });
    expect(dto).toMatchObject({ item_is_kit: true, item_auto_break: false, item_auto_make: true });
  });
});

describe('RecipeFactsQueryDto (GET /items/recipe/facts)', () => {
  it('needs companyId and branchId; itemId and inputIds are optional', async () => {
    expect(await facts({ companyId: ID, branchId: ID2 })).toEqual({
      companyId: ID,
      branchId: ID2,
    });
    expect(await refusals(facts({}))).toEqual([
      'companyId:VALIDATION_IS_UUID',
      'branchId:VALIDATION_IS_UUID',
    ]);
  });

  it('inputIds: a comma list (spaces, a trailing comma) or repeated keys become an id list', async () => {
    expect(
      (await facts({ companyId: ID, branchId: ID, inputIds: ` ${ID} , ${ID2},` })).inputIds,
    ).toEqual([ID, ID2]);
    expect(
      (await facts({ companyId: ID, branchId: ID, inputIds: [ID, `${ID2},${ID}`] })).inputIds,
    ).toEqual([ID, ID2, ID]);
    expect((await facts({ companyId: ID, branchId: ID, inputIds: '' })).inputIds).toBeUndefined();
  });

  it(`refuses a non-uuid input, more than ${MAX_FACT_INPUTS} inputs, a bad itemId and an unknown key`, async () => {
    expect(
      await refusals(
        facts({ companyId: ID, branchId: ID, inputIds: `${ID},abc`, itemId: 'x', other: 1 }),
      ),
    ).toEqual([
      'other:VALIDATION_WHITELIST',
      'itemId:VALIDATION_IS_UUID',
      'inputIds:VALIDATION_IS_UUID',
    ]);
    expect(
      await refusals(
        facts({
          companyId: ID,
          branchId: ID,
          inputIds: Array.from({ length: MAX_FACT_INPUTS + 1 }, () => ID).join(','),
        }),
      ),
    ).toEqual(['inputIds:VALIDATION_ARRAY_MAX_SIZE']);
  });

  it('scopes: ALL (any case) and branch ids (lower-cased), each once', async () => {
    expect(
      (await facts({ companyId: ID, branchId: ID, scopes: `all, ${ID2.toUpperCase()},ALL,${ID2}` }))
        .scopes,
    ).toEqual(['ALL', ID2]);
    expect((await facts({ companyId: ID, branchId: ID, scopes: '' })).scopes).toBeUndefined();
  });

  it(`scopes: refuses a value that is not ALL or an id, and more than ${MAX_FACT_SCOPES}`, async () => {
    expect(await refusals(facts({ companyId: ID, branchId: ID, scopes: 'ALL,branch-1' }))).toEqual([
      'scopes:VALIDATION_MATCHES',
    ]);
    expect(
      await refusals(
        facts({
          companyId: ID,
          branchId: ID,
          scopes: Array.from(
            { length: MAX_FACT_SCOPES + 1 },
            (_, i) => `019c6f6c-be87-7a11-8905-${String(i).padStart(12, '0')}`,
          ).join(','),
        }),
      ),
    ).toEqual(['scopes:VALIDATION_ARRAY_MAX_SIZE']);
  });
});
