import { HttpException } from '@nestjs/common';
import { BugLogService, grid235Params } from './bug-log.service';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const OTHER = '019c8ea6-0000-7000-8000-000000000001';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const USER = '019e441b-6e48-7918-b246-b857ffb35db1';
const ROW_ID = '019f0000-0000-7000-8000-0000000000aa';

type Rights = Partial<Record<'view' | 'create' | 'edit' | 'export', boolean>>;

function setup(
  opts: { rights?: Rights; role?: 'SITE' | 'LIVE' | 'NONE'; company?: string | null; kind?: string; closed?: boolean; runs?: unknown[]; alive?: boolean } = {},
) {
  const rights = opts.rights ?? { view: true, create: true, edit: true, export: true };
  const bugRow = {
    bl_id: ROW_ID,
    bl_source: 'pc/ERP',
    bl_company_id: COMPANY,
    bl_branch_id: null,
    bl_kind: opts.kind ?? 'ERROR',
    bl_severity: 'BUG',
    bl_code: 'INTERNAL_ERROR',
    bl_message: 'boom',
    bl_menu_id: null,
    bl_route: 'POST x',
    bl_doc_type: null,
    bl_doc_id: null,
    bl_doc_acc_year: null,
    bl_doc_no: null,
    bl_user_id: USER,
    bl_device_id: null,
    bl_app_version: null,
    bl_details: { stack: 'x' },
    bl_first_seen_on: new Date('2026-12-13T08:00:00Z'),
    bl_last_seen_on: new Date('2026-12-13T08:10:00Z'),
    bl_times_seen: 3,
    bl_closed_on: opts.closed ? new Date('2026-12-13T09:00:00Z') : null as Date | null,
    bl_closed_by: null as string | null,
    bl_close_note: null as string | null,
    branch_name: null,
    user_name: 'VKPOS',
    closed_by_name: null,
  };
  const updates: unknown[] = [];
  const prisma = {
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('user_menus')) {
        return [{ um_can_view: !!rights.view, um_can_create: !!rights.create, um_can_edit: !!rights.edit, um_can_export: !!rights.export }];
      }
      if (sql.includes('branch_master') && sql.includes('EXISTS')) return [{ ok: true }];
      if (sql.includes('audit.bug_log')) return [bugRow];
      if (sql.includes('bug_check_run')) return opts.runs ?? [];
      throw new Error(`unexpected sql ${sql}`);
    }),
    bugLog: {
      updateMany: jest.fn(async (args: { data: { blClosedOn: Date; blClosedBy: string; blCloseNote: string | null } }) => {
        updates.push(args);
        bugRow.bl_closed_on = args.data.blClosedOn;
        bugRow.bl_closed_by = args.data.blClosedBy;
        bugRow.bl_close_note = args.data.blCloseNote;
        return { count: 1 };
      }),
    },
  };
  const grids = {
    loadCandidates: jest.fn(async () => [{ gridSql: 'SELECT 1 AS bl_id FROM audit.bug_log' }]),
    validateBaseSql: jest.fn(() => ({ isValid: true, normalizedSql: 'SELECT g.* FROM audit.bug_log g' })),
    extractTopLevelFromTableName: jest.fn(() => 'audit.bug_log'),
    bindGridParams: jest.fn((sql: string, prm: Record<string, string>) => ({ sql, params: Object.values(prm) })),
    runPagedQuery: jest.fn(async () => ({ items: [{ bl_id: ROW_ID }], total: 1 })),
    loadGridColumns: jest.fn(async () => [
      { grid_column_sql_field_name: 'code', grid_column_name: 'Code', grid_column_visibility: true, grid_column_position: 2, grid_column_width: 60, grid_column_alignment: 'Left', grid_column_data_type: 'Text' },
      { grid_column_sql_field_name: 'found_on', grid_column_name: 'Found on', grid_column_visibility: true, grid_column_position: 1, grid_column_width: 120, grid_column_alignment: 'Left', grid_column_data_type: 'Text' },
      { grid_column_sql_field_name: 'bl_id', grid_column_name: 'Id', grid_column_visibility: false, grid_column_position: 0 },
    ]),
  };
  const pg = { queryReadOnly: jest.fn(async () => ({ rows: [{ rows: 1, open: 1, fixed: 0, errors: 1, checks: 0, broken: 0 }] })) };
  const context = { getUserId: () => USER, getCompanyId: () => (opts.company === undefined ? COMPANY : opts.company) };
  const runner = {
    start: jest.fn(async () => ({ bcrId: 'run-1' })),
    pulseOf: jest.fn(async (run: { bcrStartedOn: Date }) => ({ alive: opts.alive ?? true, heartbeat: new Date(run.bcrStartedOn.getTime() + 5_000) })),
  };
  const scheduler = { enabled: true, nextNightly: () => new Date('2026-12-13T20:30:00Z') };
  const role = opts.role ?? 'SITE';
  const config = {
    get: (key: string) =>
      key === 'SERVER_ROLE' ? (role === 'NONE' ? undefined : role) : key === 'server.role' ? (role === 'LIVE' ? 'LIVE' : 'SITE') : undefined,
  };
  const service = new BugLogService(prisma as never, pg as never, grids as never, context as never, runner as never, scheduler as never, config as never);
  return { service, prisma, grids, pg, runner, updates, bugRow };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const body = (error as HttpException).getResponse() as { errors: { code: string }[] };
    return `${(error as HttpException).getStatus()} ${body.errors[0].code}`;
  }
  return 'no refusal';
}

describe('BugLogService — rights (menu 311, BUG_RIGHT_*)', () => {
  const q = { companyId: COMPANY };
  it('VIEW guards the list, a row, the runs', async () => {
    const { service } = setup({ rights: {} });
    expect(await codeOf(service.list(q))).toBe('403 BUG_RIGHT_VIEW');
    expect(await codeOf(service.get(ROW_ID))).toBe('403 BUG_RIGHT_VIEW');
    expect(await codeOf(service.lastRun())).toBe('403 BUG_RIGHT_VIEW');
    expect(await codeOf(service.getRun(ROW_ID))).toBe('403 BUG_RIGHT_VIEW');
  });
  it('EXPORT (with VIEW) guards the export, CREATE the run, EDIT Mark fixed', async () => {
    const { service, runner } = setup({ rights: { view: true } });
    expect(await codeOf(service.export(q))).toBe('403 BUG_RIGHT_EXPORT');
    expect(await codeOf(service.startRun())).toBe('403 BUG_RIGHT_CREATE');
    expect(await codeOf(service.close(ROW_ID, {}))).toBe('403 BUG_RIGHT_EDIT');
    expect(runner.start).not.toHaveBeenCalled();
  });
});

describe('BugLogService — scope', () => {
  it('lists only the working company, and a live branch of it', async () => {
    expect(await codeOf(setup().service.list({ companyId: OTHER }))).toBe('403 AUTH_COMPANY_NOT_ALLOWED');
    expect(await codeOf(setup({ company: null }).service.list({ companyId: COMPANY }))).toBe('403 AUTH_COMPANY_NOT_ALLOWED');
  });

  it('binds every grid 235 token, empty = all', () => {
    expect(grid235Params({ companyId: COMPANY.toUpperCase(), kind: 'ERROR' })).toEqual({
      icompany_id: COMPANY,
      ibranch_id: '',
      ifrom_date: '',
      ito_date: '',
      ikind: 'ERROR',
      istatus: '',
      isearch: '',
    });
  });

  it('escapes LIKE wildcards in search: % and _ are literal (list and export bind the same params)', async () => {
    expect(grid235Params({ companyId: COMPANY, search: '%_' }).isearch).toBe('\\%\\_');
    expect(grid235Params({ companyId: COMPANY, search: 'C:\\tmp 5%' }).isearch).toBe('C:\\\\tmp 5\\%');
    const { service, grids } = setup();
    await service.list({ companyId: COMPANY, search: '%' });
    await service.export({ companyId: COMPANY, search: '_' });
    const bound = grids.bindGridParams.mock.calls.map((call) => (call[1] as Record<string, string>).isearch);
    expect(bound).toEqual(['\\%', '\\_']);
  });

  it('answers items, meta and counts; the export answers the visible columns in order', async () => {
    const { service } = setup();
    const list = await service.list({ companyId: COMPANY, branchId: BRANCH, page: 1, limit: 50 });
    expect(Object.keys(list)).toEqual(['items', 'meta', 'counts']);
    expect(list.meta).toEqual({ page: 1, limit: 50, total: 1 });
    expect(list.counts).toEqual({ rows: 1, open: 1, fixed: 0, errors: 1, checks: 0, broken: 0 });
    const out = await service.export({ companyId: COMPANY });
    expect(out.columns.map((c) => c.field)).toEqual(['found_on', 'code']);
  });

  it('the export adds Status, Fixed on, Fixed by, Fix note after Seen (hidden in the grid)', async () => {
    const { service, grids } = setup();
    const col = (position: number, field: string, name: string, visible: boolean, width: number) => ({
      grid_column_sql_field_name: field, grid_column_name: name, grid_column_visibility: visible, grid_column_position: position,
      grid_column_width: width, grid_column_alignment: 'Left', grid_column_data_type: 'Text',
    });
    grids.loadGridColumns.mockResolvedValueOnce([
      col(1, 'found_on', 'Found on', true, 12), col(5, 'message', 'Message', true, 38), col(8, 'times_seen', 'Seen', true, 4),
      col(9, 'last_seen_on', 'Last seen', false, 0), col(10, 'severity', 'Severity', false, 0),
      col(11, 'status_text', 'Status', false, 0), col(12, 'closed_on', 'Fixed on', false, 0),
      col(13, 'closed_by_name', 'Fixed by', false, 0), col(14, 'close_note', 'Fix note', false, 0),
      col(25, 'bl_id', 'Bug id', false, 0),
    ] as never);
    const out = await service.export({ companyId: COMPANY });
    expect(out.columns.map((c) => [c.header, c.width])).toEqual([
      ['Found on', 12], ['Message', 38], ['Seen', 4], ['Status', 7], ['Fixed on', 12], ['Fixed by', 8], ['Fix note', 24],
    ]);
    expect(out).toMatchObject({ totalRows: 1, truncated: false });
  });
});

describe('BugLogService — Mark fixed and Run checks now', () => {
  it('closes an ERROR row with who and the note', async () => {
    const { service, updates } = setup();
    const row = await service.close(ROW_ID, { note: '  fixed in 6b4e8bb5 ' });
    expect(updates).toHaveLength(1);
    expect(row).toMatchObject({ status: 'CLOSED', closedBy: USER, closeNote: 'fixed in 6b4e8bb5', kind: 'ERROR', timesSeen: 3 });
    expect(row.closedOnText).toMatch(/^\d{2}-\d{2}-\d{4} \d{2}:\d{2} [AP]M$/);
  });

  it('answers a row already closed as it is', async () => {
    const { service, updates } = setup({ closed: true });
    expect((await service.close(ROW_ID, {})).status).toBe('CLOSED');
    expect(updates).toHaveLength(0);
  });

  it('refuses a CHECK row (422 BUG_CLOSE_NOT_ERROR) and anything on LIVE or with no SERVER_ROLE (422 BUG_LIVE_READ_ONLY)', async () => {
    expect(await codeOf(setup({ kind: 'CHECK' }).service.close(ROW_ID, {}))).toBe('422 BUG_CLOSE_NOT_ERROR');
    expect(await codeOf(setup({ role: 'LIVE' }).service.close(ROW_ID, {}))).toBe('422 BUG_LIVE_READ_ONLY');
    expect(await codeOf(setup({ role: 'LIVE' }).service.startRun())).toBe('422 BUG_LIVE_READ_ONLY');
    expect(await codeOf(setup({ role: 'NONE' }).service.close(ROW_ID, {}))).toBe('422 BUG_LIVE_READ_ONLY');
    const none = setup({ role: 'NONE' });
    expect(await codeOf(none.service.startRun())).toBe('422 BUG_LIVE_READ_ONLY');
    expect(none.runner.start).not.toHaveBeenCalled();
    // The detail says which (wording variant role=LIVE / role=NONE).
    try {
      await setup({ role: 'NONE' }).service.startRun();
    } catch (error) {
      const detail = ((error as HttpException).getResponse() as { errors: Record<string, unknown>[] }).errors[0];
      expect(detail).toMatchObject({ field: 'request', role: 'NONE', params: { role: 'NONE' } });
      expect(String(detail.message)).toContain('SERVER_ROLE=SITE is not set');
    }
  });

  it('answers a RUNNING run whose server stopped as FAILED "Server stopped" (review F6)', async () => {
    const started = new Date('2026-12-13T08:00:00Z');
    const runRow = {
      bcr_id: 'run-9', bcr_trigger: 'MANUAL', bcr_user_id: null, user_name: null, bcr_since: started, bcr_started_on: started,
      bcr_ended_on: null, bcr_status: 'RUNNING', bcr_rules_total: 26, bcr_rules_done: 12, bcr_rules_broken: 0,
      bcr_hits_new: 0, bcr_hits_closed: 0, bcr_error: null,
    };
    const live = await setup({ runs: [runRow], alive: true }).service.lastRun();
    expect(live).toMatchObject({ running: true, run: { status: 'RUNNING', endedOn: null, error: null } });
    const dead = setup({ runs: [runRow], alive: false });
    const last = await dead.service.lastRun();
    expect(last).toMatchObject({
      running: false,
      run: { status: 'FAILED', rulesDone: 12, endedOn: '2026-12-13T08:00:05.000Z', error: expect.stringMatching(/^Server stopped/) },
    });
    expect(await dead.service.getRun('run-9')).toMatchObject({ status: 'FAILED' });
  });

  it('a run that is not there is 404 BUG_NOT_FOUND', async () => {
    expect(await codeOf(setup().service.getRun(ROW_ID))).toBe('404 BUG_NOT_FOUND');
  });

  it('the Last run strip with no run yet', async () => {
    const last = await setup().service.lastRun();
    expect(last).toEqual({
      run: null,
      running: false,
      scheduled: true,
      nextRunOn: '2026-12-13T20:30:00.000Z',
      nextRunOnText: '14-12-2026 02:00 AM',
      serverRole: 'SITE',
      captureOn: true,
    });
    expect(await setup({ role: 'NONE' }).service.lastRun()).toMatchObject({ serverRole: 'NONE', captureOn: false });
    expect(await setup({ role: 'LIVE' }).service.lastRun()).toMatchObject({ serverRole: 'LIVE', captureOn: false });
  });
});
