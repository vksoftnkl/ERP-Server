import { Logger } from '@nestjs/common';
import { PrintTemplateDataset } from '@prisma/client';
import { PgService } from 'src/database/pg/pg.service';
import { RenderContext } from '../types/print-render-api.types';
import { PrintRenderErrorCode } from '../types/print-render-error-codes';
import { DatasetRunError, DatasetRunnerService } from './dataset-runner.service';
import { labelBindValues } from './label-sql-binds';
import { PrintDataProviderRegistry } from './print-data-provider.registry';

/**
 * Owner 19-12: the label path's line binds (:item_id, :unit_id, :lot_id,
 * :batch_no, :labels) are bindable only when the label path hands them over;
 * every other render still refuses a name nothing supplies.
 */

const CONTEXT: RenderContext = {
  companyId: '019c6f6c-be87-7a11-8905-36092c46e301',
  branchId: '019c6f6c-be87-7a11-8905-36092c46e302',
  accYear: '2026-2027',
  docId: null,
  userId: null,
  deviceId: null,
};

const LABEL_SQL =
  'SELECT i.item_name_en FROM inventory.item_master i ' +
  'WHERE i.item_id = COALESCE(CAST(:item_id AS uuid), i.item_id) AND i.item_code = :code ' +
  'AND CAST(:unit_id AS uuid) IS NOT DISTINCT FROM CAST(:unit_id AS uuid) ' +
  'AND CAST(:lot_id AS uuid) IS NOT DISTINCT FROM CAST(:lot_id AS uuid) ' +
  'AND CAST(:batch_no AS text) IS NOT DISTINCT FROM CAST(:batch_no AS text) ' +
  'AND CAST(:labels AS integer) IS NOT DISTINCT FROM CAST(:labels AS integer) ' +
  'AND i.item_company_id = :company_id';

const dataset = {
  ptdId: 'ptd-label',
  ptdVersionId: 'ptv-1',
  ptdRole: 'DETAIL',
  ptdDatasetNo: 1,
  ptdSortOrder: 1,
  ptdName: 'label',
  ptdLabel: null,
  ptdSourceKind: 'SQL',
  ptdProviderCode: null,
  ptdSql: LABEL_SQL,
  ptdSqlNorm: null,
  ptdParentNo: null,
  ptdLinkFields: null,
  ptdRowLimit: 500,
  ptdTimeoutMs: 15000,
  ptdRemarks: null,
  ptdIsDeleted: false,
  ptdSyncDate: null,
  ptdCreatedOn: new Date('2026-12-19T00:00:00Z'),
  ptdCreatedBy: null,
  ptdModifiedOn: null,
  ptdModifiedBy: null,
} as unknown as PrintTemplateDataset;

describe('DatasetRunnerService — the label binds (owner 19-12)', () => {
  let queryReadOnlyTx: jest.Mock;
  let runner: DatasetRunnerService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    queryReadOnlyTx = jest.fn().mockResolvedValue({ rows: [], fields: [] });
    runner = new DatasetRunnerService(
      { queryReadOnlyTx } as unknown as PgService,
      new PrintDataProviderRegistry([]),
    );
  });

  afterEach(() => jest.restoreAllMocks());

  /** name → the value bound for it, from the one query run. */
  const boundOf = (): Record<string, unknown> => {
    const [sql, params] = queryReadOnlyTx.mock.calls[0] as [string, unknown[]];
    const names = [...new Set([...LABEL_SQL.matchAll(/:([a-z_]+)/g)].map((match) => match[1]))];
    expect(sql).not.toContain(':item_id');
    return Object.fromEntries(names.map((name, index) => [name, params[index]]));
  };

  it('binds each label name by value, null where the line does not know it', async () => {
    await runner.run({
      datasets: [dataset],
      context: CONTEXT,
      params: { code: '298' },
      lang: 'en-IN',
      labelBinds: labelBindValues(
        { itemId: 'item-298', unitId: 'iuc-1', lotId: null, batchNo: ' ZTQR-B298 ', priceLevel: 2 },
        3,
      ),
    });
    expect(boundOf()).toEqual({
      item_id: 'item-298',
      code: '298',
      unit_id: 'iuc-1',
      lot_id: null,
      batch_no: 'ZTQR-B298',
      labels: 3,
      company_id: CONTEXT.companyId,
    });
  });

  it('a null label bind leaves a declared prompt’s answer of that name; a known one wins over it', async () => {
    await runner.run({
      datasets: [dataset],
      context: CONTEXT,
      params: { code: '298', item_id: 'typed-item', lot_id: 'typed-lot' },
      lang: 'en-IN',
      labelBinds: { ...labelBindValues(null, null), lot_id: 'line-lot' },
    });
    const bound = boundOf();
    expect(bound.item_id).toBe('typed-item');
    expect(bound.lot_id).toBe('line-lot');
    expect(bound.labels).toBeNull();
  });

  it('outside the label path the same query is refused: nothing supplies :item_id', async () => {
    const error = await runner
      .run({ datasets: [dataset], context: CONTEXT, params: { code: '298' }, lang: 'en-IN' })
      .then(
        () => null,
        (caught: unknown) => caught,
      );
    expect(error).toBeInstanceOf(DatasetRunError);
    expect((error as DatasetRunError).details[0].code).toBe(PrintRenderErrorCode.DATASET_BIND_FAILED);
    expect((error as DatasetRunError).details[0].message).toContain(':item_id');
    expect(queryReadOnlyTx).not.toHaveBeenCalled();
  });

  it('a label bind can never move :company_id off the session', async () => {
    await runner.run({
      datasets: [dataset],
      context: CONTEXT,
      params: { code: '298' },
      lang: 'en-IN',
      labelBinds: { ...labelBindValues(null, 1), company_id: 'someone-else' },
    });
    expect(boundOf().company_id).toBe(CONTEXT.companyId);
  });
});
