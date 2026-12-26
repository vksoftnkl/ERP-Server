import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PgService } from '../../database/pg/pg.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { MasterLookupService } from './master-lookup.service';
import { DocumentLookupModuleKey } from './types/master-lookup-api.types';
type PrismaMock = {
  dropdownDetails: {
    findMany: jest.Mock;
  };
  custGroup: {
    findMany: jest.Mock;
  };
  itemMaster: {
    findMany: jest.Mock;
  };
  company: {
    findMany: jest.Mock;
  };
  priceLevel: {
    findMany: jest.Mock;
  };
};
type PgMock = {
  queryReadOnly: jest.Mock;
};
const pgRows = (rows: unknown[]) => ({ rows });
describe('MasterLookupService', () => {
  let service: MasterLookupService;
  let prisma: PrismaMock;
  let pg: PgMock;
  beforeEach(() => {
    prisma = {
      dropdownDetails: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      custGroup: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      itemMaster: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      company: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      priceLevel: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    pg = {
      queryReadOnly: jest.fn().mockResolvedValue(pgRows([])),
    };
    service = new MasterLookupService(
      prisma as unknown as PrismaService,
      pg as unknown as PgService,
    );
  });
  it('uses configured regional dropdown SQL and dropdown columns for module lookups', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 1,
        dropdownName: 'Item Master',
        dropdownSql: 'SELECT item_id, item_name FROM item_master',
        dropdownSqlRegional:
          'SELECT regional_item_id AS item_id, regional_item_name AS item_name, FROM regional_items',
        dropdownSortColumn: 'item_name',
        dropdownSortOrder: 'DESC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'item_id',
            dropdownColumnsAlias: 'Item Id',
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'item_name',
            dropdownColumnsAlias: 'Item Name',
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([{ item_id: 'ITEM-1', item_name: 'Milk', item_code: 'MILK-001' }]),
    );
    const result = await service.getAllAccountsAndMasterNameIds('items');
    expect(result).toEqual({
      scope: 'masters',
      module: 'items',
      items: [
        { id: 'ITEM-1', name: 'Milk', item_id: 'ITEM-1', item_name: 'Milk', item_code: 'MILK-001' },
      ],
    });
    expect(prisma.itemMaster.findMany).not.toHaveBeenCalled();
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(1);
    const [sql, ...params] = pg.queryReadOnly.mock.calls[0];
    expect(String(sql)).toContain('SELECT regional_item_id AS item_id');
    expect(String(sql)).toContain('regional_item_name AS item_name FROM regional_items');
    expect(String(sql)).not.toContain(', FROM regional_items');
    expect(params).toEqual([]);
  });
  it('prefers actual SQL row keys when dropdown columns only contain display labels', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 3,
        dropdownName: 'customerGroups',
        dropdownSql: 'SELECT cgr_id, cgr_branch_id, cgr_name, cgr_alias FROM sales.cust_groups',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'Cus group name',
        dropdownSortOrder: 'ASC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'Cus group name',
            dropdownColumnsAlias: 'cus grp name',
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'cust group Alias',
            dropdownColumnsAlias: 'cust group Alias',
            dropdownColumnsFilter: false,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        {
          cgr_id: '019cad4b-84db-7a76-a67f-41e7e6adb9ce',
          cgr_branch_id: null,
          cgr_name: 'Retail',
          cgr_alias: 'RTL',
        },
      ]),
    );
    const result = await service.getAllAccountsAndMasterNameIds('customerGroups');
    expect(result).toEqual({
      scope: 'masters',
      module: 'customerGroups',
      items: [
        {
          id: '019cad4b-84db-7a76-a67f-41e7e6adb9ce',
          name: 'Retail',
          cgr_id: '019cad4b-84db-7a76-a67f-41e7e6adb9ce',
          cgr_branch_id: null,
          cgr_name: 'Retail',
          cgr_alias: 'RTL',
        },
      ],
    });
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(1);
    expect(prisma.custGroup.findMany).not.toHaveBeenCalled();
  });
  it('does not substitute id into name for configured dropdown SQL rows', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 8,
        dropdownName: 'customerGroups',
        dropdownSql: 'SELECT cgr_id FROM sales.cust_groups',
        dropdownSqlRegional: null,
        dropdownSortColumn: null,
        dropdownSortOrder: null,
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'cgr_id',
            dropdownColumnsAlias: 'Customer Group Id',
            dropdownColumnsFilter: false,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        {
          cgr_id: '019cad4b-84db-7a76-a67f-41e7e6adb9ce',
        },
      ]),
    );
    const result = await service.getAllAccountsAndMasterNameIds('customerGroups');
    expect(result).toEqual({
      scope: 'masters',
      module: 'customerGroups',
      items: [
        {
          id: '019cad4b-84db-7a76-a67f-41e7e6adb9ce',
          name: '',
          cgr_id: '019cad4b-84db-7a76-a67f-41e7e6adb9ce',
        },
      ],
    });
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(1);
    expect(prisma.custGroup.findMany).not.toHaveBeenCalled();
  });
  it('returns price levels in id order, not the configured sort column order', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 34,
        dropdownName: 'PRICE LEVELS',
        dropdownSql: 'SELECT ipl_id, ipl_name FROM inventory.item_price_levels',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'ipl_name',
        dropdownSortOrder: 'asc',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'ipl_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'ipl_name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    // Rows come back name-ascending, the order the configured sort column asks for.
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        { ipl_id: 6, ipl_name: 'Min.Price Sale' },
        { ipl_id: 5, ipl_name: 'MRP Sale' },
        { ipl_id: 2, ipl_name: 'Retail Price' },
        { ipl_id: 10, ipl_name: 'Special Price' },
        { ipl_id: 1, ipl_name: 'WS Price' },
      ]),
    );
    const result = await service.getAllMasters('priceLevels');
    // Numeric id order — "10" last, not between "1" and "2".
    expect(result).toEqual([
      { id: '1', name: 'WS Price' },
      { id: '2', name: 'Retail Price' },
      { id: '5', name: 'MRP Sale' },
      { id: '6', name: 'Min.Price Sale' },
      { id: '10', name: 'Special Price' },
    ]);
    expect(prisma.priceLevel.findMany).not.toHaveBeenCalled();
  });
  it('keeps the configured sort column order for modules that are not id-ordered', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 33,
        dropdownName: 'CUSTOMER GROUPS',
        dropdownSql: 'SELECT cgr_id, cgr_name FROM sales.cust_groups',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'cgr_name',
        dropdownSortOrder: 'asc',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'cgr_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'cgr_name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        { cgr_id: '3', cgr_name: 'Retail' },
        { cgr_id: '1', cgr_name: 'Wholesale' },
        { cgr_id: '2', cgr_name: 'Hotel' },
      ]),
    );
    const result = await service.getAllMasters('customerGroups');
    expect(result.map((item) => item.name)).toEqual(['Hotel', 'Retail', 'Wholesale']);
  });
  it('falls back to Prisma table queries when configured dropdown SQL is unusable', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 1,
        dropdownName: 'Item',
        dropdownSql: 'tet',
        dropdownSqlRegional: null,
        dropdownSortColumn: null,
        dropdownSortOrder: null,
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'item_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    prisma.itemMaster.findMany.mockResolvedValue([
      {
        itemId: 'ITEM-2',
        itemNameEn: 'Bread',
      },
    ]);
    const result = await service.getAllAccountsAndMasterNameIds('items');
    expect(result).toEqual({
      scope: 'masters',
      module: 'items',
      items: [{ id: 'ITEM-2', name: 'Bread' }],
    });
    expect(pg.queryReadOnly).not.toHaveBeenCalled();
    expect(prisma.itemMaster.findMany).toHaveBeenCalledTimes(1);
  });
  it('falls back to Prisma table queries when configured dropdown SQL execution fails', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 1,
        dropdownName: 'Item',
        dropdownSql: 'SELECT item_id, item_name FROM item_master',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'Item Name',
        dropdownSortOrder: 'ASC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'Item Name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockRejectedValue(new Error('broken dropdown sql'));
    prisma.itemMaster.findMany.mockResolvedValue([
      {
        itemId: 'ITEM-3',
        itemNameEn: 'Butter',
      },
    ]);
    const result = await service.getAllAccountsAndMasterNameIds('items');
    expect(result).toEqual({
      scope: 'masters',
      module: 'items',
      items: [{ id: 'ITEM-3', name: 'Butter' }],
    });
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(1);
    expect(prisma.itemMaster.findMany).toHaveBeenCalledTimes(1);
  });
  it('falls back to dropdown_sql when dropdown_sql_regional execution fails', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 1,
        dropdownName: 'Item',
        dropdownSql: 'SELECT item_id, item_name FROM item_master',
        dropdownSqlRegional: 'SELECT item_id, item_name FROM regional_item_master',
        dropdownSortColumn: 'item_name',
        dropdownSortOrder: 'ASC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'item_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'item_name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly
      .mockRejectedValueOnce(new Error('broken regional dropdown sql'))
      .mockResolvedValueOnce(
        pgRows([
          {
            item_id: 'ITEM-4',
            item_name: 'Cheese',
          },
        ]),
      );
    const result = await service.getAllAccountsAndMasterNameIds('items');
    expect(result).toEqual({
      scope: 'masters',
      module: 'items',
      items: [{ id: 'ITEM-4', name: 'Cheese', item_id: 'ITEM-4', item_name: 'Cheese' }],
    });
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(2);
    expect(String(pg.queryReadOnly.mock.calls[0][0])).toContain(
      'SELECT item_id, item_name FROM regional_item_master',
    );
    expect(String(pg.queryReadOnly.mock.calls[1][0])).toContain(
      'SELECT item_id, item_name FROM item_master',
    );
    expect(prisma.itemMaster.findMany).not.toHaveBeenCalled();
  });
  it('rewrites stale configured table names before executing dropdown SQL', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 9,
        dropdownName: 'Branches',
        dropdownSql:
          'SELECT br_id, br_name FROM accounts.branch_master UNION SELECT unit_id, unit_name FROM inventory.units',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'br_name',
        dropdownSortOrder: 'ASC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'br_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'br_name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        {
          br_id: 'BR-1',
          br_name: 'Main Branch',
        },
      ]),
    );
    const result = await service.getAllAccountsAndMasterNameIds('branches');
    expect(result).toEqual({
      scope: 'accounts',
      module: 'branches',
      items: [{ id: 'BR-1', name: 'Main Branch', br_id: 'BR-1', br_name: 'Main Branch' }],
    });
    const [sql] = pg.queryReadOnly.mock.calls[0];
    expect(String(sql)).toContain('public.branch_master');
    expect(String(sql)).toContain('inventory.item_unit_master');
    expect(String(sql)).not.toContain('accounts.branch_master');
    expect(String(sql)).not.toContain('inventory.units');
  });
  it('rewrites stale configured company table names before executing dropdown SQL', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 10,
        dropdownName: 'Companies',
        dropdownSql: 'SELECT comp_id, comp_name FROM accounts.companys',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'comp_name',
        dropdownSortOrder: 'ASC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'comp_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'comp_name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        {
          comp_id: 'COMP-1',
          comp_name: 'Acme Pvt Ltd',
        },
      ]),
    );
    const result = await service.getAllAccountsAndMasterNameIds('companies');
    expect(result).toEqual({
      scope: 'accounts',
      module: 'companies',
      items: [{ id: 'COMP-1', name: 'Acme Pvt Ltd', comp_id: 'COMP-1', comp_name: 'Acme Pvt Ltd' }],
    });
    const [sql] = pg.queryReadOnly.mock.calls[0];
    expect(String(sql)).toContain('public.companys');
    expect(String(sql)).not.toContain('accounts.companys');
    expect(prisma.company.findMany).not.toHaveBeenCalled();
  });
  it('matches configured dropdown records by master page display names', async () => {
    prisma.dropdownDetails.findMany.mockResolvedValue([
      {
        dropdownId: 11,
        dropdownName: 'GSP Service Master',
        dropdownSql: 'SELECT ttm_type_id, ttm_type_name FROM accounts.acc_tender_types',
        dropdownSqlRegional: null,
        dropdownSortColumn: 'ttm_type_name',
        dropdownSortOrder: 'ASC',
        dropdownColumns: [
          {
            dropdownColumnsNo: 1,
            dropdownColumnsName: 'ttm_type_id',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: false,
          },
          {
            dropdownColumnsNo: 2,
            dropdownColumnsName: 'ttm_type_name',
            dropdownColumnsAlias: null,
            dropdownColumnsFilter: true,
          },
        ],
      },
    ]);
    pg.queryReadOnly.mockResolvedValue(
      pgRows([
        {
          ttm_type_id: 1,
          ttm_type_name: 'E-Invoice',
        },
      ]),
    );
    const result = await service.getAllAccountsAndMasterNameIds('tenderTypes');
    expect(result).toEqual({
      scope: 'accounts',
      module: 'tenderTypes',
      items: [{ id: '1', name: 'E-Invoice', ttm_type_id: 1, ttm_type_name: 'E-Invoice' }],
    });
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(1);
  });
  it('falls back to Prisma table queries when no dropdown mapping exists for the module', async () => {
    prisma.company.findMany.mockResolvedValue([
      {
        compId: 'COMP-1',
        compName: 'Acme Pvt Ltd',
      },
    ]);
    const result = await service.getAllAccountsAndMasterNameIds('companies');
    expect(result).toEqual({
      scope: 'accounts',
      module: 'companies',
      items: [{ id: 'COMP-1', name: 'Acme Pvt Ltd' }],
    });
    expect(pg.queryReadOnly).not.toHaveBeenCalled();
    expect(prisma.company.findMany).toHaveBeenCalledTimes(1);
  });
  describe('CSP review R1 / D1 (2026-12-03): every active company, the home company first', () => {
    const AMAZON = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
    const SAW_MILL = '019cc885-d0f4-771b-a7d1-7c98f9ff3ac1';
    const SILK = '019cc7ec-5744-7d5f-9f9f-1f3b1cd7d4ba';
    const withHome = (home: string | null) =>
      new MasterLookupService(prisma as unknown as PrismaService, pg as unknown as PgService, undefined, {
        getHomeCompanyId: () => home,
      } as unknown as RequestContextService);
    beforeEach(() => {
      prisma.company.findMany.mockResolvedValue([
        { compId: AMAZON, compName: 'Amazon Retail' },
        { compId: SAW_MILL, compName: 'CHANDRA SAW MILL' },
        { compId: SILK, compName: 'THE SCM SILK' },
      ]);
    });
    const ids = (items: Array<{ id: unknown }>) => items.map((item) => item.id);

    it('a login with a home company gets every company, its own first (any letter case), on both routes', async () => {
      const service = withHome(SAW_MILL.toUpperCase());
      const one = (await service.getAllAccountsAndMasterNameIds('companies')) as { items: Array<{ id: string }> };
      expect(ids(one.items)).toEqual([SAW_MILL, AMAZON, SILK]);
      expect(ids(await service.getAllMasters('companies'))).toEqual([SAW_MILL, AMAZON, SILK]);
      expect(ids(await withHome(SILK).getAllMasters('companies'))).toEqual([SILK, AMAZON, SAW_MILL]);
      // already first: unchanged
      expect(ids(await withHome(AMAZON).getAllMasters('companies'))).toEqual([AMAZON, SAW_MILL, SILK]);
    });

    it('the configured dropdown (8, "company") is reordered the same way, not changed', async () => {
      prisma.dropdownDetails.findMany.mockResolvedValue([
        {
          dropdownId: 8,
          dropdownName: 'company',
          dropdownSql: 'SELECT comp_name, comp_id FROM public.companys',
          dropdownSqlRegional: null,
          dropdownSortColumn: null,
          dropdownSortOrder: null,
          dropdownColumns: [
            { dropdownColumnsNo: 1, dropdownColumnsName: 'comp_name', dropdownColumnsAlias: 'Name', dropdownColumnsFilter: true },
            { dropdownColumnsNo: 2, dropdownColumnsName: 'comp_id', dropdownColumnsAlias: 'Id', dropdownColumnsFilter: false },
          ],
        },
      ]);
      pg.queryReadOnly.mockResolvedValue(
        pgRows([
          { comp_name: 'Amazon Retail', comp_id: AMAZON },
          { comp_name: 'CHANDRA SAW MILL', comp_id: SAW_MILL },
        ]),
      );
      const result = (await withHome(SAW_MILL).getAllAccountsAndMasterNameIds('companies')) as {
        items: Array<{ id: string }>;
      };
      expect(ids(result.items)).toEqual([SAW_MILL, AMAZON]);
      expect(pg.queryReadOnly).toHaveBeenCalled();
      expect(prisma.company.findMany).not.toHaveBeenCalled();
    });

    it('no home company (ADMIN / SUPER ADMIN, or a user the master left without): the list as before', async () => {
      expect(ids(await withHome(null).getAllMasters('companies'))).toEqual([AMAZON, SAW_MILL, SILK]);
      expect(ids(await service.getAllMasters('companies'))).toEqual([AMAZON, SAW_MILL, SILK]);
    });

    it('a home company not in the list (inactive / deleted) leaves the list and its order as before', async () => {
      expect(ids(await withHome('01000000-0000-7000-8000-0000000000c9').getAllMasters('companies'))).toEqual([
        AMAZON,
        SAW_MILL,
        SILK,
      ]);
    });

    it('?id= still narrows to the one row', async () => {
      expect(ids(await withHome(SAW_MILL).getAllMasters('companies', AMAZON))).toEqual([AMAZON]);
    });
  });

  it('lists itemTaxes from tax_rate_master, the table item_default_tax_id references', async () => {
    // The picked id is written into item_default_tax_id; an item_tax_master id
    // would fail its FK to tax_rate_master.
    const taxRateMaster = {
      findMany: jest.fn().mockResolvedValue([{ taxId: 'TAX-18', taxName: 'GST 18%' }]),
    };
    Object.assign(prisma as unknown as Record<string, unknown>, { taxRateMaster });
    const result = await service.getAllAccountsAndMasterNameIds('itemTaxes');
    expect(result).toEqual({
      scope: 'masters',
      module: 'itemTaxes',
      items: [{ id: 'TAX-18', name: 'GST 18%' }],
    });
    expect(taxRateMaster.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { taxIsDeleted: false, taxIsActive: true } }),
    );
  });
  describe('id filter', () => {
    const configuredCustomerGroups = (rows: unknown[]) => {
      prisma.dropdownDetails.findMany.mockResolvedValue([
        {
          dropdownId: 3,
          dropdownName: 'customerGroups',
          dropdownSql: 'SELECT cgr_id, cgr_name FROM sales.cust_groups',
          dropdownSqlRegional: null,
          dropdownSortColumn: null,
          dropdownSortOrder: null,
          dropdownColumns: [],
        },
      ]);
      pg.queryReadOnly.mockResolvedValue(pgRows(rows));
    };
    it('returns only the master row carrying the id', async () => {
      prisma.itemMaster.findMany.mockResolvedValue([
        { itemId: 'ITEM-1', itemNameEn: 'Milk' },
        { itemId: 'ITEM-2', itemNameEn: 'Sugar' },
      ]);
      const result = await service.getAllMasters('items', 'ITEM-2');
      expect(result).toEqual([{ id: 'ITEM-2', name: 'Sugar' }]);
    });
    it('returns an empty list when no row carries the id', async () => {
      prisma.itemMaster.findMany.mockResolvedValue([{ itemId: 'ITEM-1', itemNameEn: 'Milk' }]);
      await expect(service.getAllMasters('items', 'ITEM-9')).resolves.toEqual([]);
    });
    it('returns the whole module list when no id is given', async () => {
      prisma.itemMaster.findMany.mockResolvedValue([
        { itemId: 'ITEM-1', itemNameEn: 'Milk' },
        { itemId: 'ITEM-2', itemNameEn: 'Sugar' },
      ]);
      const result = await service.getAllMasters('items');
      expect(result).toEqual([
        { id: 'ITEM-1', name: 'Milk' },
        { id: 'ITEM-2', name: 'Sugar' },
      ]);
    });
    it('matches the id a configured dropdown produced, not the underlying table PK', async () => {
      configuredCustomerGroups([
        { cgr_id: 'CGR-1', cgr_name: 'Retail' },
        { cgr_id: 'CGR-2', cgr_name: 'Wholesale' },
      ]);
      const result = await service.getAllMasters('customerGroups', 'CGR-2');
      expect(result).toEqual([{ id: 'CGR-2', name: 'Wholesale' }]);
      expect(prisma.custGroup.findMany).not.toHaveBeenCalled();
    });
    it('narrows the single-module payload of the accounts/masters endpoint', async () => {
      prisma.company.findMany.mockResolvedValue([
        { compId: 'COMP-1', compName: 'Acme Pvt Ltd' },
        { compId: 'COMP-2', compName: 'Globex' },
      ]);
      const result = await service.getAllAccountsAndMasterNameIds('companies', 'COMP-1');
      expect(result).toEqual({
        scope: 'accounts',
        module: 'companies',
        items: [{ id: 'COMP-1', name: 'Acme Pvt Ltd' }],
      });
    });
    it('matches a numeric option id sent as a string', async () => {
      configuredCustomerGroups([
        { cgr_id: 1, cgr_name: 'Retail' },
        { cgr_id: 2, cgr_name: 'Wholesale' },
      ]);
      const result = await service.getAllMasters('customerGroups', '2');
      expect(result).toEqual([{ id: '2', name: 'Wholesale' }]);
    });
  });
  describe('getItemPriceLookup', () => {
    const ITEM_ID = 'ITEM-1';
    const priceRow = (
      ipmId: string,
      slno: number,
      priceA: number,
      branchId: string | null = null,
    ) => ({
      ipmId,
      ipmItemId: ITEM_ID,
      ipmCompanyId: null,
      ipmBranchId: branchId,
      ipmUcUnitId: `IUC-${slno}`,
      // The headline row: no bucket, always in force.
      ipmBucketMrp: null,
      ipmBucketSp: null,
      ipmKeyMrp: -1,
      ipmKeySp: -1,
      ipmEffectiveFrom: new Date('1900-01-01T00:00:00Z'),
      ipmEffectiveTo: new Date('9999-12-31T00:00:00Z'),
      ipmIsDeleted: false,
      ipmGodownId: null,
      ipmCostPrice: 0,
      ipmCostWot: 0,
      ipmSalesPriceA: priceA,
      ipmSalesPriceB: 0,
      ipmSalesPriceC: 0,
      ipmSalesPriceD: 0,
      ipmMinPrice: 0,
      ipmMaxPrice: 0,
      ipmDiscPerc: 0,
      ipmDiscQty: 0,
      ipmAddlCess: 0,
      ipmLoyaltyPoints: 0,
      ipmLoadingCharge: 0,
      ipmFreightCharge: 0,
      itemUnitConversion: {
        iucId: `IUC-${slno}`,
        iucUnitId: `UNIT-${slno}`,
        iucUnitSlno: slno,
        iucBaseUnitId: 'UNIT-BASE',
        iucToBaseFactor: slno,
        iucUomWeight: 0,
        unit: { unit_name: `UNIT-${slno}`, unit_weight: 0, unit_decimal_count: 2 },
      },
    });
    const itemRow = (overrides: Record<string, unknown> = {}) => ({
      itemId: ITEM_ID,
      itemNameEn: 'A001',
      itemNameTa: null,
      itemCode: 'A001',
      itemSku: null,
      itemDefaultBarcode: null,
      itemGroupId: 'GRP-1',
      itemCategoryId: null,
      itemDefaultTaxId: null,
      itemRetailItem: false,
      itemAllowPromo: false,
      itemAllowFreight: true,
      itemAllowLoading: true,
      itemAllowLoyalty: false,
      itemAllowNegStock: false,
      itemIsService: false,
      itemWeighScale: false,
      itemBatchConfig: 0,
      itemInclTax: true,
      ...overrides,
    });
    const mockItemPricePrisma = (item: unknown, rows: unknown[]) => {
      Object.assign(prisma as unknown as Record<string, unknown>, {
        itemMaster: { ...prisma.itemMaster, findFirst: jest.fn().mockResolvedValue(item) },
        itemPriceMaster: { findMany: jest.fn().mockResolvedValue(rows) },
        // Plan 2026-11-05 §4.4 — the qty slabs of the priced unit (none here).
        itemQtyPrice: { findMany: jest.fn().mockResolvedValue([]) },
        godownLocation: { findFirst: jest.fn().mockResolvedValue(null) },
        // A godown-less rate falls back to the branch default (notes 51).
        branchMaster: { findFirst: jest.fn().mockResolvedValue(null) },
        taxRateMaster: { findFirst: jest.fn().mockResolvedValue(null) },
        company: { ...prisma.company, findFirst: jest.fn().mockResolvedValue(null) },
        custItemRate: { findFirst: jest.fn().mockResolvedValue(null) },
        itemReorder: { findFirst: jest.fn().mockResolvedValue(null) },
        // §1.7 — the stock figure is read off stock.stock_balance with one raw SUM.
        $queryRaw: jest.fn().mockResolvedValue([{ qty: null }]),
        saleLoadingCharge: { findMany: jest.fn().mockResolvedValue([]) },
        // resolveTaxLedgers reads the role catalog, the rate's overrides and
        // the ledger map; nothing mapped is a null ledger, not an error.
        accLedgerRole: {
          findMany: jest.fn(({ where }: { where: { alrRole: { in: string[] } } }) =>
            Promise.resolve(
              where.alrRole.in.map((alrRole) => ({
                alrRole,
                alrLabel: alrRole,
                alrBySupply: false,
                alrIsActive: true,
              })),
            ),
          ),
        },
        taxRateLedger: { findMany: jest.fn().mockResolvedValue([]) },
        accLedgerMap: { findMany: jest.fn().mockResolvedValue([]) },
      });
    };
    it('picks the lowest-slno price row as the base unit when slno numbering starts at 1', async () => {
      // item_unit_conversion numbers an item's units from 1, so the legacy
      // "base unit = slno 0" rule found nothing and the lookup 404'd.
      mockItemPricePrisma(itemRow(), [priceRow('IPM-2', 2, 250), priceRow('IPM-1', 1, 115)]);
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        price_level: 1,
      });
      expect(result.item_uc_id).toBe('IUC-1');
      expect(result.sales_price).toBe(115);
    });
    it('prefers the branch rate over the branch-less one pricing the same unit', async () => {
      // A NULL-branch row prices every branch, but the branch's own rate is the
      // more specific of the two and must not be shadowed by it.
      mockItemPricePrisma(itemRow(), [
        priceRow('IPM-BRANCH', 1, 115, 'BRANCH-1'),
        priceRow('IPM-ALL', 1, 0, null),
      ]);
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        branch_id: 'BRANCH-1',
        price_level: 1,
      });
      // Both rows price the same conversion, so the price is what tells them apart.
      expect(result.sales_price).toBe(115);
    });
    it('falls back to a branch-less rate for a unit the branch does not price', async () => {
      mockItemPricePrisma(itemRow(), [
        priceRow('IPM-BRANCH', 1, 115, 'BRANCH-1'),
        priceRow('IPM-ALL', 2, 250, null),
      ]);
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        branch_id: 'BRANCH-1',
        unit_id: 'UNIT-2',
        price_level: 1,
      });
      expect(result.item_uc_id).toBe('IUC-2');
      expect(result.sales_price).toBe(250);
    });
    it('meat shop step 5: an item with no stock of its own answers with its input’s stock and setting', async () => {
      mockItemPricePrisma(itemRow({ itemStockPolicy: 'NO_STOCK', itemAllowNegStock: false }), [
        priceRow('IPM-1', 1, 115),
      ]);
      const raw = prisma as unknown as { $queryRaw: jest.Mock };
      raw.$queryRaw.mockImplementation(async (s: TemplateStringsArray) => {
        const sql = s.join('');
        if (sql.includes('item_recipe_input')) {
          return [
            {
              item_id: ITEM_ID,
              item_name: 'BONELESS',
              line_no: 1,
              choice_no: 1,
              input_id: 'MEAT',
              input_name: 'CLEANED MEAT',
              unit_name: 'KG',
              base_iuc_id: 'IUC-M',
              qty: new Prisma.Decimal('1.4'),
            },
          ];
        }
        return sql.includes('allow_neg')
          ? [{ item_id: 'MEAT', allow_neg: true, qty: new Prisma.Decimal(42) }]
          : [{ qty: null }];
      });
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        price_level: 1,
        acccyear: '2026-2027',
      });
      expect(result).toMatchObject({
        stock: 30,
        allow_negative_stock: true,
        made_from: [
          { input_item_id: 'MEAT', input_name: 'CLEANED MEAT', unit_name: 'KG', qty_per_1: 1.4, input_stock: 42 },
        ],
      });
    });
    it('any other item has no made_from key', async () => {
      mockItemPricePrisma(itemRow({ itemStockPolicy: 'NORMAL' }), [priceRow('IPM-1', 1, 115)]);
      const result = await service.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1 });
      expect(result).not.toHaveProperty('made_from');
    });
    it('picks the highest-slno price row for a retail item', async () => {
      mockItemPricePrisma(itemRow({ itemRetailItem: true }), [
        priceRow('IPM-1', 1, 115),
        priceRow('IPM-2', 2, 250),
      ]);
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        price_level: 1,
      });
      expect(result.item_uc_id).toBe('IUC-2');
    });
    it('returns the to-base factor of the selected unit conversion row', async () => {
      mockItemPricePrisma(itemRow(), [priceRow('IPM-1', 1, 115), priceRow('IPM-2', 2, 250)]);
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        unit_id: 'UNIT-2',
        price_level: 1,
      });
      expect(result.item_uc_id).toBe('IUC-2');
      expect(result.base_unit_id).toBe('UNIT-BASE');
      expect(result.base_factor).toBe(2);
    });
    it("returns the item's item_incl_tax flag even when GST is not applicable", async () => {
      // The GST toggle zeroes the perc fields, but whether the item's stored
      // prices already include tax is the item's own property — it must survive.
      mockItemPricePrisma(itemRow({ itemInclTax: true }), [priceRow('IPM-1', 1, 115)]);
      const result = await service.getItemPriceLookup({
        item_id: ITEM_ID,
        company_id: 'COMP-1',
        price_level: 1,
      });
      expect(result.gst_rate).toBe(0);
      expect(result.item_incl_tax).toBe(true);
    });
    // Plan 2026-11-05 §4.4 — the additive qty_slabs key (B-01).
    describe('qty_slabs', () => {
      const BRANCH = 'BR-1';
      const slabRow = (overrides: Record<string, unknown> = {}) => ({
        iqpId: 'S-ALL',
        iqpCompanyId: null,
        iqpBranchId: null,
        iqpPartyId: null,
        iqpPriceLevel: null,
        iqpFromQty: new Prisma.Decimal(10),
        iqpToQty: null,
        iqpPriceMode: 'P',
        iqpDiscPct: new Prisma.Decimal(2),
        iqpFlatOff: null,
        iqpPrice: null,
        iqpIsTaxIncl: false,
        iqpEffectiveFrom: new Date('2026-01-01T00:00:00Z'),
        iqpEffectiveTo: null,
        iqpIsActive: true,
        iqpModifiedOn: new Date('2026-01-01T00:00:00Z'),
        ...overrides,
      });
      const slabsAre = (rows: unknown[]) =>
        Object.assign(prisma as unknown as Record<string, unknown>, {
          itemQtyPrice: { findMany: jest.fn().mockResolvedValue(rows) },
        });

      it('lists the slabs of the priced unit that apply, most specific first, as snake_case', async () => {
        mockItemPricePrisma(itemRow(), [priceRow('IPM-1', 1, 115)]);
        slabsAre([
          slabRow(),
          slabRow({ iqpId: 'S-BRANCH', iqpBranchId: BRANCH, iqpFromQty: new Prisma.Decimal(20) }),
          slabRow({ iqpId: 'S-OTHER-BRANCH', iqpBranchId: 'BR-9' }),
          slabRow({ iqpId: 'S-LEVEL-2', iqpPriceLevel: 2 }),
          slabRow({ iqpId: 'S-LATER', iqpEffectiveFrom: new Date('2099-01-01T00:00:00Z') }),
        ]);
        const result = await service.getItemPriceLookup({
          item_id: ITEM_ID,
          price_level: 1,
          branch_id: BRANCH,
          doc_date: '2026-11-06',
        });
        expect(result.qty_slabs.map((s) => s.iqp_id)).toEqual(['S-BRANCH', 'S-ALL']);
        expect(result.qty_slabs[0]).toEqual({
          iqp_id: 'S-BRANCH',
          from_qty: 20,
          to_qty: null,
          price_mode: 'P',
          disc_pct: 2,
          flat_off: null,
          price: null,
          is_tax_incl: false,
          price_level: null,
          party_id: null,
          branch_id: BRANCH,
          company_id: null,
          effective_from: '2026-01-01',
          effective_to: null,
          specificity: 2,
        });
        const { where } = (prisma as unknown as { itemQtyPrice: { findMany: jest.Mock } })
          .itemQtyPrice.findMany.mock.calls[0][0] as { where: Record<string, unknown> };
        expect(where).toEqual({
          iqpItemId: ITEM_ID,
          iqpItemUnitId: 'IUC-1',
          iqpIsDeleted: false,
          iqpIsActive: true,
        });
      });

      it('gives a line at level 5 / 6 / 7 no slab, and reads none', async () => {
        mockItemPricePrisma(itemRow(), [priceRow('IPM-1', 1, 115)]);
        slabsAre([slabRow()]);
        const result = await service.getItemPriceLookup({ item_id: ITEM_ID, price_level: 5 });
        expect(result.qty_slabs).toEqual([]);
        expect(
          (prisma as unknown as { itemQtyPrice: { findMany: jest.Mock } }).itemQtyPrice.findMany,
        ).not.toHaveBeenCalled();
      });

      it('is empty when sales.apply_qty_prices is off, read only when a slab applies', async () => {
        const settings = { resolveEffective: jest.fn() };
        const withSettings = new MasterLookupService(
          prisma as unknown as PrismaService,
          pg as never,
          settings as never,
        );
        mockItemPricePrisma(itemRow(), [priceRow('IPM-1', 1, 115)]);
        slabsAre([]);
        await withSettings.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1 });
        expect(settings.resolveEffective).not.toHaveBeenCalled();

        slabsAre([slabRow()]);
        settings.resolveEffective.mockResolvedValue([
          { asdKey: 'sales.apply_qty_prices', value: 'false' },
        ]);
        expect(
          (await withSettings.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1 })).qty_slabs,
        ).toEqual([]);
        settings.resolveEffective.mockResolvedValue([
          { asdKey: 'sales.apply_qty_prices', value: 'true' },
        ]);
        expect(
          (await withSettings.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1 })).qty_slabs,
        ).toHaveLength(1);
      });
    });
    // Sales Bill rework R2 (addendum §5.2 S2 / S3).
    describe('R2: the godown of another branch (C8 a), batch_lots, last_sale', () => {
      const CBE = 'BRANCH-CBE';
      const godowns: Record<string, { gdlId: string; gdlBranchId: string; gdlName: string }> = {
        'G-CBE-MAIN': { gdlId: 'G-CBE-MAIN', gdlBranchId: CBE, gdlName: 'Main' },
        'G-CBE-2': { gdlId: 'G-CBE-2', gdlBranchId: CBE, gdlName: 'Back store' },
        'G-CHN': { gdlId: 'G-CHN', gdlBranchId: 'BRANCH-CHN', gdlName: 'Chennai' },
      };
      type RawCall = [readonly string[], ...unknown[]];
      let raw: (sql: string, args: unknown[]) => unknown[];
      const setUp = (rowGodown: string | null) => {
        mockItemPricePrisma(itemRow(), [{ ...priceRow('IPM-1', 1, 115), ipmGodownId: rowGodown }]);
        const p = prisma as unknown as Record<string, unknown>;
        p.godownLocation = {
          findMany: jest.fn(({ where }: { where: { gdlId: { in: string[] } } }) =>
            Promise.resolve(where.gdlId.in.map((id) => godowns[id]).filter(Boolean)),
          ),
          findFirst: jest.fn(({ where }: { where: { gdlId: string } }) =>
            Promise.resolve(godowns[where.gdlId] ?? null),
          ),
        };
        p.branchMaster = {
          findFirst: jest.fn().mockResolvedValue({ brDefaultGodownId: 'G-CBE-MAIN' }),
        };
        raw = () => [{ qty: null }];
        p.$queryRaw = jest.fn((sql: readonly string[], ...args: unknown[]) =>
          Promise.resolve(raw(sql.join('?'), args)),
        );
      };
      const rawCalls = () =>
        ((prisma as unknown as { $queryRaw: jest.Mock }).$queryRaw.mock.calls as RawCall[]).map(
          ([sql, ...args]) => ({ sql: sql.join('?'), args }),
        );
      const ask = (over: Record<string, unknown> = {}) =>
        service.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1, ...over });

      it('A2: godown_id of another branch → this branch default', async () => {
        setUp(null);
        const r = await ask({ branch_id: CBE, godown_id: 'G-CHN' });
        expect(r.godown_id).toBe('G-CBE-MAIN');
        expect(r.godown_name).toBe('Main');
      });

      it('A1: the price row godown of another branch → this branch default', async () => {
        setUp('G-CHN');
        expect((await ask({ branch_id: CBE })).godown_id).toBe('G-CBE-MAIN');
      });

      it("a foreign godown_id skips to the price row's own-branch godown, in the old order", async () => {
        setUp('G-CBE-2');
        expect((await ask({ branch_id: CBE, godown_id: 'G-CHN' })).godown_id).toBe('G-CBE-2');
      });

      it('a godown of this branch stands, explicit first', async () => {
        setUp('G-CBE-MAIN');
        expect((await ask({ branch_id: CBE, godown_id: 'G-CBE-2' })).godown_id).toBe('G-CBE-2');
      });

      it('without branch_id the rule is as before (no branch read)', async () => {
        setUp('G-CHN');
        const r = await ask({ godown_id: 'G-CHN' });
        expect(r.godown_id).toBe('G-CHN');
        const gl = (prisma as unknown as { godownLocation: { findMany: jest.Mock } })
          .godownLocation;
        expect(gl.findMany).not.toHaveBeenCalled();
      });

      it('A3: batch_lots counts the grid 248 rows at the branch; 0 and no read without branch_id', async () => {
        setUp(null);
        raw = (sql) => (sql.includes('slt_key_batch') ? [{ n: 2 }] : [{ qty: null }]);
        expect((await ask({ branch_id: CBE, company_id: 'COMP-1' })).batch_lots).toBe(2);
        const lots = rawCalls().find((c) => c.sql.includes('slt_key_batch'));
        expect(lots?.sql).toContain("s.sbl_bucket = 'SALEABLE'");
        expect(lots?.sql).toContain('HAVING SUM(s.sbl_available_qty) > 0');
        expect(lots?.sql).toContain('g.gdl_branch_id = ?::uuid');
        setUp(null);
        raw = (sql) => (sql.includes('slt_key_batch') ? [{ n: 9 }] : [{ qty: null }]);
        expect((await ask({ company_id: 'COMP-1' })).batch_lots).toBe(0);
        expect(rawCalls().some((c) => c.sql.includes('slt_key_batch'))).toBe(false);
      });

      it('last_sale is not sent unless asked', async () => {
        setUp(null);
        const r = await ask({ branch_id: CBE, company_id: 'COMP-1', customer_id: 'CUST-1' });
        expect('last_sale' in r).toBe(false);
      });

      it('A4: last_sale=true without a customer (or a company) → null, no read', async () => {
        setUp(null);
        expect((await ask({ company_id: 'COMP-1', last_sale: true })).last_sale).toBeNull();
        expect((await ask({ customer_id: 'CUST-1', last_sale: true })).last_sale).toBeNull();
        expect(rawCalls().some((c) => c.sql.includes('sbi_is_free'))).toBe(false);
      });

      it('A4: last_sale=true → the newest posted sale, figures as numbers', async () => {
        setUp(null);
        raw = (sql) =>
          sql.includes('sbi_is_free')
            ? [
                {
                  bill_id: 'SB-1',
                  bill_acc_year: '2026-2027',
                  bill_refno: 'bil05661',
                  bill_date: '2026-12-18',
                  rate: new Prisma.Decimal('118.00'),
                  qty: new Prisma.Decimal('2.000'),
                  unit_id: 'IUC-1',
                  unit_name: 'PCS',
                  disc_perc: new Prisma.Decimal('0'),
                },
              ]
            : [{ qty: null }];
        const r = await ask({ company_id: 'COMP-1', customer_id: 'CUST-1', last_sale: true });
        expect(r.last_sale).toEqual({
          bill_id: 'SB-1',
          bill_acc_year: '2026-2027',
          bill_refno: 'bil05661',
          bill_date: '2026-12-18',
          rate: 118,
          qty: 2,
          unit_id: 'IUC-1',
          unit_name: 'PCS',
          disc_perc: 0,
        });
        const q = rawCalls().find((c) => c.sql.includes('sbi_is_free'));
        expect(q?.sql).toContain("b.sb_status = 'POSTED'");
        expect(q?.sql).toContain('ORDER BY b.sb_bill_date DESC, b.sb_bill_slno DESC NULLS LAST');
        expect(q?.args).toEqual(['COMP-1', 'CUST-1', ITEM_ID]);
      });

      it('A4: last_sale=true with no such bill → null', async () => {
        setUp(null);
        raw = (sql) => (sql.includes('sbi_is_free') ? [] : [{ qty: null }]);
        expect(
          (await ask({ company_id: 'COMP-1', customer_id: 'CUST-1', last_sale: true })).last_sale,
        ).toBeNull();
      });

      // R2 A5b: the textile lot CBE26-00301 on dev — MRP 550 / sale price 450 on stock_lot,
      // its item priced only by a 0 headline (no bucket row).
      describe('A5b: a held lot whose bucket has no price row', () => {
        const LOT = 'LOT-550-450';
        const lotSetUp = () => {
          setUp(null);
          const p = prisma as unknown as Record<string, unknown>;
          p.stockLot = {
            findFirst: jest.fn().mockResolvedValue({
              sltMrp: new Prisma.Decimal(550),
              sltSalePrice: new Prisma.Decimal(450),
            }),
          };
          // the item's policy tracks MRP and sale price (signature BMS)
          raw = (sql) =>
            sql.includes('stp_track_mrp')
              ? [{ ord: BigInt(1), trackMrp: true, trackSalePrice: true }]
              : sql.includes('sbl_mrp')
                ? [{ mrp: new Prisma.Decimal(550), salePrice: new Prisma.Decimal(450), qty: 20 }]
                : [{ qty: null }];
        };

        it("answers the lot's MRP and its sale price (LOT), and lists no buckets", async () => {
          lotSetUp();
          const r = await ask({ branch_id: CBE, company_id: 'COMP-1', lot_id: LOT });
          expect(r).toMatchObject({
            sales_price: 450,
            max_price: 550,
            price_source: 'LOT',
            price_row_id: 'IPM-1',
            buckets: [],
          });
          // the bucket list's stock read is skipped for a lot line
          expect(rawCalls().some((c) => c.sql.includes('GROUP BY b.sbl_mrp'))).toBe(false);
        });

        it('levels B–D take the lot’s sale price too (owner 19-12); 5 its MRP; 6 / 7 the headline’s', async () => {
          lotSetUp();
          const at = (price_level: number) =>
            ask({ branch_id: CBE, company_id: 'COMP-1', lot_id: LOT, price_level });
          for (const level of [2, 3, 4]) {
            expect(await at(level)).toMatchObject({
              sales_price: 450,
              max_price: 550,
              price_source: 'LOT',
            });
          }
          expect(await at(5)).toMatchObject({ sales_price: 550, price_source: 'LOT' });
          expect(await at(6)).toMatchObject({
            sales_price: 0,
            max_price: 550,
            price_source: 'MASTER',
          });
        });

        it('without a lot the line still lists the buckets and prices off the headline', async () => {
          lotSetUp();
          const r = await ask({ branch_id: CBE, company_id: 'COMP-1' });
          expect(r).toMatchObject({ sales_price: 115, max_price: 0, price_source: 'MASTER' });
          expect(r.buckets).toHaveLength(1);
        });

        it('R2 review m2 / m3: a LOT answer has min_price 0 and no qty slab; without the lot both stand', async () => {
          lotSetUp();
          const p = prisma as unknown as Record<string, unknown>;
          p.itemPriceMaster = {
            findMany: jest
              .fn()
              .mockResolvedValue([{ ...priceRow('IPM-1', 1, 115), ipmMinPrice: 100 }]),
          };
          const slab = {
            iqpId: 'S-ALL',
            iqpCompanyId: null,
            iqpBranchId: null,
            iqpPartyId: null,
            iqpPriceLevel: null,
            iqpFromQty: new Prisma.Decimal(10),
            iqpToQty: null,
            iqpPriceMode: 'P',
            iqpDiscPct: new Prisma.Decimal(2),
            iqpFlatOff: null,
            iqpPrice: null,
            iqpIsTaxIncl: false,
            iqpEffectiveFrom: new Date('2026-01-01T00:00:00Z'),
            iqpEffectiveTo: null,
            iqpIsActive: true,
            iqpModifiedOn: new Date('2026-01-01T00:00:00Z'),
          };
          const slabRead = jest.fn().mockResolvedValue([slab]);
          p.itemQtyPrice = { findMany: slabRead };
          const lot = await ask({ branch_id: CBE, company_id: 'COMP-1', lot_id: LOT });
          expect(lot).toMatchObject({ sales_price: 450, price_source: 'LOT', min_price: 0 });
          expect(lot.qty_slabs).toEqual([]);
          expect(slabRead).not.toHaveBeenCalled();
          // the same item without the lot: the headline's minimum and the slab
          const plain = await ask({ branch_id: CBE, company_id: 'COMP-1', doc_date: '2026-12-19' });
          expect(plain).toMatchObject({ sales_price: 115, price_source: 'MASTER', min_price: 100 });
          expect(plain.qty_slabs.map((s) => s.iqp_id)).toEqual(['S-ALL']);
        });

        it('R2 review m7: allow_sales is the item’s item_allow_sales', async () => {
          lotSetUp();
          const p = prisma as unknown as { itemMaster: Record<string, unknown> };
          p.itemMaster.findFirst = jest.fn().mockResolvedValue(itemRow({ itemAllowSales: false }));
          expect((await ask({ branch_id: CBE })).allow_sales).toBe(false);
          p.itemMaster.findFirst = jest.fn().mockResolvedValue(itemRow({ itemAllowSales: true }));
          expect((await ask({ branch_id: CBE })).allow_sales).toBe(true);
        });
      });
    });
    describe('loading charge resolution', () => {
      const COMPANY_ID = 'COMP-1';
      const BRANCH_ID = 'BRANCH-1';
      /** A sale_loading_charges row as the resolution reads it (the query has already matched the weight). */
      const slab = (
        ilcId: string,
        ilcLoadChrg: number | null,
        scope: { comp?: string | null; branch?: string | null } = {},
      ) => ({
        ilcId,
        ilcCompId: scope.comp === undefined ? COMPANY_ID : scope.comp,
        ilcBranchId: scope.branch === undefined ? BRANCH_ID : scope.branch,
        ilcLoadChrg,
      });
      /**
       * The conversion's per-unit UOM weight is the only weight the slab match
       * runs against — the lookup takes none from the caller — so every `auto`
       * case sets it here rather than passing a weight in the query.
       */
      const withUomWeight = (row: ReturnType<typeof priceRow>, iucUomWeight: number) => ({
        ...row,
        itemUnitConversion: { ...row.itemUnitConversion, iucUomWeight },
      });
      const slabQuery = () =>
        (prisma as unknown as { saleLoadingCharge: { findMany: jest.Mock } }).saleLoadingCharge
          .findMany;
      const mockSlabs = (rows: unknown[]) => {
        slabQuery().mockResolvedValue(rows);
      };
      /** The where clause the slab query actually ran with — the scoping and the weight match are asserted on it directly. */
      type SlabWhere = {
        ilcIsDeleted: boolean;
        ilcIsActive: boolean;
        ilcFromWeight: { lte: { toString: () => string } };
        ilcToWeight: { gt: { toString: () => string } };
        AND: unknown[];
      };
      const slabWhere = () => (slabQuery().mock.calls[0] as [{ where: SlabWhere }])[0].where;
      const lookup = (query: Record<string, unknown>) =>
        service.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1, ...query });

      it('resolves nothing and reads no slab for manual', async () => {
        mockItemPricePrisma(itemRow(), [
          withUomWeight({ ...priceRow('IPM-1', 1, 115), ipmLoadingCharge: 99 }, 500),
        ]);
        const result = await lookup({
          loading_type: 'manual',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        expect(result.loading_charge).toBeNull();
        expect(result.resolved_weight).toBeNull();
        expect(slabQuery()).not.toHaveBeenCalled();
      });
      it('treats an omitted loading_type as manual, so a caller that never sent one is unchanged', async () => {
        mockItemPricePrisma(itemRow(), [priceRow('IPM-1', 1, 115)]);
        const result = await lookup({ company_id: COMPANY_ID, branch_id: BRANCH_ID });
        expect(result.loading_charge).toBeNull();
        expect(slabQuery()).not.toHaveBeenCalled();
      });
      it('returns the item price master charge as stored for item_basis, weight ignored', async () => {
        mockItemPricePrisma(itemRow(), [
          withUomWeight({ ...priceRow('IPM-1', 1, 115), ipmLoadingCharge: 42.75 }, 500),
        ]);
        const result = await lookup({ loading_type: 'item_basis' });
        expect(result.loading_charge).toBe(42.75);
        expect(result.resolved_weight).toBeNull();
        expect(slabQuery()).not.toHaveBeenCalled();
      });
      it('reports an unset item_basis charge as null, not 0', async () => {
        // ipm_loading_charge is NOT NULL DEFAULT 0, so a stored 0 is how "never
        // configured" looks — it must not reach the screen as a real 0 charge.
        mockItemPricePrisma(itemRow(), [{ ...priceRow('IPM-1', 1, 115), ipmLoadingCharge: 0 }]);
        const result = await lookup({ loading_type: 'item_basis' });
        expect(result.loading_charge).toBeNull();
        expect(result.loading_charge).not.toBe(0);
      });
      it('returns the matched slab charge for auto', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 145.5)]);
        mockSlabs([slab('ILC-1', 250)]);
        const result = await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        expect(result.loading_charge).toBe(250);
        expect(result.resolved_weight).toBe(145.5);
      });
      it('matches slabs half-open, so a boundary weight opens one slab and closes none', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 100)]);
        await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        const where = slabWhere();
        // from <= 100 < to: the 0–100 slab excludes 100, the 100–200 slab takes it.
        expect(where.ilcFromWeight.lte.toString()).toBe('100');
        expect(where.ilcToWeight.gt.toString()).toBe('100');
      });
      it('excludes soft-deleted and inactive slabs in the query, not after the fetch', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 50)]);
        await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        const where = slabWhere();
        expect(where.ilcIsDeleted).toBe(false);
        expect(where.ilcIsActive).toBe(true);
      });
      it('scopes the slab query to the caller company and branch', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 50)]);
        await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        const where = slabWhere();
        // A NULL leg is the master's "applies to all" scope, never another tenant.
        expect(where.AND).toEqual([
          { OR: [{ ilcCompId: COMPANY_ID }, { ilcCompId: null }] },
          { OR: [{ ilcBranchId: BRANCH_ID }, { ilcBranchId: null }] },
        ]);
      });
      it('prefers the branch slab over the company-wide one when both match', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 145.5)]);
        // Company-wide row first, so the pick is the specificity rule and not the order.
        mockSlabs([slab('ILC-COMPANY', 100, { branch: null }), slab('ILC-BRANCH', 250)]);
        const result = await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        // The branch slab's charge, not the company-wide 100.
        expect(result.loading_charge).toBe(250);
      });
      it('returns a null charge, never 0, when no slab covers the weight', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 9999)]);
        mockSlabs([]);
        const result = await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
        });
        expect(result.loading_charge).toBeNull();
        expect(result.loading_charge).not.toBe(0);
        expect(result.resolved_weight).toBe(9999);
      });
      it("matches on the UOM weight of the selected unit, not the item's first conversion", async () => {
        // The slab is matched per unit: a 5 KG pack and a 60 KG pack of the same
        // item land in different slabs, so the weight has to follow the unit the
        // rate was picked for and not whichever conversion sorts first.
        mockItemPricePrisma(itemRow(), [
          withUomWeight(priceRow('IPM-1', 1, 115), 5),
          withUomWeight(priceRow('IPM-2', 2, 250), 60),
        ]);
        mockSlabs([slab('ILC-1', 250)]);
        const result = await lookup({
          loading_type: 'auto',
          company_id: COMPANY_ID,
          branch_id: BRANCH_ID,
          unit_id: 'UNIT-2',
        });
        expect(result.resolved_weight).toBe(60);
      });
      it('carries the UOM weight through as a Decimal, not a binary float', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 48.505)]);
        mockSlabs([slab('ILC-1', 250)]);
        await lookup({ loading_type: 'auto', company_id: COMPANY_ID, branch_id: BRANCH_ID });
        // The query compares against 48.505 exactly — no float tail reaches the numeric.
        const where = slabWhere();
        expect(where.ilcFromWeight.lte.toString()).toBe('48.505');
        expect(where.ilcToWeight.gt.toString()).toBe('48.505');
      });
      // A unit with no UOM weight has nothing to match a slab on. It used to
      // 400 the whole lookup, which blocked item pick on loading auto; now it
      // resolves as manual does and the user types the charge in.
      it('resolves a weightless unit under auto as manual, without a 400', async () => {
        mockItemPricePrisma(itemRow(), [
          { ...withUomWeight(priceRow('IPM-1', 1, 115), 0), ipmLoadingCharge: 40 },
        ]);
        const scope = { company_id: COMPANY_ID, branch_id: BRANCH_ID };
        const auto = await lookup({ ...scope, loading_type: 'auto' });
        expect(auto.loading_charge).toBeNull();
        expect(auto.resolved_weight).toBeNull();
        expect(slabQuery()).not.toHaveBeenCalled();
        const manual = await lookup({ ...scope, loading_type: 'manual' });
        expect(auto).toEqual(manual);
      });
      it('rejects auto without the company and branch scope the slab match needs', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 145.5)]);
        await expect(lookup({ loading_type: 'auto' })).rejects.toBeInstanceOf(BadRequestException);
        await expect(
          lookup({ loading_type: 'auto', company_id: COMPANY_ID }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(slabQuery()).not.toHaveBeenCalled();
      });
      it('returns the same keys in all three modes', async () => {
        mockItemPricePrisma(itemRow(), [withUomWeight(priceRow('IPM-1', 1, 115), 145.5)]);
        mockSlabs([slab('ILC-1', 250)]);
        const scope = { company_id: COMPANY_ID, branch_id: BRANCH_ID };
        const manual = await lookup({ ...scope, loading_type: 'manual' });
        const itemBasis = await lookup({ ...scope, loading_type: 'item_basis' });
        const auto = await lookup({ ...scope, loading_type: 'auto' });
        expect(Object.keys(itemBasis)).toEqual(Object.keys(manual));
        expect(Object.keys(auto)).toEqual(Object.keys(manual));
      });
    });
    describe('freight charge resolution', () => {
      const withFreight = (row: ReturnType<typeof priceRow>, ipmFreightCharge: number) => ({
        ...row,
        ipmFreightCharge,
      });
      const lookup = (query: Record<string, unknown>) =>
        service.getItemPriceLookup({ item_id: ITEM_ID, price_level: 1, ...query });

      it('resolves nothing for manual, even with a charge on the price row', async () => {
        mockItemPricePrisma(itemRow(), [withFreight(priceRow('IPM-1', 1, 115), 120)]);
        const result = await lookup({ freight_type: 'manual' });
        expect(result.freight_charge).toBeNull();
      });
      it('treats an omitted freight_type as manual, so a caller that never sent one is unchanged', async () => {
        mockItemPricePrisma(itemRow(), [withFreight(priceRow('IPM-1', 1, 115), 120)]);
        const result = await lookup({});
        expect(result.freight_charge).toBeNull();
      });
      it('returns ipm_freight_charge as stored for item_basis', async () => {
        mockItemPricePrisma(itemRow(), [withFreight(priceRow('IPM-1', 1, 115), 120.5)]);
        const result = await lookup({ freight_type: 'item_basis' });
        expect(result.freight_charge).toBe(120.5);
      });
      it('reports an unset item_basis charge as null, not 0', async () => {
        // ipm_freight_charge is NOT NULL DEFAULT 0, so a stored 0 is how "never
        // configured" looks — it must not reach the screen as a real 0 charge.
        mockItemPricePrisma(itemRow(), [withFreight(priceRow('IPM-1', 1, 115), 0)]);
        const result = await lookup({ freight_type: 'item_basis' });
        expect(result.freight_charge).toBeNull();
        expect(result.freight_charge).not.toBe(0);
      });
      it('reads the charge off the selected unit rate, not the first price row', async () => {
        mockItemPricePrisma(itemRow(), [
          withFreight(priceRow('IPM-1', 1, 115), 20),
          withFreight(priceRow('IPM-2', 2, 250), 90),
        ]);
        const result = await lookup({ freight_type: 'item_basis', unit_id: 'UNIT-2' });
        expect(result.freight_charge).toBe(90);
      });
      it('does not let item_allow_freight gate the resolution — add_freight rides along separately', async () => {
        mockItemPricePrisma(itemRow({ itemAllowFreight: false }), [
          withFreight(priceRow('IPM-1', 1, 115), 120),
        ]);
        const result = await lookup({ freight_type: 'item_basis' });
        expect(result.freight_charge).toBe(120);
        expect(result.add_freight).toBe(false);
      });
      // auto = the distance bands, which the lookup has no distance for: the
      // client applies the band, so no per-item charge comes back — the same
      // null manual answers, never the price row's own charge.
      it('resolves nothing for auto, even with a charge on the price row', async () => {
        mockItemPricePrisma(itemRow(), [withFreight(priceRow('IPM-1', 1, 115), 120)]);
        const result = await lookup({ freight_type: 'auto' });
        expect(result.freight_charge).toBeNull();
      });
      it('leaves loading alone under freight auto — each mode resolves its own key', async () => {
        mockItemPricePrisma(itemRow(), [
          { ...withFreight(priceRow('IPM-1', 1, 115), 120), ipmLoadingCharge: 15 },
        ]);
        const result = await lookup({ freight_type: 'auto', loading_type: 'item_basis' });
        expect(result.freight_charge).toBeNull();
        expect(result.loading_charge).toBe(15);
      });
      it('returns the same keys in all three modes', async () => {
        mockItemPricePrisma(itemRow(), [withFreight(priceRow('IPM-1', 1, 115), 120)]);
        const manual = await lookup({ freight_type: 'manual' });
        const itemBasis = await lookup({ freight_type: 'item_basis' });
        const auto = await lookup({ freight_type: 'auto' });
        expect(Object.keys(itemBasis)).toEqual(Object.keys(manual));
        expect(Object.keys(auto)).toEqual(Object.keys(manual));
        expect(auto).toEqual(manual);
      });
    });
    describe('refreshItemPriceLookup (unit cycling)', () => {
      type ConversionRow = { iucId: string; iucUnitId: string; iucIsDeleted: boolean };
      const conversion = (slno: number, isDeleted = false): ConversionRow => ({
        iucId: `IUC-${slno}`,
        iucUnitId: `UNIT-${slno}`,
        iucIsDeleted: isDeleted,
      });
      /**
       * Stands in for item_unit_conversion, honouring the soft-delete filter of
       * the where clause so the cycle order is tested against what the query
       * would actually return.
       */
      const mockConversions = (rows: ConversionRow[]) => {
        const findMany = jest
          .fn()
          .mockImplementation(({ where }: { where: { iucIsDeleted?: boolean } }) =>
            Promise.resolve(
              where.iucIsDeleted === false ? rows.filter((row) => !row.iucIsDeleted) : rows,
            ),
          );
        Object.assign(prisma as unknown as Record<string, unknown>, {
          itemUnitConversion: { findMany },
        });
        return findMany;
      };
      const refresh = (iucId: string) =>
        service.refreshItemPriceLookup({ item_id: ITEM_ID, iuc_id: iucId });
      it('returns the second conversion when the first one is selected', async () => {
        mockConversions([conversion(1), conversion(2), conversion(3)]);
        const result = await refresh('IUC-1');
        expect(result).toEqual({ item_id: ITEM_ID, iuc_id: 'IUC-2' });
      });
      it('wraps around to the first conversion when the last one is selected', async () => {
        mockConversions([conversion(1), conversion(2), conversion(3)]);
        const result = await refresh('IUC-3');
        expect(result.iuc_id).toBe('IUC-1');
      });
      it('returns the requested conversion when the item has only one', async () => {
        mockConversions([conversion(1)]);
        const result = await refresh('IUC-1');
        expect(result.iuc_id).toBe('IUC-1');
      });
      it('falls back to the first conversion when the requested one is not the item’s', async () => {
        mockConversions([conversion(1), conversion(2)]);
        const result = await refresh('IUC-OTHER-ITEM');
        expect(result.iuc_id).toBe('IUC-1');
      });
      it('returns the requested conversion when the item has no conversion rows', async () => {
        mockConversions([]);
        const result = await refresh('IUC-2');
        expect(result.iuc_id).toBe('IUC-2');
      });
      it('skips soft-deleted conversion rows in the cycle order', async () => {
        const findMany = mockConversions([conversion(1), conversion(2, true), conversion(3)]);
        const result = await refresh('IUC-1');

        expect(result.iuc_id).toBe('IUC-3');
        expect(findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { iucItemId: ITEM_ID, iucIsDeleted: false },
            orderBy: [{ iucUnitSlno: 'asc' }, { iucId: 'asc' }],
          }),
        );
      });
      it('cycles in the item’s unit order, not by to-base factor', async () => {
        // An item whose extra units are fractions of base (1 KG, 0.5 KG, 0.1 KG)
        // sorts factor-ascending in the exact reverse of its configured list, so
        // ordering the cycle by factor would step backwards — from the first
        // unit straight to the third.
        const findMany = mockConversions([conversion(1), conversion(2), conversion(3)]);
        await refresh('IUC-1');
        const { orderBy } = findMany.mock.calls[0][0] as { orderBy: Record<string, string>[] };
        expect(orderBy[0]).toEqual({ iucUnitSlno: 'asc' });
        expect(JSON.stringify(orderBy)).not.toContain('iucToBaseFactor');
      });
      it('steps the cycle for a caller still holding a raw unit_id', async () => {
        mockConversions([conversion(1), conversion(2)]);
        const result = await refresh('UNIT-1');
        expect(result.iuc_id).toBe('IUC-2');
      });
      it('reads no price row at all', async () => {
        // The cycle answers from item_unit_conversion alone — the screen
        // re-reads /item-price itself, with its own scope.
        mockItemPricePrisma(itemRow(), [priceRow('IPM-1', 1, 115), priceRow('IPM-2', 2, 250)]);
        mockConversions([conversion(1), conversion(2)]);
        await refresh('IUC-1');
        const priceTables = prisma as unknown as {
          itemPriceMaster: { findMany: jest.Mock };
          itemMaster: { findFirst: jest.Mock };
        };
        expect(priceTables.itemPriceMaster.findMany).not.toHaveBeenCalled();
        expect(priceTables.itemMaster.findFirst).not.toHaveBeenCalled();
      });
    });
  });
  describe('getDocumentByNumber', () => {
    const COMPANY_ID = '11111111-1111-1111-1111-111111111111';
    const BRANCH_ID = '22222222-2222-2222-2222-222222222222';
    /** The shape the assertions read back off the stubbed delegate. */
    type FindFirstArgs = {
      where: Record<string, unknown> & { OR: unknown[] };
      orderBy: Record<string, string>[];
    };
    /** Stubs one document delegate and hands back its findFirst mock. */
    const mockDocument = (delegate: string, row: unknown) => {
      const findFirst = jest.fn<Promise<unknown>, [FindFirstArgs]>().mockResolvedValue(row);
      Object.assign(prisma as unknown as Record<string, unknown>, { [delegate]: { findFirst } });
      return findFirst;
    };
    const billRow = {
      sbId: 'SB-1',
      sbCompanyId: COMPANY_ID,
      sbBranchId: BRANCH_ID,
      sbAccYear: '2025-2026',
    };
    const lookup = (module: DocumentLookupModuleKey, orderNo: string) =>
      service.getDocumentByNumber({ module, orderNo, companyId: COMPANY_ID, branchId: BRANCH_ID });
    it('resolves a sale bill number into its id and accounting year', async () => {
      const findFirst = mockDocument('saleBill', billRow);
      const result = await lookup('saleBill', 'INV-0007');
      expect(result).toEqual({
        orderId: 'SB-1',
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        accYear: '2025-2026',
      });
      const { where } = findFirst.mock.calls[0][0];
      expect(where).toMatchObject({
        sbCompanyId: COMPANY_ID,
        sbBranchId: BRANCH_ID,
        sbIsDeleted: false,
      });
    });
    it('trims the padding a CHAR(9) accounting year comes back with', async () => {
      mockDocument('saleBill', { ...billRow, sbAccYear: '2025-2026 ' });
      await expect(lookup('saleBill', 'INV-0007')).resolves.toMatchObject({
        accYear: '2025-2026',
      });
    });
    it('matches the serial as well when the number is all digits', async () => {
      const findFirst = mockDocument('saleOrder', {
        soId: 'SO-1',
        soCompanyId: COMPANY_ID,
        soBranchId: BRANCH_ID,
        soAccYear: '2025-2026',
      });
      await lookup('saleOrder', '42');
      const { where } = findFirst.mock.calls[0][0];
      expect(where.OR).toEqual([{ soOrderRefno: '42' }, { soOrderSlno: 42n }]);
    });
    it('matches the refno only when the number is not a serial', async () => {
      const findFirst = mockDocument('saleQuotation', {
        sqId: 'SQ-1',
        sqCompanyId: COMPANY_ID,
        sqBranchId: BRANCH_ID,
        sqAccYear: '2025-2026',
      });
      await lookup('saleQuotation', 'quo00042');
      const { where } = findFirst.mock.calls[0][0];
      expect(where.OR).toEqual([{ sqQuoteRefno: 'quo00042' }]);
    });
    it('does not push a number wider than BIGINT at the serial column', async () => {
      // Prisma throws on an out-of-range BigInt; the caller gets a clean 404
      // instead of a 500 for a number no row could be carrying.
      const findFirst = mockDocument('saleBill', null);
      await expect(lookup('saleBill', '9'.repeat(25))).rejects.toBeInstanceOf(NotFoundException);
      const { where } = findFirst.mock.calls[0][0];
      expect(where.OR).toEqual([{ sbBillRefno: '9'.repeat(25) }]);
    });
    it('takes the newest year, then the newest revision, for a repeated quotation number', async () => {
      const findFirst = mockDocument('saleQuotation', {
        sqId: 'SQ-2',
        sqCompanyId: COMPANY_ID,
        sqBranchId: BRANCH_ID,
        sqAccYear: '2026-2027',
      });
      await lookup('saleQuotation', 'quo00042');
      const { orderBy } = findFirst.mock.calls[0][0];
      expect(orderBy.slice(0, 2)).toEqual([{ sqAccYear: 'desc' }, { sqRevisionNo: 'desc' }]);
    });
    it('404s when no document carries the number', async () => {
      mockDocument('saleOrder', null);
      await expect(lookup('saleOrder', 'NOPE')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
  describe('getItemByBarcode', () => {
    const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
    const BRANCH_ID = '44444444-4444-4444-8444-444444444444';
    const ITEM_ID = '22222222-2222-4222-8222-222222222222';
    const UNIT_ID = '33333333-3333-4333-8333-333333333333';
    const itemRow = {
      itemId: ITEM_ID,
      itemNameEn: 'Sugar 1kg',
      itemBatchConfig: 0,
      itemAllowSales: true,
      itemIsActive: true,
      itemWeighScale: false,
    };
    type ScopeClause = {
      OR: Array<{ itemCompanyId?: string | null; itemBranchId?: string | null }>;
    };
    type ItemWhere = { itemId: string; itemIsDeleted: false; AND?: ScopeClause[] };
    let itemEanCode: { findFirst: jest.Mock };
    let itemMaster: { findFirst: jest.Mock };
    const itemWhere = (): ItemWhere =>
      (itemMaster.findFirst.mock.calls[0] as [{ where: ItemWhere }])[0].where;
    beforeEach(() => {
      itemEanCode = {
        findFirst: jest.fn().mockResolvedValue({ eanItemId: ITEM_ID, eanUcUnitId: UNIT_ID }),
      };
      itemMaster = { findFirst: jest.fn().mockResolvedValue(itemRow) };
      (prisma as unknown as { itemEanCode: unknown }).itemEanCode = itemEanCode;
      (prisma as unknown as { itemMaster: unknown }).itemMaster = itemMaster;
    });
    it('resolves by barcode alone when no company is given', async () => {
      await expect(service.getItemByBarcode(' 8901234567890 ')).resolves.toEqual({
        itemId: ITEM_ID,
        unitId: UNIT_ID,
        itemName: 'Sugar 1kg',
        batchConfig: 0,
        allowSales: true,
        itemStatus: true,
        weighScale: false,
      });
      const eanCall = itemEanCode.findFirst.mock.calls[0] as [
        { where: { eanCode: unknown; eanIsActive: boolean; eanIsDeleted: boolean } },
      ];
      expect(eanCall[0].where).toEqual({
        eanIsActive: true,
        eanIsDeleted: false,
        eanCode: { equals: '8901234567890', mode: 'insensitive' },
      });
      expect(itemWhere()).toEqual({ itemId: ITEM_ID, itemIsDeleted: false });
    });
    it('scopes the item to the company or to no company when company_id is given', async () => {
      await service.getItemByBarcode('8901234567890', COMPANY_ID);
      expect(itemWhere()).toEqual({
        itemId: ITEM_ID,
        itemIsDeleted: false,
        AND: [{ OR: [{ itemCompanyId: COMPANY_ID }, { itemCompanyId: null }] }],
      });
    });
    it('scopes the item to the branch or to no branch when only branch_id is given', async () => {
      await service.getItemByBarcode('8901234567890', undefined, BRANCH_ID);
      expect(itemWhere()).toEqual({
        itemId: ITEM_ID,
        itemIsDeleted: false,
        AND: [{ OR: [{ itemBranchId: BRANCH_ID }, { itemBranchId: null }] }],
      });
    });
    it('applies both scopes, each null-tolerant, when company_id and branch_id are given', async () => {
      await service.getItemByBarcode('8901234567890', COMPANY_ID, BRANCH_ID);
      expect(itemWhere()).toEqual({
        itemId: ITEM_ID,
        itemIsDeleted: false,
        AND: [
          { OR: [{ itemCompanyId: COMPANY_ID }, { itemCompanyId: null }] },
          { OR: [{ itemBranchId: BRANCH_ID }, { itemBranchId: null }] },
        ],
      });
    });
    it('names both scopes in the 404 when the item is outside them', async () => {
      itemMaster.findFirst.mockResolvedValue(null);
      const error = await service
        .getItemByBarcode('8901234567890', COMPANY_ID, BRANCH_ID)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(NotFoundException);
      const body = (error as NotFoundException).getResponse() as {
        errors: Array<{ message: string }>;
      };
      expect(body.errors[0].message).toContain(`company ${COMPANY_ID} and branch ${BRANCH_ID}`);
    });
    it('404s when the barcode resolves to an item outside the company', async () => {
      itemMaster.findFirst.mockResolvedValue(null);
      await expect(service.getItemByBarcode('8901234567890', COMPANY_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
    it('404s when neither an EAN row nor an item header holds the barcode', async () => {
      itemEanCode.findFirst.mockResolvedValue(null);
      itemMaster.findFirst.mockResolvedValue(null);
      await expect(service.getItemByBarcode('NOPE')).rejects.toBeInstanceOf(NotFoundException);
      expect(
        (itemMaster.findFirst.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where,
      ).toEqual({
        itemIsDeleted: false,
        itemDefaultBarcode: { equals: 'NOPE', mode: 'insensitive' },
      });
    });
    it("falls back to the item header barcode, sold in the item's default unit (notes 137 B3)", async () => {
      const HEADER_IUC_ID = '55555555-5555-4555-8555-555555555555';
      itemEanCode.findFirst.mockResolvedValue(null);
      const itemUnitConversion = {
        findFirst: jest.fn().mockResolvedValue({ iucId: HEADER_IUC_ID }),
      };
      (prisma as unknown as { itemUnitConversion: unknown }).itemUnitConversion =
        itemUnitConversion;
      await expect(service.getItemByBarcode('hdr-1', COMPANY_ID)).resolves.toMatchObject({
        itemId: ITEM_ID,
        unitId: HEADER_IUC_ID,
      });
      expect(
        (itemMaster.findFirst.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where,
      ).toEqual({
        itemIsDeleted: false,
        itemDefaultBarcode: { equals: 'hdr-1', mode: 'insensitive' },
        AND: [{ OR: [{ itemCompanyId: COMPANY_ID }, { itemCompanyId: null }] }],
      });
      expect(
        (itemUnitConversion.findFirst.mock.calls[0] as [{ orderBy: unknown }])[0].orderBy,
      ).toEqual([{ iucIsDefaultUnit: 'desc' }, { iucIsBaseUnit: 'desc' }, { iucUnitSlno: 'asc' }]);
    });
  });
  describe('getFiscalYearsByCompany (txn date rule decision 63)', () => {
    const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
    const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
    const year = (name: string, begin: string, end: string, isCurrent: boolean) => ({
      fyId: `fy-${name}`,
      fyYearName: `${name}`,
      fyBeginDate: d(begin),
      fyEndDate: d(end),
      fyStatus: 'OPEN',
      fyIsCurrent: isCurrent,
    });
    const withYears = (rows: unknown[], today: string) => {
      const raw = jest.fn(async (query: readonly string[]) =>
        query.join('?').includes("AT TIME ZONE 'Asia/Kolkata'") ? [{ d: today }] : [],
      );
      const client = {
        ...prisma,
        fiscalYear: { findMany: jest.fn().mockResolvedValue(rows) },
        $queryRaw: raw,
      };
      return {
        raw,
        service: new MasterLookupService(client as unknown as PrismaService, pg as unknown as PgService, undefined, {
          getWorkBranchId: () => null,
        } as unknown as RequestContextService),
      };
    };

    it('puts the year holding the business day first, even when the flag names the old one', async () => {
      const { service: s } = withYears(
        [year('2027-2028', '2027-04-01', '2028-03-31', false), year('2026-2027', '2026-04-01', '2027-03-31', true)],
        '2027-04-01',
      );

      const list = await s.getFiscalYearsByCompany(COMPANY);

      expect(list.map((y) => [y.name, y.isCurrent])).toEqual([
        ['2027-2028', true],
        ['2026-2027', false],
      ]);
    });

    it('keeps the old year current until the business day moves (00:30 on 1 April is still 31 March)', async () => {
      const { service: s } = withYears(
        [year('2027-2028', '2027-04-01', '2028-03-31', false), year('2026-2027', '2026-04-01', '2027-03-31', true)],
        '2027-03-31',
      );

      const list = await s.getFiscalYearsByCompany(COMPANY);

      expect(list.map((y) => [y.name, y.isCurrent])).toEqual([
        ['2026-2027', true],
        ['2027-2028', false],
      ]);
    });

    it('falls back to fy_is_current when no year holds today, and reads no clock for no years', async () => {
      const { service: s } = withYears(
        [year('2025-2026', '2025-04-01', '2026-03-31', false), year('2024-2025', '2024-04-01', '2025-03-31', true)],
        '2026-12-04',
      );
      const list = await s.getFiscalYearsByCompany(COMPANY);
      expect(list.map((y) => [y.name, y.isCurrent])).toEqual([
        ['2024-2025', true],
        ['2025-2026', false],
      ]);

      const empty = withYears([], '2026-12-04');
      expect(await empty.service.getFiscalYearsByCompany(COMPANY)).toEqual([]);
      expect(empty.raw).not.toHaveBeenCalled();
    });
  });
});
