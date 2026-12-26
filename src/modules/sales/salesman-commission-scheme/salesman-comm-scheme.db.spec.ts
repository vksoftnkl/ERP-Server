import 'dotenv/config';
import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { ConfiguredGridSqlController } from 'src/common/configured-grid-sql/configured-grid-sql.controller';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import type { PgService } from 'src/database/pg/pg.service';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { SaveSalesmanCommSchemeDto } from './dto/save-salesman-comm-scheme.dto';
import { SalesmanCommSchemeService } from './salesman-comm-scheme.service';

/**
 * The service on the real tables. Everything is written in transactions that are rolled back, with masters that are only
 * read. Run by hand:
 *   SMC_DB=1 npx jest salesman-comm-scheme.db
 */
const describeDb = process.env.SMC_DB === '1' ? describe : describe.skip;

class RollBack extends Error {}
type Tx = Prisma.TransactionClient;
type Row = NonNullable<SaveSalesmanCommSchemeDto['rows']>[number];

const TX = { maxWait: 10_000, timeout: 90_000 };

describeDb('Salesman commission scheme on the database (rolled back)', () => {
  const prisma = new PrismaClient();
  let tx: Tx;
  let undo: () => void = () => undefined;
  let undone = false;
  let done: Promise<unknown>;

  let co: string;
  let otherCo: string;
  let userId: string;
  let emps: {
    id: string;
    name: string;
    code: string | null;
    branch: string | null;
  }[];
  let resigned: { id: string; name: string } | undefined;
  let brands: { id: string; name: string }[];
  let section: { id: string; name: string };
  let itemGroup: { id: string; name: string };
  let items: {
    id: string;
    name: string;
    unit: string;
    unit2: string | null;
    unitName: string;
  }[];

  beforeAll(async () => {
    await new Promise<void>((ready, failed) => {
      done = prisma
        .$transaction(async (t) => {
          tx = t;
          ready();
          await new Promise<void>((r) => (undo = r));
          throw new RollBack();
        }, TX)
        .catch((e: unknown) => {
          if (!(e instanceof RollBack)) failed(e as Error);
        });
    });
    [{ co }] = await tx.$queryRaw<{ co: string }[]>`
      SELECT emp_company_id AS co FROM public.employee_master
       WHERE emp_is_active AND NOT emp_is_deleted AND emp_company_id IS NOT NULL
       GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`;
    [{ co: otherCo }] = await tx.$queryRaw<{ co: string }[]>`
      SELECT comp_id AS co FROM public.companys WHERE comp_id <> ${co}::uuid AND NOT comp_is_deleted LIMIT 1`;
    [{ id: userId }] = await tx.$queryRaw<{ id: string }[]>`
      SELECT usr_id AS id FROM public.user_master WHERE usr_company_id = ${co}::uuid LIMIT 1`;
    emps = await tx.$queryRaw`
      SELECT emp_id AS id, emp_name AS name, emp_code AS code, br_name AS branch
        FROM public.employee_master JOIN public.branch_master ON br_id = emp_branch_id
       WHERE emp_company_id = ${co}::uuid AND emp_is_active AND NOT emp_is_deleted
         AND upper(btrim(COALESCE(emp_status, ''))) <> 'RESIGNED' ORDER BY emp_name LIMIT 3`;
    [resigned] = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT emp_id AS id, emp_name AS name FROM public.employee_master
       WHERE emp_company_id = ${co}::uuid AND emp_is_active AND NOT emp_is_deleted
         AND upper(btrim(emp_status)) = 'RESIGNED' LIMIT 1`;
    brands = await tx.$queryRaw`
      SELECT brand_id AS id, brand_name AS name FROM inventory.item_brand_master WHERE NOT brand_is_deleted LIMIT 2`;
    [section] = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT sec_id AS id, sec_name AS name FROM inventory.item_section_master WHERE NOT sec_is_deleted LIMIT 1`;
    [itemGroup] = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT itg_id AS id, itg_name AS name FROM inventory.item_group_master WHERE NOT itg_is_deleted LIMIT 1`;
    items = await tx.$queryRaw`
      SELECT i.item_id AS id, i.item_name_en AS name, (array_agg(c.iuc_id ORDER BY c.iuc_id))[1] AS unit,
             (array_agg(c.iuc_id ORDER BY c.iuc_id))[2] AS unit2,
             (array_agg(u.unit_name ORDER BY c.iuc_id))[1] AS "unitName"
        FROM inventory.item_master i
        JOIN inventory.item_unit_conversion c ON c.iuc_item_id = i.item_id AND NOT c.iuc_is_deleted
        JOIN inventory.item_unit_master u ON u.unit_id = c.iuc_unit_id
       WHERE i.item_company_id = ${co}::uuid AND NOT i.item_is_deleted
       GROUP BY 1, 2 ORDER BY count(*) DESC LIMIT 2`;
  }, 30_000);

  /** No test meets the schemes of the one before it. */
  afterEach(async () => {
    if (undone) return;
    await tx.salesmanCommScheme.updateMany({
      where: { cscName: { startsWith: 'ZT-T ' } },
      data: { cscIsDeleted: true, cscIsActive: false },
    });
  });

  afterAll(async () => {
    undo();
    await done;
    const left = await prisma.salesmanCommScheme.count({
      where: { cscName: { startsWith: 'ZT-T ' } },
    });
    await prisma.$disconnect();
    expect(left).toBe(0);
  });

  const service = (
    who: {
      comp?: string | null;
      offline?: boolean;
      branches?: number;
      on?: Tx;
    } = {},
  ): SalesmanCommSchemeService => {
    const client = who.on ?? tx;
    const db = new Proxy(client, {
      get: (t, key) =>
        key === '$transaction'
          ? (work: (x: Tx) => Promise<unknown>) => work(client)
          : key === 'branchMaster' && who.branches !== undefined
            ? {
                findMany: t.branchMaster.findMany,
                count: () => Promise.resolve(who.branches),
              }
            : (t as unknown as Record<string | symbol, unknown>)[key],
    }) as unknown as PrismaService;
    const ctx = {
      getUserId: () => userId,
      getCompanyId: () => (who.comp === undefined ? co : who.comp),
      getIpAddress: () => null,
      getDeviceId: () => null,
    } as unknown as RequestContextService;
    const config = {
      get: () => who.offline ?? false,
    } as unknown as ConfigService;
    return new SalesmanCommSchemeService(db, new AuditLogService(db, ctx), ctx, config);
  };

  const row = (slno: number, targetId: string | null, change: Partial<Row> = {}): Row => ({
    slno,
    groupSlno: null,
    targetId,
    itemUnitId: null,
    from: '0',
    to: null,
    targetType: 'QTY',
    commission: '1.00',
    commissionType: 'AMOUNT',
    ...change,
  });
  /** Far in the future, so no real scheme can clash. */
  const scheme = (
    name: string,
    change: Partial<SaveSalesmanCommSchemeDto> = {},
  ): SaveSalesmanCommSchemeDto => ({
    schemeId: null,
    modifiedOn: null,
    name: `ZT-T ${name}`,
    companyId: co,
    fromDate: '2090-01-01',
    toDate: '2090-01-31',
    basedOn: 'BRAND',
    manualGroup: false,
    isActive: true,
    salesmen: [{ empId: emps[0].id }],
    groups: [],
    rows: [row(1, brands[0].id)],
    ...change,
  });
  const refused = async (work: Promise<unknown>) => {
    const e = await work.then(
      () => undefined,
      (caught: unknown) => caught,
    );
    if (!(e instanceof HttpException)) throw e ?? new Error('was not refused');
    const { errors } = e.getResponse() as {
      errors: { field: string; code: string; params?: object }[];
    };
    return {
      status: e.getStatus(),
      errors: errors.map((x) => [x.field, x.code, ...(x.params ? [x.params] : [])]),
    };
  };
  const auditOf = (schemeId: string) =>
    tx.auditLog.findMany({
      where: { logPk: schemeId },
      orderBy: { logId: 'asc' },
    });
  const childrenOf = async (schemeId: string) => ({
    emps: await tx.salesmanCommSchemeEmp.findMany({
      where: { cseSchemeId: schemeId },
    }),
    groups: await tx.salesmanCommSchemeGroup.findMany({
      where: { csgSchemeId: schemeId },
    }),
    items: await tx.salesmanCommSchemeItem.findMany({
      where: { csiSchemeId: schemeId },
    }),
  });

  it('saves a slab scheme and gives it back with its names', async () => {
    const saved = await service().save(
      scheme('SLABS', {
        name: 'ZT-T SLABS',
        salesmen: [{ empId: emps[1].id }, { empId: emps[0].id }],
        rows: [
          row(1, brands[0].id, { to: '100' }),
          row(2, brands[0].id, { from: '100', commission: '1.5' }),
          row(3, brands[1].id, {
            targetType: 'AMOUNT',
            commissionType: 'PERCENT',
            commission: '1.2525',
          }),
        ],
      }),
    );
    expect(saved).toEqual({ schemeId: expect.any(String), modifiedOn: null });

    const got = await service().get(saved.schemeId);
    expect(got).toMatchObject({
      ...saved,
      name: 'ZT-T SLABS',
      companyId: co,
      companyName: expect.any(String),
      fromDate: '2090-01-01',
      toDate: '2090-01-31',
      basedOn: 'BRAND',
      manualGroup: false,
      isActive: true,
      groups: [],
    });
    expect(got.salesmen).toEqual(
      [emps[1], emps[0]].map((e) => ({
        empId: e.id,
        empName: e.name,
        empCode: e.code,
        branchName: e.branch,
      })),
    );
    expect(got.rows.map((r) => [r.slno, r.targetName, r.from, r.to, r.commission])).toEqual([
      [1, brands[0].name, '0', '100', '1.00'],
      [2, brands[0].name, '100', null, '1.50'],
      [3, brands[1].name, '0', null, '1.2525'],
    ]);
    const [log] = await auditOf(saved.schemeId);
    expect(log).toMatchObject({
      logAction: 'insert',
      logScreenId: 175,
      logDisplayName: 'ZT-T SLABS',
      logUserId: userId,
    });
    await service().remove(saved.schemeId);
  });

  it('saves a manual group scheme on items with their units', async () => {
    const saved = await service().save(
      scheme('GROUPS', {
        basedOn: 'ITEM',
        manualGroup: true,
        groups: [
          { slno: 1, name: '25 KG', targetQty: '40', commission: '500' },
          { slno: 2, name: '5 KG', targetQty: '100.5', commission: '300.00' },
        ],
        rows: [
          row(1, items[1].id, { groupSlno: 2, itemUnitId: items[1].unit }),
          row(1, items[0].id, { groupSlno: 1, itemUnitId: items[0].unit }),
        ],
      }),
    );
    const got = await service().get(saved.schemeId);

    expect(got.groups).toEqual([
      { slno: 1, name: '25 KG', targetQty: '40', commission: '500.00' },
      { slno: 2, name: '5 KG', targetQty: '100.5', commission: '300.00' },
    ]);
    expect(got.rows).toEqual(
      items.map((item, i) => ({
        slno: 1,
        groupSlno: i + 1,
        targetId: item.id,
        targetName: item.name,
        itemUnitId: item.unit,
        unitName: item.unitName,
        from: '0',
        to: null,
        targetType: null,
        commission: '0.00',
        commissionType: null,
      })),
    );
    await service().remove(saved.schemeId);
  });

  it('saves a scheme on a section, on a group and on All Items', async () => {
    const target = async (basedOn: 'SECTION' | 'GROUP' | 'ALL', id: string | null) => {
      const { schemeId } = await service().save(scheme(basedOn, { basedOn, rows: [row(1, id)] }));
      const [r] = (await service().get(schemeId)).rows;
      await service().remove(schemeId);
      return [r.targetId, r.targetName];
    };
    expect(await target('SECTION', section.id)).toEqual([section.id, section.name]);
    expect(await target('GROUP', itemGroup.id)).toEqual([itemGroup.id, itemGroup.name]);
    expect(await target('ALL', null)).toEqual([null, null]);
  });

  it('an edit replaces the rows, marks the old ones deleted and refuses an older copy', async () => {
    const { schemeId } = await service().save(scheme('EDIT'));
    const edit = (modifiedOn: string | null) =>
      service().save(
        scheme('EDIT 2', {
          schemeId,
          modifiedOn,
          rows: [row(1, brands[1].id)],
          isActive: false,
        }),
      );
    const first = await edit(null);
    expect(first.modifiedOn).toEqual(expect.any(String));

    const changed = { status: 409, errors: [['modifiedOn', 'SMC_CHANGED']] };
    expect(await refused(edit(null))).toEqual(changed);
    expect(await refused(edit('2026-01-01T00:00:00.000Z'))).toEqual(changed);
    const second = await edit(first.modifiedOn);
    expect(await refused(edit(first.modifiedOn))).toEqual(changed);

    const got = await service().get(schemeId);
    expect(got).toMatchObject({
      name: 'ZT-T EDIT 2',
      isActive: false,
      modifiedOn: second.modifiedOn,
      rows: [{ targetId: brands[1].id }],
    });
    const { emps: e, items: i } = await childrenOf(schemeId);
    expect([e.length, i.length]).toEqual([3, 3]);
    expect(e.filter((x) => !x.cseIsDeleted)).toHaveLength(1);
    expect(i.filter((x) => !x.csiIsDeleted)).toHaveLength(1);
    expect((await auditOf(schemeId)).map((l) => l.logAction)).toEqual([
      'insert',
      'update',
      'update',
    ]);
    await service().remove(schemeId);
  });

  it('delete stamps the header and its live rows with one time, and only those', async () => {
    const { schemeId } = await service().save(scheme('GONE'));
    await service().save(scheme('GONE', { schemeId, rows: [row(1, brands[1].id)] }));

    expect(await service().remove(schemeId)).toEqual({
      schemeId,
      deleted: true,
    });

    const header = await tx.salesmanCommScheme.findUniqueOrThrow({
      where: { cscId: schemeId },
    });
    const { emps: e, items: i } = await childrenOf(schemeId);
    const same = (on: Date | null) => on?.getTime() === header.cscModifiedOn?.getTime();
    expect(header.cscIsDeleted).toBe(true);
    expect([...e.map((x) => x.cseIsDeleted), ...i.map((x) => x.csiIsDeleted)]).toEqual(
      Array(4).fill(true),
    );
    expect(e.filter((x) => same(x.cseModifiedOn))).toHaveLength(1);
    expect(i.filter((x) => same(x.csiModifiedOn)).map((x) => x.csiBrandId)).toEqual([brands[1].id]);

    const gone = { status: 404, errors: [['schemeId', 'SMC_NOT_FOUND']] };
    expect(await refused(service().get(schemeId))).toEqual(gone);
    expect(await refused(service().remove(schemeId))).toEqual(gone);
    expect(await refused(service().save(scheme('GONE', { schemeId })))).toEqual(gone);
    expect((await auditOf(schemeId)).map((l) => l.logAction)).toEqual([
      'insert',
      'update',
      'cancel',
    ]);
  });

  it('the history list shows the three steps', async () => {
    const { schemeId } = await service().save(scheme('HISTORY'));
    await service().save(scheme('HISTORY 2', { schemeId }));
    await service().remove(schemeId);
    const ctx = {} as unknown as RequestContextService;
    const logs = new AuditLogService(tx as unknown as PrismaService, ctx);
    const { items: steps } = await logs.list({
      screen_id: 175,
      record_pk: schemeId,
    });

    expect(steps.map((s) => s.log_action).sort()).toEqual(['New', 'cancel', 'update']);
    const update = steps.find((s) => s.log_action === 'update');
    expect(JSON.stringify(update?.log_changed_fields)).toContain('ZT-T HISTORY 2');
  });

  it('keeps names once per company, whatever the capitals; a deleted one is free again', async () => {
    const { schemeId } = await service().save(scheme('Name_1', { isActive: false }));
    const taken = { status: 409, errors: [['name', 'SMC_NAME_TAKEN']] };

    expect(await refused(service().save(scheme('NAME_1')))).toEqual(taken);
    const like = await service().save(scheme('NAMEX1', { isActive: false }));
    expect(await refused(service().save(scheme('name_1', { schemeId: like.schemeId })))).toEqual(
      taken,
    );
    await service().save(scheme('NAME_1', { schemeId }));
    await service().remove(schemeId);
    const again = await service().save(scheme('NAME_1', { isActive: false }));
    await service().remove(again.schemeId);
    await service().remove(like.schemeId);
  });

  it('refuses salesmen twice, resigned, or of another company', async () => {
    const salesmen = (...ids: string[]) =>
      refused(service().save(scheme('MEN', { salesmen: ids.map((empId) => ({ empId })) })));

    expect(await salesmen(emps[0].id, emps[1].id, emps[0].id)).toEqual({
      status: 400,
      errors: [['salesmen.2.empId', 'SMC_SALESMAN_TWICE', { name: emps[0].name }]],
    });
    expect(await salesmen(emps[0].id, brands[0].id)).toEqual({
      status: 400,
      errors: [['salesmen.1.empId', 'SMC_SALESMAN_INVALID', { name: 'Line 2' }]],
    });
    if (resigned) {
      expect(await salesmen(resigned.id)).toEqual({
        status: 400,
        errors: [['salesmen.0.empId', 'SMC_SALESMAN_INVALID', { name: resigned.name }]],
      });
    }
  });

  describe('a salesman who has left (D17)', () => {
    /** Someone who left, on a scheme saved while he worked. Employee cards are only read. */
    const schemeWith = async (empId: string): Promise<string> => {
      const men = { salesmen: [{ empId: emps[0].id }, { empId: emps[1].id }] };
      const { schemeId } = await service().save(scheme('LEFT', men));
      await tx.salesmanCommSchemeEmp.updateMany({
        where: { cseSchemeId: schemeId, cseSlno: 2 },
        data: { cseEmpId: empId },
      });
      return schemeId;
    };
    const both = (empId: string) => ({ salesmen: [{ empId: emps[0].id }, { empId }] });
    const refusedAs = (name: string) => ({
      status: 400,
      errors: [['salesmen.1.empId', 'SMC_SALESMAN_INVALID', { name }]],
    });

    it.each([
      [
        'resigned',
        Prisma.sql`emp_is_active AND NOT emp_is_deleted AND upper(emp_status) = 'RESIGNED'`,
      ],
      ['inactive', Prisma.sql`NOT emp_is_active AND NOT emp_is_deleted`],
      ['deleted', Prisma.sql`emp_is_deleted`],
    ])('%s: stays on an edit, is refused when new, copied or added again', async (_what, state) => {
      const [left] = await tx.$queryRaw<{ id: string; name: string }[]>`
        SELECT emp_id AS id, emp_name AS name FROM public.employee_master
         WHERE emp_company_id = ${co}::uuid AND ${state} LIMIT 1`;
      const schemeId = await schemeWith(left.id);
      let modifiedOn: string | null = null;
      const edit = async (change: Partial<SaveSalesmanCommSchemeDto>) => {
        ({ modifiedOn } = await service().save(
          scheme('LEFT', { schemeId, modifiedOn, ...change }),
        ));
      };

      await edit({ ...both(left.id), toDate: '2090-01-20' });
      // once more: the row he is on now was written by an edit
      await edit({ ...both(left.id), toDate: '2090-01-25' });
      const got = await service().get(schemeId);
      expect(got.toDate).toBe('2090-01-25');
      expect(got.salesmen[1]).toMatchObject({ empId: left.id, empName: left.name });

      // his targets still clash
      const other = await service().save(
        scheme('OTHER', { ...both(emps[1].id), fromDate: '2090-02-01', toDate: '2090-02-28' }),
      );
      await tx.salesmanCommSchemeEmp.updateMany({
        where: { cseSchemeId: other.schemeId, cseSlno: 1 },
        data: { cseEmpId: left.id },
      });
      const longer = scheme('LEFT', {
        schemeId,
        modifiedOn,
        ...both(left.id),
        toDate: '2090-02-01',
      });
      expect((await refused(service().save(longer))).errors).toEqual([
        ['rows', 'SMC_SCHEME_CLASH', expect.objectContaining({ salesman: left.name })],
      ]);

      const copy = scheme('LEFT COPY', { ...both(left.id), isActive: false });
      expect(await refused(service().save(copy))).toEqual(refusedAs(left.name));

      await edit({});
      expect(await refused(edit(both(left.id)))).toEqual(refusedAs(left.name));
    });

    it('someone of another company does not stay', async () => {
      const [stranger] = await tx.$queryRaw<{ id: string }[]>`
        SELECT emp_id AS id FROM public.employee_master
         WHERE emp_company_id IS DISTINCT FROM ${co}::uuid LIMIT 1`;
      const schemeId = await schemeWith(stranger.id);
      expect(
        await refused(service().save(scheme('LEFT', { schemeId, ...both(stranger.id) }))),
      ).toEqual(refusedAs('Line 2'));
    });
  });

  it('refuses a target that is not there and a unit of another item', async () => {
    expect(await refused(service().save(scheme('ROW', { rows: [row(4, items[0].id)] })))).toEqual({
      status: 400,
      errors: [['rows.0.targetId', 'SMC_ROW_TARGET', { n: 4 }]],
    });
    const rows = [
      row(1, items[0].id, { itemUnitId: items[0].unit }),
      row(2, items[1].id, { itemUnitId: items[0].unit }),
    ];
    expect(await refused(service().save(scheme('ROW', { basedOn: 'ITEM', rows })))).toEqual({
      status: 400,
      errors: [['rows.1.itemUnitId', 'SMC_ROW_UNIT', { n: 2 }]],
    });
  });

  it('names the target in slab and group refusals', async () => {
    const slabs = [row(1, brands[0].id, { to: '10' }), row(2, brands[0].id, { from: '20' })];
    expect(await refused(service().save(scheme('SLAB', { rows: slabs })))).toEqual({
      status: 400,
      errors: [['rows.1.from', 'SMC_SLAB_GAP', { target: brands[0].name, x: '10', y: '20' }]],
    });
    const all = [row(1, null, { to: '10' }), row(2, null, { from: '9' })];
    expect(await refused(service().save(scheme('SLAB', { basedOn: 'ALL', rows: all })))).toEqual({
      status: 400,
      errors: [['rows.1.from', 'SMC_SLAB_OVERLAP', { a: 1, b: 2, target: 'All Items' }]],
    });
    const twice = scheme('SLAB', {
      manualGroup: true,
      groups: [1, 2].map((slno) => ({
        slno,
        name: `G${slno}`,
        targetQty: '1',
        commission: '1',
      })),
      rows: [1, 2].map((n) => row(n, brands[0].id, { groupSlno: n })),
    });
    expect(await refused(service().save(twice))).toEqual({
      status: 400,
      errors: [['rows.1.targetId', 'SMC_GROUP_ITEM_TWICE', { item: brands[0].name, name: 'G1' }]],
    });
  });

  it('refuses a clash of salesman, target and dates, and only then', async () => {
    const men = { salesmen: [{ empId: emps[0].id }, { empId: emps[1].id }] };
    const { schemeId } = await service().save(scheme('FIRST', men));
    const second = (change: Partial<SaveSalesmanCommSchemeDto>) =>
      scheme('SECOND', {
        fromDate: '2090-01-31',
        toDate: '2090-02-28',
        ...change,
      });
    const clash = {
      status: 409,
      errors: [
        [
          'rows',
          'SMC_SCHEME_CLASH',
          {
            salesman: emps[0].name,
            target: brands[0].name,
            name: 'ZT-T FIRST',
            x: '01/01/2090',
            y: '31/01/2090',
          },
        ],
      ],
    };

    expect(await refused(service().save(second({})))).toEqual(clash);
    const manual = second({
      manualGroup: true,
      groups: [{ slno: 1, name: 'G', targetQty: '1', commission: '1' }],
      rows: [row(1, brands[0].id, { groupSlno: 1 })],
    });
    expect(await refused(service().save(manual))).toEqual(clash);

    const free: Partial<SaveSalesmanCommSchemeDto>[] = [
      { fromDate: '2090-02-01' },
      { salesmen: [{ empId: emps[2].id }] },
      { rows: [row(1, brands[1].id)] },
      { basedOn: 'ALL', rows: [row(1, null)] },
      { isActive: false },
    ];
    let last = '';
    for (const change of free) {
      last = (await service().save(second(change))).schemeId;
      if (change.isActive !== false) await service().remove(last);
    }
    // the inactive one is checked when it is switched on
    expect(await refused(service().save(second({ schemeId: last })))).toEqual(clash);
    // a scheme does not clash with itself, nor with a deleted one
    await service().save(scheme('FIRST', { ...men, schemeId }));
    await service().remove(schemeId);
    await service().save(second({ schemeId: last }));
    await service().remove(last);
  });

  it("keeps to the login's company", async () => {
    const { schemeId } = await service().save(scheme('MINE'));
    const other = service({ comp: otherCo });
    const company = {
      status: 400,
      errors: [['companyId', 'SMC_COMPANY_REQUIRED']],
    };

    expect((await refused(other.get(schemeId))).errors).toEqual([['schemeId', 'SMC_NOT_FOUND']]);
    expect((await refused(other.remove(schemeId))).errors).toEqual([['schemeId', 'SMC_NOT_FOUND']]);
    expect(await refused(other.save(scheme('MINE 2')))).toEqual(company);
    expect(await refused(service().save(scheme('MINE 2', { companyId: null })))).toEqual(company);
    expect(await refused(service({ comp: null }).get(schemeId))).toEqual(company);
    await service().remove(schemeId);
  });

  it('writes nothing on the server of one shop of a chain, but opens a scheme there', async () => {
    const branches = await tx.branchMaster.count({
      where: { brCompId: co, brIsActive: true, brIsDeleted: false },
    });
    expect(branches).toBeGreaterThan(1);
    const { schemeId } = await service().save(scheme('SHOP'));
    const shop = service({ offline: true });
    const offline = { status: 403, errors: [['request', 'SMC_OFFLINE']] };

    expect(await refused(shop.save(scheme('SHOP 2')))).toEqual(offline);
    expect(await refused(shop.remove(schemeId))).toEqual(offline);
    expect((await shop.get(schemeId)).name).toBe('ZT-T SHOP');
    await service().remove(schemeId);

    // one active branch: its own server is the only one
    const oneShop = service({ offline: true, branches: 1 });
    await oneShop.remove((await oneShop.save(scheme('ONE SHOP'))).schemeId);
  });

  it('grid 263 shows each state in its own list, for one company, through the grid route', async () => {
    // The route's own pool cannot see this transaction, so its two queries run on it.
    const pg = {
      queryReadOnly: async (sql: string, params: unknown[] = []) => ({
        rows: await tx.$queryRawUnsafe(sql, ...params),
      }),
    } as unknown as PgService;
    const db = tx as unknown as PrismaService;
    const route = new ConfiguredGridSqlController(
      new ConfiguredGridSqlService(db, pg),
      db,
      {} as RequestContextService,
    );
    const list = async (state: string, comp = co) => {
      const { data } = await route.run({
        grid_id: '263',
        grid_param: JSON.stringify({ icompany_id: comp, ischeme_state: state }),
        search: 'ZT-T LIST',
        limit: 50,
      });
      return data.items as Record<string, unknown>[];
    };

    const past = { fromDate: '2020-01-01', toDate: '2020-01-31' };
    const two = { salesmen: [{ empId: emps[1].id }, { empId: emps[0].id }] };
    const ids = [
      await service().save(scheme('LIST RUN', { ...two })),
      await service().save(scheme('LIST OFF', { isActive: false })),
      await service().save(scheme('LIST OLD', past)),
      await service().save(scheme('LIST GONE', { ...two, rows: [row(1, brands[1].id)] })),
    ].map((s) => s.schemeId);
    // rows replaced before the delete must not come back in the Deleted list
    await service().save(
      scheme('LIST GONE', {
        schemeId: ids[3],
        manualGroup: true,
        salesmen: [{ empId: emps[2].id }],
        groups: [{ slno: 1, name: 'G', targetQty: '1', commission: '1' }],
        rows: [row(1, brands[0].id, { groupSlno: 1 })],
      }),
    );
    await service().remove(ids[3]);

    const names = async (state: string) => (await list(state)).map((r) => r.csc_name);
    expect(await names('RUNNING')).toEqual(['ZT-T LIST RUN']);
    expect(await names('INACTIVE')).toEqual(['ZT-T LIST OFF']);
    expect(await names('EXPIRED')).toEqual(['ZT-T LIST OLD']);
    const [run] = await list('RUNNING');
    expect(run).toMatchObject({
      csc_id: ids[0],
      based_on: 'Brand',
      salesmen: `${emps[1].name}, ${emps[0].name}`,
      row_count: '1',
      manual_group: '',
      csc_is_active: true,
    });
    const deleted = await list('DELETED');
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toMatchObject({
      csc_name: 'ZT-T LIST GONE',
      salesmen: emps[2].name,
      row_count: '1',
      manual_group: '1 group',
      targets: brands[0].name,
    });
    for (const state of ['RUNNING', 'INACTIVE', 'EXPIRED', 'DELETED']) {
      expect(await list(state, otherCo)).toEqual([]);
    }
  });

  it('two saves of one company wait for each other', async () => {
    // `tx` holds the company lock since the tests above.
    let settled = false;
    const other = prisma
      .$transaction(async (t) => {
        await service({ on: t }).save(scheme('WAITS'));
        settled = true;
        throw new RollBack();
      }, TX)
      .catch((e: unknown) => {
        if (!(e instanceof RollBack)) throw e;
      });
    await new Promise((r) => setTimeout(r, 700));
    expect(settled).toBe(false);
    undone = true;
    undo();
    await done;
    await other;
    expect(settled).toBe(true);
  }, 20_000);
});
