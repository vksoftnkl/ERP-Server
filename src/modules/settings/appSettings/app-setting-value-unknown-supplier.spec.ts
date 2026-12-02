import { HttpException } from '@nestjs/common';
import { AppSettingDef, AppSettingValue } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AppSettingValueService } from './app-setting-value.service';
import { AppSettingDataType, AppSettingScope } from './types/app-settings-api.types';
import { AppSettingsErrorCode } from './types/app-settings-error-codes';

// Pending GRNs plan v3 §4.3 S-A — purchase.grn_unknown_supplier_id ("SUPPLIER NOT KNOWN")
const KEY = 'purchase.grn_unknown_supplier_id';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46f201';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46f202';
const ASV_ID = '019c6f6c-be87-7a11-8905-36092c46f205';
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const PH2 = '01a2aaaa-0000-7000-8000-000000000009';
const STAMP = new Date('2026-12-02T04:30:00.000Z');
const queryRawOf = (p: { $queryRaw: jest.Mock }) => p.$queryRaw;
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

const def = (): AppSettingDef => ({
  asdId: 'd', asdKey: KEY, asdModule: 'PURCHASE', asdGroup: 'Entry', asdDataType: AppSettingDataType.UUID, asdDefaultValue: null, asdAllowedValues: null,
  asdMinValue: null, asdMaxValue: null, asdMaxScope: AppSettingScope.COMPANY, asdLabel: 'Supplier not known (GRN)', asdDescription: null, asdSortOrder: 1,
  asdIsActive: true, asdNeedsRelogin: false, asdIsDeleted: false, asdSyncDate: null, asdCreatedOn: STAMP, asdCreatedBy: USER_ID, asdModifiedOn: null, asdModifiedBy: null,
} as AppSettingDef);
const row = (o: Partial<AppSettingValue> = {}): AppSettingValue => ({
  asvId: ASV_ID, asvSettingKey: KEY, asvScope: AppSettingScope.COMPANY, asvCompanyId: COMPANY_ID, asvBranchId: null, asvDeviceId: null, asvUserId: null,
  asvValue: PH, asvRemarks: null, asvIsDeleted: false, asvSyncDate: null, asvCreatedOn: STAMP, asvCreatedBy: USER_ID, asvModifiedOn: null, asvModifiedBy: null, ...o,
});

/** $queryRaw routed: the supplier check, the effective value now, the GRNs under it, the catalog default. */
function setup(o: { supplier?: { name: string; ok: boolean } | null; current?: string | null; inUse?: number; existing?: AppSettingValue | null;
                   history?: Record<string, number> }) {
  const queryRaw = jest.fn((a: unknown) => {
    const t = sqlText(a);
    if (t.includes('served AS')) {
      const h = o.history ?? {};
      return Promise.resolve([{ name: 'ZT-SUP-98', ...Object.fromEntries(['po', 'grn', 'pi', 'pr', 'psr', 'psh', 'av', 'op', 'svi', 'lot', 'psi', 'item', 'pdc'].map((k) => [k, BigInt(h[k] ?? 0)])) }]);
    }
    if (t.includes('LEFT JOIN purchase.suppliers s')) return Promise.resolve(o.supplier === null ? [{ name: null, ok: null }] : [o.supplier ?? { name: 'ZT SUPPLIER NOT KNOWN', ok: true }]);
    if (t.includes('fn_app_settings_effective')) return Promise.resolve(o.current ? [{ value: o.current }] : []);
    if (t.includes('FROM purchase.pur_grn g')) return Promise.resolve([{ n: BigInt(o.inUse ?? 0), name: 'ZT SUPPLIER NOT KNOWN' }]);
    if (t.includes('FROM public.app_setting_def')) return Promise.resolve([{ value: null }]);
    return Promise.resolve([]);
  });
  const prisma = {
    appSettingValue: {
      findFirst: jest.fn().mockResolvedValue(o.existing ?? null),
      create: jest.fn(async ({ data }: { data: Partial<AppSettingValue> }) => row(data)),
      update: jest.fn(async ({ data }: { data: Partial<AppSettingValue> }) => row(data)),
    },
    appSettingDef: { findFirst: jest.fn().mockResolvedValue(def()) },
    company: { findFirst: jest.fn().mockResolvedValue({ compId: COMPANY_ID }) },
    $queryRaw: queryRaw,
    $transaction: jest.fn() as jest.Mock,
  };
  prisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prisma));
  const service = new AppSettingValueService(prisma as unknown as PrismaService, { logEntityChange: jest.fn() } as never,
    { getUserId: () => USER_ID, getBranchId: () => null } as never);
  return { service, prisma, queryRaw };
}
const refusal = async (p: Promise<unknown>) => {
  const e = await p.then(() => { throw new Error('expected a refusal'); }, (x: unknown) => x);
  if (!(e instanceof HttpException)) throw e;
  return { status: e.getStatus(), body: e.getResponse() };
};
const company = (asvValue: string | null) => ({ asvSettingKey: KEY, asvScope: AppSettingScope.COMPANY, asvCompanyId: COMPANY_ID, asvValue });

describe('App Settings — purchase.grn_unknown_supplier_id (S-A)', () => {
  it('takes an active shared supplier (nothing under the old placeholder)', async () => {
    const { service } = setup({});
    await expect(service.save([company(PH)])).resolves.toHaveLength(1);
  });

  it.each([
    ['a company\'s supplier / inactive / deleted', { name: 'ZT-PUR Supplier', ok: false }, 'ZT-PUR Supplier'],
    ['no such supplier', null, PH],
  ])('%s → 422 APP_SETTING_UNKNOWN_SUPPLIER_INVALID, params.supplier', async (_n, supplier, name) => {
    const { service } = setup({ supplier });
    expect(await refusal(service.save([company(PH)]))).toMatchObject({
      status: 422, body: { errors: [{ field: 'data[0].asvValue', code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_INVALID, params: { supplier: name } }] },
    });
  });

  it('a change while POSTED GRNs are still under the current one → 409 APP_SETTING_UNKNOWN_SUPPLIER_IN_USE, params.count / name', async () => {
    const { service, prisma } = setup({ current: PH, inUse: 3 });
    expect(await refusal(service.save([company(PH2)]))).toMatchObject({
      status: 409, body: { errors: [{ field: 'data[0].asvValue', code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_IN_USE, params: { count: 3, name: 'ZT SUPPLIER NOT KNOWN' } }] },
    });
    expect(prisma.appSettingValue.create).not.toHaveBeenCalled();
    // review N6: DRAFT GRNs under it count too
    expect(sqlText(queryRawOf(prisma).mock.calls.find((c) => sqlText(c[0]).includes('FROM purchase.pur_grn g'))![0])).toContain("grn_status IN ('POSTED', 'DRAFT')");
  });

  it('a clear (blank) while in use → the same 409; an edit of the row reads the row\'s own value', async () => {
    const { service, queryRaw } = setup({ inUse: 1, existing: row({ asvValue: PH }) });
    expect(await refusal(service.save([{ asvId: ASV_ID, asvValue: null }]))).toMatchObject({ status: 409 });
    expect(queryRaw.mock.calls.some((c) => sqlText(c[0]).includes('fn_app_settings_effective'))).toBe(false);
  });

  it('saving the same placeholder again, or nothing under the old one: no 409', async () => {
    const same = setup({ current: PH, inUse: 5 });
    await expect(same.service.save([company(PH.toUpperCase())])).resolves.toHaveLength(1);
    const free = setup({ current: PH, inUse: 0 });
    await expect(free.service.save([company(PH2)])).resolves.toHaveLength(1);
  });

  it('a reset (delete) while in use → 409 on asvId; another key is never asked', async () => {
    const { service } = setup({ inUse: 2, existing: row() });
    expect(await refusal(service.softDelete(ASV_ID))).toMatchObject({ status: 409, body: { errors: [{ field: 'asvId', code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_IN_USE }] } });
    const other = setup({ inUse: 2, existing: row({ asvSettingKey: 'purchase.default_entry', asvValue: 'GRN' }) });
    await expect(other.service.softDelete(ASV_ID)).resolves.toMatchObject({ deleted: true });
    expect(other.queryRaw).not.toHaveBeenCalled();
  });

  it('S1: a supplier with history → 422 APP_SETTING_UNKNOWN_SUPPLIER_HAS_HISTORY, params.name / params.what (the first kind found)', async () => {
    const { service, prisma } = setup({ history: { grn: 0, pi: 2, av: 7 } });
    expect(await refusal(service.save([company(PH)]))).toMatchObject({
      status: 422, body: { errors: [{ field: 'data[0].asvValue', code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_HAS_HISTORY, params: { name: 'ZT-SUP-98', what: '2 purchase bills' } }] },
    });
    expect(prisma.appSettingValue.create).not.toHaveBeenCalled();
    const one = setup({ history: { op: 1 } });
    expect(await refusal(one.service.save([company(PH)]))).toMatchObject({ body: { errors: [{ params: { what: '1 opening balance' } }] } });
  });

  it('S1: re-saving the value in force is not asked; the query leaves out the companies it already serves', async () => {
    const same = setup({ current: PH, history: { pi: 3 } });
    await expect(same.service.save([company(PH)])).resolves.toHaveLength(1);
    expect(same.queryRaw.mock.calls.some((c) => sqlText(c[0]).includes('served AS'))).toBe(false);
    const fresh = setup({ history: {} });
    await fresh.service.save([company(PH)]);
    const q = sqlText(fresh.queryRaw.mock.calls.find((c) => sqlText(c[0]).includes('served AS'))![0]);
    expect(q).toContain('NOT IN (SELECT comp_id FROM served)');
    expect(q).toMatch(/pi_status <> 'CANCELLED'/);
  });

  it('N-c: stock lines / lots, supplier–item rows, items naming it, live post-dated cheques count too', async () => {
    for (const [k, what] of [['svi', '3 stock voucher lines'], ['lot', '1 stock lot'], ['psi', '2 supplier–item rows'], ['item', '1 item (as its supplier)'], ['pdc', '4 post-dated cheques']] as const) {
      const n = Number(what.split(' ')[0]);
      const { service, queryRaw } = setup({ history: { [k]: n } });
      expect(await refusal(service.save([company(PH)]))).toMatchObject({ status: 422, body: { errors: [{ code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_HAS_HISTORY, params: { what } }] } });
      const q = sqlText(queryRaw.mock.calls.find((c) => sqlText(c[0]).includes('served AS'))![0]);
      expect(q).toMatch(/svh_status <> 'CANCELLED'[\s\S]*slt_supplier_id[\s\S]*psi_supplier_id[\s\S]*item_supplier_id[\s\S]*apd_status <> 'CANCELLED'/);
    }
  });
});

