import { BadRequestException } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { SaveCouponDto } from './save-coupon.dto';

/** The global pipe of main.ts, forbidNonWhitelisted included. */
const pipe = createHouseValidationPipe();
const validate = (body: Record<string, unknown>): Promise<SaveCouponDto> =>
  pipe.transform(body, { type: 'body', metatype: SaveCouponDto }) as Promise<SaveCouponDto>;

/** field -> code of everything the pipe refused. */
async function refusalsOf(body: Record<string, unknown>): Promise<Record<string, string>> {
  const error = await validate(body).then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (!(error instanceof BadRequestException)) throw error ?? new Error('expected a refusal');
  const { errors } = error.getResponse() as { errors: { field: string; code: string }[] };
  return Object.fromEntries(errors.map((e) => [e.field, e.code]));
}

const UUID = '01963d86-caf0-7b26-89f0-58ac380a2d5e';

/** Every key CouponEntry::collect() and CouponRows send (NexERP, sales/master/coupon). */
const desktopRules = () => ({
  prm_benefit: 'DISC_AMT',
  prm_min_qty: 0,
  prm_price_level_id: 2,
  prm_max_uses_per_cust: 5,
  prm_max_uses_total: 500,
  prm_budget_amount: 50000,
  prm_bill_type: 'ALL',
  prm_stack_mode: 'EXCLUSIVE',
  prm_allow_with_manual_disc: false,
  prm_valid_from_time: '10:00:00',
  prm_valid_to_time: '23:59:00',
  prm_valid_weekdays: 'MON,TUE',
  prm_branch_scope: 'LIST',
  prm_cust_scope: 'LIST',
  prm_item_scope: 'LIST',
  slabs: [
    {
      prs_id: UUID,
      prs_slno: 1,
      prs_benefit: 'DISC_AMT',
      prs_exceeds: 1500,
      prs_upto: null,
      prs_disc_perc: 0,
      prs_disc_amt: 100,
      prs_fixed_price: null,
      prs_max_benefit_amt: 0,
      prs_free_item_id: null,
      prs_free_unit_id: null,
      prs_free_qty: 0,
    },
  ],
  branches: [
    { prb_id: UUID, prb_slno: 1, prb_branch_id: UUID, prb_is_exclude: false, prb_notes: '' },
  ],
  parties: [
    {
      prp_id: UUID,
      prp_slno: 1,
      prp_kind: 'CUSTOMER',
      prp_scope_id: UUID,
      prp_is_exclude: false,
      prp_match_priority: 4,
      prp_notes: '',
    },
  ],
  items: [
    {
      pri_id: UUID,
      pri_slno: 1,
      pri_kind: 'ITEM_BRAND',
      pri_scope_id: UUID,
      pri_unit_id: null,
      pri_is_exclude: true,
      pri_disc_perc: 0,
      pri_disc_qty: 0,
      pri_disc_amt: 0,
      pri_min_qty: 0,
      pri_factor: 1,
      pri_max_benefit: 0,
      pri_match_priority: 3,
      pri_notes: '',
    },
  ],
});

const desktopBody = () => ({
  lcb_id: UUID,
  expected_modified_on: '2026-12-25T10:00:00.000Z',
  lcb_code: 'PONGAL27',
  lcb_name: 'PONGAL 2027',
  lcb_status: 'DRAFT',
  lcb_season: 'PONGAL',
  lcb_printing_cost: 250.5,
  lcb_remarks: 'For the front counter',
  lcb_measure_on: 'BILL',
  lcb_amount_with_gst: true,
  lcb_max_per_bill: 1,
  lcb_max_per_cust_day: 0,
  lcb_max_perc_of_bill: 10,
  lcb_paid_by: 'ANY',
  lcb_below_cost: 'REFUSE',
  lcb_valid_from: '2027-01-10',
  lcb_valid_upto: '2027-01-31',
  lcb_validity_days: 10,
  lcb_starts_after_days: 1,
  lcb_give_by: 'HAND',
  lcb_give_bill_above: 0,
  lcb_give_every: 0,
  lcb_give_max_per_bill: 1,
  lcb_give_max_per_cust: 0,
  lcb_give_need_cust: false,
  lcb_give_from: '2027-01-01',
  lcb_give_upto: '2027-01-15',
  lcb_prefix: 'PG',
  rules: desktopRules(),
});

const newBody = () => {
  const { lcb_id: _id, expected_modified_on: _on, ...rest } = desktopBody();
  return rest;
};

describe('SaveCouponDto', () => {
  it('accepts every key the desktop sends and keeps its value', async () => {
    const dto = await validate(desktopBody());

    // The empty notes of the desktop arrive as "none".
    const expected = desktopBody();
    const rules = {
      ...expected.rules,
      branches: [{ ...expected.rules.branches[0], prb_notes: null }],
      parties: [{ ...expected.rules.parties[0], prp_notes: null }],
      items: [{ ...expected.rules.items[0], pri_notes: null }],
    };
    expect(dto).toMatchObject({ ...expected, rules });
  });

  it('accepts what the desktop sends for the boxes left empty', async () => {
    const dto = await validate({
      ...newBody(),
      lcb_season: null,
      lcb_remarks: '',
      lcb_give_from: null,
      lcb_give_upto: null,
      lcb_prefix: '',
      rules: {
        ...desktopRules(),
        prm_price_level_id: null,
        prm_valid_from_time: null,
        prm_valid_to_time: null,
        prm_valid_weekdays: null,
        branches: [],
        parties: [],
        items: [],
      },
    });

    expect(dto).toMatchObject({
      lcb_season: null,
      lcb_remarks: null,
      lcb_give_from: null,
      lcb_give_upto: null,
      lcb_prefix: null,
      rules: { prm_valid_weekdays: null, branches: [], parties: [], items: [] },
    });
  });

  it('accepts an update that sends one field', async () => {
    const dto = await validate({ lcb_id: UUID, lcb_remarks: 'x' });

    expect(dto.lcb_remarks).toBe('x');
    expect(dto.rules).toBeUndefined();
    expect(dto.lcb_code).toBeUndefined();
  });

  it('keeps "false" typed as text false', async () => {
    await expect(validate({ ...newBody(), lcb_amount_with_gst: 'false' })).resolves.toMatchObject({
      lcb_amount_with_gst: false,
    });
  });

  it.each(['lcb_code', 'lcb_name', 'rules'] as const)('needs %s on a new coupon', async (key) => {
    const body: Record<string, unknown> = newBody();
    delete body[key];

    expect(Object.keys(await refusalsOf(body))).toEqual([key]);
  });

  it.each([
    ['the company', { lcb_comp_id: UUID }, 'lcb_comp_id'],
    ['a made up key', { lcb_nonsense: 1 }, 'lcb_nonsense'],
    ['what the bill sets', { lcb_source: 'SOLD' }, 'lcb_source'],
  ])('refuses %s in the body', async (_name, extra, field) => {
    expect(await refusalsOf({ ...newBody(), ...extra })).toEqual({
      [field]: 'VALIDATION_WHITELIST',
    });
  });

  // These follow from the coupon itself: the service sets them.
  it.each([
    'prm_id',
    'prm_comp_id',
    'prm_code',
    'prm_name',
    'prm_status',
    'prm_apply_on',
    'prm_auto_apply',
    'prm_coupon_batch_id',
    'prm_start_date',
    'prm_end_date',
    'prm_approved_by',
    'prm_nonsense',
  ])('refuses rules.%s', async (key) => {
    const rules = { ...desktopRules(), [key]: UUID };

    expect(await refusalsOf({ ...newBody(), rules })).toEqual({
      [`rules.${key}`]: 'VALIDATION_WHITELIST',
    });
  });

  it('refuses an unknown key inside a What it gives row', async () => {
    const rules = { ...desktopRules(), slabs: [{ prs_exceeds: 1, prs_nonsense: 1 }] };

    expect(await refusalsOf({ ...newBody(), rules })).toEqual({
      'rules.slabs.0.prs_nonsense': 'VALIDATION_WHITELIST',
    });
  });

  it.each<[string, unknown]>([
    ['lcb_id', 'not-a-uuid'],
    ['lcb_code', 'A'.repeat(21)],
    ['lcb_name', 'A'.repeat(151)],
    ['lcb_season', 'A'.repeat(61)],
    ['lcb_remarks', 'A'.repeat(501)],
    ['lcb_prefix', 'A'.repeat(11)],
    ['lcb_status', 'A'.repeat(11)],
    ['lcb_printing_cost', 'abc'],
    ['lcb_printing_cost', -1],
    ['lcb_amount_with_gst', 'maybe'],
    ['lcb_give_need_cust', 'maybe'],
    ['lcb_max_per_bill', 0],
    ['lcb_max_per_bill', 1.5],
    ['lcb_max_per_bill', 100],
    ['lcb_max_per_cust_day', -1],
    ['lcb_max_perc_of_bill', -1],
    ['lcb_valid_from', '31/01/2027'],
    ['lcb_valid_upto', 'soon'],
    ['lcb_give_from', '2027-13-01'],
    ['lcb_give_upto', 'soon'],
    ['lcb_validity_days', -1],
    ['lcb_validity_days', 3651],
    ['lcb_starts_after_days', 'two'],
    ['lcb_give_bill_above', -0.01],
    ['lcb_give_every', 'abc'],
    ['lcb_give_max_per_bill', 0],
    ['lcb_give_max_per_cust', -1],
  ])('refuses %s = %p', async (key, value) => {
    expect(Object.keys(await refusalsOf({ ...newBody(), [key]: value }))).toEqual([key]);
  });

  it.each<[string, unknown, string]>([
    ['slabs', 'none', 'rules.slabs'],
    ['slabs', [{ prs_exceeds: 'abc' }], 'rules.slabs.0.prs_exceeds'],
    ['items', [{ pri_kind: 'ITEM', pri_scope_id: 'x' }], 'rules.items.0.pri_scope_id'],
    ['parties', [{ prp_kind: 'AREA', prp_scope_id: 'x' }], 'rules.parties.0.prp_scope_id'],
    ['branches', [{ prb_branch_id: 'x' }], 'rules.branches.0.prb_branch_id'],
    ['prm_valid_from_time', 'noon', 'rules.prm_valid_from_time'],
    ['prm_max_uses_total', -1, 'rules.prm_max_uses_total'],
  ])('refuses rules.%s = %j', async (key, value, field) => {
    const rules = { ...desktopRules(), [key]: value };

    expect(Object.keys(await refusalsOf({ ...newBody(), rules }))).toEqual([field]);
  });
});
