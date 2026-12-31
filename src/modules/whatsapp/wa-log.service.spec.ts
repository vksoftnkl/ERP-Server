import { HttpException } from '@nestjs/common';
import type { WaLogQueryDto } from './dto/wa-log.dto';
import { costOf, grid222Params, totalsOf, WaLogService, type LogGroup } from './wa-log.service';
import { WaStore } from './wa-store.service';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const q = (over: Partial<WaLogQueryDto> = {}): WaLogQueryDto => ({ companyId: COMPANY, from: '2026-12-31', to: '2026-12-31', ...over });
const g = (status: string, rows: number, rate: string | null = '0.1150', gst: string | null = '18.00'): LogGroup => ({ status, rows, rate, gst });

function harness(opts: { rights?: string[]; liveBranch?: boolean; groups?: LogGroup[]; total?: number } = {}) {
  const rights = opts.rights ?? ['view', 'export'];
  const store = {
    prisma: { $queryRaw: jest.fn(async () => [{ ok: opts.liveBranch ?? true }]) },
    right: jest.fn(async (_menu: number, right: string) => {
      if (!rights.includes(right)) throw new HttpException({ errors: [{ code: `WA_RIGHT_${right.toUpperCase()}` }] }, 403);
    }),
    loginCompanyId: () => COMPANY,
    assertCompany: WaStore.prototype.assertCompany,
  };
  const grids = {
    loadCandidates: jest.fn(async () => [{ gridSql: 'grid' }]),
    extractTopLevelFromTableName: jest.fn(() => 'wa_message_log'),
    validateBaseSql: jest.fn(() => ({ isValid: true, normalizedSql: 'grid' })),
    bindGridParams: jest.fn(() => ({ sql: 'bound', params: ['a'] })),
    withSearch: jest.fn(async () => ({ sql: 'searched', params: ['a', 'word'] })),
    runPagedQuery: jest.fn(async () => ({ items: [{ wml_id: '1' }], total: opts.total ?? 1 })),
  };
  const pg = { queryReadOnly: jest.fn(async (_sql: string, _params: unknown[]) => ({ rows: opts.groups ?? [] })) };
  return { svc: new WaLogService(store as never, grids as never, pg as never), store, grids, pg };
}

async function refusal(p: Promise<unknown>) {
  const e = (await p.then(() => null, (x: unknown) => x)) as HttpException;
  expect(e).toBeInstanceOf(HttpException);
  const error = (e.getResponse() as { errors: { code: string; field: string; message: string }[] }).errors[0];
  return { status: e.getStatus(), error };
}

describe('costOf', () => {
  it('mixed rates and GST, rows without a rate or GST: only DELIVERED and READ, only the sums rounded', () => {
    // 4 x 0.115 + 3 x 0.8631 = 3.0493; GST 18 % = 0.548874; together 3.598174 (the picture's 3.60)
    expect(costOf([g('READ', 3), g('DELIVERED', 1), g('READ', 3, '0.8631')])).toEqual({ messages: 7, base: '3.05', gst: '0.55', total: '3.60' });
    expect(costOf([g('READ', 2, null), g('READ', 1, '1.0000', null), g('DELIVERED', 1, '2.0000', '5.00')])).toEqual({
      messages: 4,
      base: '3.00',
      gst: '0.10',
      total: '3.10',
    });
  });
  it('no float error: 1,000 rows at 0.0049 are 4.90, not 0', () => {
    expect(costOf([g('READ', 1000, '0.0049', '0.00')])).toMatchObject({ base: '4.90', total: '4.90' });
  });
  it('what did not reach the customer costs nothing', () => {
    expect(costOf(['SENDING', 'SENT', 'FAILED', 'SKIPPED'].map((s) => g(s, 5)))).toEqual({ messages: 0, base: '0.00', gst: '0.00', total: '0.00' });
  });
});

describe('totalsOf', () => {
  it('every status is there, also at 0', () => {
    expect(totalsOf([])).toEqual({
      messages: 0, reached: 0, onTheWay: 0, failed: 0, notSent: 0,
      byStatus: { SENDING: 0, SENT: 0, DELIVERED: 0, READ: 0, FAILED: 0, SKIPPED: 0 },
    });
  });
  it('adds the groups of one status', () => {
    expect(totalsOf([g('SENDING', 1), g('SENT', 1), g('DELIVERED', 2), g('READ', 2), g('READ', 3, '0.8631'), g('FAILED', 2), g('SKIPPED', 1)])).toEqual({
      messages: 12, reached: 7, onTheWay: 2, failed: 2, notSent: 1,
      byStatus: { SENDING: 1, SENT: 1, DELIVERED: 2, READ: 5, FAILED: 2, SKIPPED: 1 },
    });
  });
});

describe('WaLogService', () => {
  it('sends every token of grid 222, a filter left out as empty', () => {
    expect(grid222Params(q())).toEqual({
      p_company_id: COMPANY, p_branch_id: '', p_from: '2026-12-31', p_to: '2026-12-31', p_kind: '', p_status: '', p_party_id: '',
    });
    expect(grid222Params(q({ branchId: BRANCH.toUpperCase(), kind: 'ORDER', status: 'READ' }))).toMatchObject({ p_branch_id: BRANCH, p_kind: 'ORDER', p_status: 'READ' });
  });

  it('rows and totals run over the same searched SQL; newest first, with one order for equal times', async () => {
    const h = harness({ groups: [g('READ', 1)], total: 1201 });
    const r = await h.svc.list(q({ search: 'kumar', page: 3, limit: 500 }));
    expect(h.grids.withSearch).toHaveBeenCalledTimes(1);
    expect(h.grids.withSearch).toHaveBeenCalledWith(expect.objectContaining({ baseSql: 'bound', params: ['a'], search: 'kumar', gridId: 222n }));
    expect(h.grids.runPagedQuery).toHaveBeenCalledWith({
      baseSql: 'searched', params: ['a', 'word'], alias: 'g222', limit: 500, skip: 1000, sortBy: 'sort_key', sortDir: 'desc', tieBreakBy: 'wml_id',
    });
    const [sql, params] = h.pg.queryReadOnly.mock.calls[0];
    expect(sql).toContain('FROM (searched) AS g');
    expect(params).toEqual(['a', 'word']);
    expect(r).toMatchObject({ items: [{ wml_id: '1' }], meta: { page: 3, limit: 500, total: 1201 }, totals: { messages: 1 }, cost: { messages: 1 } });
  });

  it('page 1 and 100 rows when left out; the export takes 20,000 and says when there are more', async () => {
    const h = harness({ total: 20_001 });
    expect((await h.svc.list(q())).meta).toEqual({ page: 1, limit: 100, total: 20_001 });
    const r = await h.svc.export(q({ page: 4, limit: 7 }));
    expect(h.grids.runPagedQuery).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 20_000, skip: 0 }));
    expect(r).toMatchObject({ totalRows: 20_001, truncated: true });
    expect(await harness().svc.export(q())).toMatchObject({ totalRows: 1, truncated: false });
  });

  it('refuses in order: right, company, branch, dates; nothing is read', async () => {
    const other = q({ companyId: BRANCH, branchId: COMPANY, from: '2027-01-01' });
    for (const [h, run, code] of [
      [harness({ rights: [] }), 'list', 'WA_RIGHT_VIEW'],
      [harness({ rights: ['export'] }), 'export', 'WA_RIGHT_VIEW'],
      [harness({ rights: ['view'] }), 'export', 'WA_RIGHT_EXPORT'],
      [harness({ liveBranch: false }), 'list', 'AUTH_COMPANY_NOT_ALLOWED'],
      [harness({ liveBranch: false }), 'export', 'AUTH_COMPANY_NOT_ALLOWED'],
    ] as const) {
      const r = await refusal(h.svc[run](other));
      expect([r.status, r.error.code]).toEqual([403, code]);
      expect(h.store.prisma.$queryRaw).not.toHaveBeenCalled();
      expect(h.grids.loadCandidates).not.toHaveBeenCalled();
    }
    const branch = await refusal(harness({ liveBranch: false }).svc.list(q({ branchId: BRANCH, from: '2027-01-01' })));
    expect(branch).toMatchObject({ status: 403, error: { code: 'AUTH_BRANCH_NOT_ALLOWED', field: 'branchId' } });
    const dates = await refusal(harness().svc.list(q({ branchId: BRANCH, from: '2027-01-01' })));
    expect(dates).toMatchObject({ status: 400, error: { code: 'WA_LOG_DATES', field: 'from' } });
  });

  it('the refusal of another company or branch names no id', async () => {
    const company = await refusal(harness().svc.list(q({ companyId: BRANCH })));
    const branch = await refusal(harness({ liveBranch: false }).svc.list(q({ branchId: BRANCH })));
    for (const r of [company, branch]) {
      expect(JSON.stringify(r.error)).not.toContain(BRANCH);
      expect(JSON.stringify(r.error)).not.toContain(COMPANY);
    }
  });
});
