import { BadRequestException } from '@nestjs/common';
import { ConfiguredGridSqlController } from './configured-grid-sql.controller';
import { ConfiguredGridSqlService } from './configured-grid-sql.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RequestContextService } from '../request-context/request-context.service';

const CALLER_ID = '11111111-1111-4111-8111-111111111111';

describe('ConfiguredGridSqlController', () => {
  let controller: ConfiguredGridSqlController;
  let service: {
    loadGridColumns: jest.Mock;
    loadCandidates: jest.Mock;
    extractTopLevelFromTableName: jest.Mock;
    validateBaseSql: jest.Mock;
    bindGridParams: jest.Mock;
    runPagedQuery: jest.Mock;
    findUnboundParamTokens: jest.Mock;
  };
  let prisma: { userMaster: { findFirst: jest.Mock } };
  let requestContext: { getUserId: jest.Mock };

  beforeEach(() => {
    service = {
      loadGridColumns: jest.fn(),
      loadCandidates: jest.fn(),
      extractTopLevelFromTableName: jest.fn(),
      validateBaseSql: jest.fn(),
      bindGridParams: jest.fn(),
      runPagedQuery: jest.fn(),
      findUnboundParamTokens: jest.fn().mockReturnValue([]),
    };

    prisma = { userMaster: { findFirst: jest.fn().mockResolvedValue({ usrType: 'ADMIN' }) } };
    requestContext = { getUserId: jest.fn().mockReturnValue(CALLER_ID) };
    controller = new ConfiguredGridSqlController(
      service as unknown as ConfiguredGridSqlService,
      prisma as unknown as PrismaService,
      requestContext as unknown as RequestContextService,
    );
  });

  it('fetches grid columns using only grid id', async () => {
    const columns = [
      {
        grid_column_id: '10',
        grid_column_number: 1,
        grid_column_name: 'unit_name',
        grid_column_width: 180,
        grid_column_position: 1,
        grid_column_alignment: 'left',
        grid_column_visibility: true,
        grid_column_filter: true,
        grid_column_condition: null,
        grid_column_condition_color: null,
        grid_column_group: false,
        grid_column_total: false,
        grid_column_data_type: 'text',
        grid_column_color: null,
        grid_column_notes: null,
        grid_column_px: '180px',
        grid_column_sql_field_name: 'unit_name',
      },
    ];

    service.loadGridColumns.mockResolvedValue(columns);

    await expect(controller.columns({ grid_id: '42' })).resolves.toEqual({
      success: true,
      message: 'Grid columns fetched successfully',
      data: columns,
    });
    expect(service.loadGridColumns).toHaveBeenCalledWith(42n);
  });

  it('reports an unbound parameter token as a bad request naming the missing grid_param key', async () => {
    // Grid 84: its SQL scopes on `sq_company_id = 'icompany_id'::uuid`, and this request sends no
    // grid_param, so the token reaches Postgres as a literal and the cast fails (SQLSTATE 22P02).
    const baseSql =
      "SELECT sq_id FROM sales.sale_quotation WHERE sq_company_id = 'icompany_id'::uuid";
    service.loadCandidates.mockResolvedValue([{ gridId: 84n, gridSql: baseSql }]);
    service.extractTopLevelFromTableName.mockReturnValue('sale_quotation');
    service.validateBaseSql.mockReturnValue({ isValid: true, normalizedSql: baseSql });
    service.findUnboundParamTokens.mockReturnValue(['icompany_id']);
    service.runPagedQuery.mockRejectedValue(
      Object.assign(new Error('invalid input syntax for type uuid: "icompany_id"'), {
        code: '22P02',
      }),
    );

    const message =
      'Grid 84 configured SQL failed: invalid input syntax for type uuid: "icompany_id".' +
      ' Pass a value for icompany_id in grid_param.';
    const failure = controller.run({ grid_id: '84', page: 1, limit: 15 });
    await expect(failure).rejects.toThrow(new BadRequestException(message));
    // Notes 119: the house body, coded — the unbound token is the request's omission.
    await expect(failure).rejects.toMatchObject({
      response: {
        success: false,
        message,
        errors: [{ field: 'grid_param', code: 'GRID_RUN_PARAM_MISSING', message }],
      },
    });
    expect(service.findUnboundParamTokens).toHaveBeenCalledWith(baseSql);
  });

  it('does not run grid 235 (Bug Log): 404 GRID_RUN_GRID_NOT_FOUND before its SQL is read (review F11)', async () => {
    const failure = controller.run({ grid_id: '235', page: 1, limit: 15, grid_param: '{"icompany_id":"x"}' });
    await expect(failure).rejects.toMatchObject({
      status: 404,
      response: {
        success: false,
        message: 'Grid with id 235 not found',
        errors: [{ field: 'grid_id', code: 'GRID_RUN_GRID_NOT_FOUND', message: expect.stringContaining('/bug-log') }],
      },
    });
    expect(service.loadCandidates).not.toHaveBeenCalled();
    expect(service.runPagedQuery).not.toHaveBeenCalled();
  });

  it('does not run grid 222 (WhatsApp Log) either: its route is GET /whatsapp/log with menu 309 rights', async () => {
    const failure = controller.run({ grid_id: '222', page: 1, limit: 15, grid_param: '{"p_company_id":"x"}' });
    await expect(failure).rejects.toMatchObject({
      status: 404,
      response: {
        message: 'Grid with id 222 not found',
        errors: [{ field: 'grid_id', code: 'GRID_RUN_GRID_NOT_FOUND', message: expect.stringContaining('/whatsapp/log') }],
      },
    });
    expect(service.loadCandidates).not.toHaveBeenCalled();
  });

  it('rethrows a failure that is neither a data nor an access-rule error', async () => {
    const baseSql = 'SELECT sq_id FROM sales.sale_quotation';
    service.loadCandidates.mockResolvedValue([{ gridId: 84n, gridSql: baseSql }]);
    service.extractTopLevelFromTableName.mockReturnValue('sale_quotation');
    service.validateBaseSql.mockReturnValue({ isValid: true, normalizedSql: baseSql });
    const connectionError = Object.assign(new Error('connection terminated'), { code: '08006' });
    service.runPagedQuery.mockRejectedValue(connectionError);

    await expect(controller.run({ grid_id: '84', page: 1, limit: 15 })).rejects.toBe(
      connectionError,
    );
  });

  describe('grid 62 (Users & Rights list): users by the caller role (owner 21-12)', () => {
    const usersSql = 'SELECT usr_id, usr_login_name, usr_type FROM public.user_master';
    beforeEach(() => {
      service.loadCandidates.mockResolvedValue([{ gridId: 62n, gridSql: usersSql }]);
      service.extractTopLevelFromTableName.mockReturnValue('user_master');
      service.validateBaseSql.mockReturnValue({ isValid: true, normalizedSql: usersSql });
      service.runPagedQuery.mockResolvedValue({ items: [], total: 0 });
    });

    it('hides SUPER ADMIN users from an ADMIN caller, read from user_master (not the token)', async () => {
      await controller.run({ grid_id: '62', page: 1, limit: 15 });
      expect(prisma.userMaster.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ usrId: CALLER_ID }) }),
      );
      const options = service.runPagedQuery.mock.calls[0][0] as { scopeWhere?: string };
      expect(options.scopeWhere).toBe(
        `"usr_id"::text NOT IN (SELECT su.usr_id::text FROM public.user_master su WHERE su.usr_type IN ('SUPER ADMIN'))`,
      );
    });

    it('hides SUPER ADMIN and ADMIN users from any other role', async () => {
      prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'CASHIER' });
      await controller.run({ grid_id: '62', page: 1, limit: 15 });
      const options = service.runPagedQuery.mock.calls[0][0] as { scopeWhere?: string };
      expect(options.scopeWhere).toContain(`usr_type IN ('SUPER ADMIN', 'ADMIN')`);
    });

    it('hides SUPER ADMIN and ADMIN users from a caller with no user id too', async () => {
      requestContext.getUserId.mockReturnValue(null);
      await controller.run({ grid_id: '62', page: 1, limit: 15 });
      const options = service.runPagedQuery.mock.calls[0][0] as { scopeWhere?: string };
      expect(options.scopeWhere).toContain(`usr_type IN ('SUPER ADMIN', 'ADMIN')`);
    });

    it('shows every user to a SUPER ADMIN caller', async () => {
      prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'SUPER ADMIN' });
      await controller.run({ grid_id: '62', page: 1, limit: 15 });
      const options = service.runPagedQuery.mock.calls[0][0] as { scopeWhere?: string };
      expect(options.scopeWhere).toBeUndefined();
    });

    it('leaves other grids alone (no caller lookup)', async () => {
      service.loadCandidates.mockResolvedValue([{ gridId: 84n, gridSql: usersSql }]);
      await controller.run({ grid_id: '84', page: 1, limit: 15 });
      expect(prisma.userMaster.findFirst).not.toHaveBeenCalled();
      const options = service.runPagedQuery.mock.calls[0][0] as { scopeWhere?: string };
      expect(options.scopeWhere).toBeUndefined();
    });
  });
});
