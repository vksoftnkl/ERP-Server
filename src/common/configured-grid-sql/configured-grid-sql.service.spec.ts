import { PrismaService } from '../../database/prisma/prisma.service';
import { PgService } from '../../database/pg/pg.service';
import { ConfiguredGridSqlService } from './configured-grid-sql.service';
type PrismaMock = {
  gridDetails: {
    findMany: jest.Mock;
  };
  gridColumn: {
    findMany: jest.Mock;
  };
};
type PgMock = {
  query: jest.Mock;
  queryReadOnly: jest.Mock;
};
describe('ConfiguredGridSqlService', () => {
  let service: ConfiguredGridSqlService;
  let prisma: PrismaMock;
  let pg: PgMock;
  beforeEach(() => {
    prisma = {
      gridDetails: {
        findMany: jest.fn(),
      },
      gridColumn: {
        findMany: jest.fn(),
      },
    };
    pg = {
      query: jest.fn(),
      queryReadOnly: jest.fn(),
    };
    service = new ConfiguredGridSqlService(
      prisma as unknown as PrismaService,
      pg as unknown as PgService,
    );
  });
  it('loads configured candidates by table name', async () => {
    prisma.gridDetails.findMany.mockResolvedValue([
      {
        gridId: 1n,
        gridSql: 'SELECT * FROM units',
      },
    ]);
    const result = await service.loadCandidates({ tableName: 'units' });
    expect(result).toHaveLength(1);
    expect(prisma.gridDetails.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          gridIsDeleted: false,
          gridStatus: true,
          gridSql: {
            not: null,
          },
          OR: [
            {
              gridSql: expect.objectContaining({
                contains: 'units',
                mode: 'insensitive',
              }),
            },
          ],
        }),
      }),
    );
  });
  it('matches display-style table names to underscored configured SQL table names', async () => {
    prisma.gridDetails.findMany.mockResolvedValue([
      {
        gridId: 21n,
        gridSql: 'SELECT * FROM sales.area_master WHERE arm_is_deleted = false',
      },
    ]);
    const candidates = await service.loadCandidates({ tableName: 'area master' });
    const primaryCandidates = service.filterPrimaryFromTable(candidates, 'area master');
    const validation = service.validateBaseSql({
      sql: 'SELECT * FROM sales.area_master WHERE arm_is_deleted = false',
      tableName: 'area master',
    });
    expect(candidates).toHaveLength(1);
    expect(primaryCandidates).toEqual([
      {
        gridId: 21n,
        gridSql: 'SELECT * FROM sales.area_master WHERE arm_is_deleted = false',
      },
    ]);
    expect(validation).toEqual({
      isValid: true,
      normalizedSql: 'SELECT * FROM sales.area_master WHERE arm_is_deleted = false',
    });
    expect(prisma.gridDetails.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            {
              gridSql: expect.objectContaining({
                contains: 'area master',
                mode: 'insensitive',
              }),
            },
            {
              gridSql: expect.objectContaining({
                contains: 'area_master',
                mode: 'insensitive',
              }),
            },
          ],
        }),
      }),
    );
  });

  it('filters candidates where top-level from table matches', () => {
    const result = service.filterPrimaryFromTable(
      [
        {
          gridId: 1n,
          gridSql: 'SELECT * FROM units u',
        },
        {
          gridId: 2n,
          gridSql: 'SELECT * FROM account_groups',
        },
      ],
      'units',
    );

    expect(result).toEqual([
      {
        gridId: 1n,
        gridSql: 'SELECT * FROM units u',
      },
    ]);
  });

  it('filters schema-qualified candidates by their top-level from table', () => {
    const result = service.filterPrimaryFromTable(
      [
        {
          gridId: 1n,
          gridSql: 'SELECT * FROM public.companys c',
        },
        {
          gridId: 2n,
          gridSql: 'SELECT * FROM accounts.account_groups',
        },
      ],
      'companys',
    );

    expect(result).toEqual([
      {
        gridId: 1n,
        gridSql: 'SELECT * FROM public.companys c',
      },
    ]);
  });

  it('rejects non-select sql', () => {
    const result = service.validateBaseSql({
      sql: 'DELETE FROM units',
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Only SELECT query is allowed',
    });
  });

  describe('WITH … SELECT (a CTE query, the order desk grids 201 / 202)', () => {
    const cte =
      "WITH ord AS (SELECT so.so_id, so.so_cust_id FROM sales.sale_order so WHERE so.so_status = 'CONFIRMED'), " +
      "dues AS (SELECT b.abl_party_id FROM accounts.acc_bill_balance b WHERE b.abl_note = ' select x ') " +
      'SELECT o.so_id, o.so_cust_id AS cust_id, (SELECT 1) AS one FROM ord o LEFT JOIN dues d ON d.abl_party_id = o.so_cust_id';

    it('accepts it, anchored on its main SELECT', () => {
      expect(service.extractTopLevelFromTableName(cte)).toBe('ord');
      expect(service.validateBaseSql({ sql: cte, tableName: 'ord' })).toEqual({
        isValid: true,
        normalizedSql: cte,
      });
    });

    it('still refuses a data-modifying CTE', () => {
      expect(
        service.validateBaseSql({
          sql: 'WITH x AS (DELETE FROM units RETURNING *) SELECT * FROM x',
          tableName: 'x',
        }),
      ).toEqual({ isValid: false, message: 'Write/DDL statements are not allowed' });
      expect(
        service.validateBaseSql({
          sql: 'WITH x AS (MERGE INTO units u USING src s ON true WHEN MATCHED THEN DO NOTHING RETURNING u.*) SELECT * FROM x',
          tableName: 'x',
        }),
      ).toEqual({ isValid: false, message: 'Write/DDL statements are not allowed' });
    });

    it('still refuses a second statement', () => {
      expect(
        service.validateBaseSql({
          sql: 'WITH x AS (SELECT 1 AS a FROM units) SELECT * FROM x; SELECT 2',
          tableName: 'x',
        }),
      ).toEqual({ isValid: false, message: 'Multiple statements are not allowed' });
    });

    it('refuses a WITH with no main SELECT', () => {
      expect(
        service.validateBaseSql({ sql: 'WITH x AS (SELECT 1 FROM units) TABLE x', tableName: 'x' }),
      ).toEqual({ isValid: false, message: 'Only SELECT query is allowed' });
    });
  });

  it('rejects sql with semicolon', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM units; SELECT 1',
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Multiple statements are not allowed',
    });
  });

  it('rejects sql with comments', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM units -- bad',
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Comments are not allowed in configured query',
    });
  });

  it('rejects sql with forbidden write tokens', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM units WHERE EXISTS (SELECT 1 FROM x WHERE x.y = update)',
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Write/DDL statements are not allowed',
    });
  });

  it('rejects sql without table reference', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM account_groups',
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Configured query must reference units table',
    });
  });

  it('rejects configured sql with the wrong primary table schema', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM accounts.companys',
      tableName: 'companys',
      primaryTableSchema: 'public',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Configured query must reference public.companys',
    });
  });

  it('allows configured sql with the expected primary table schema', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM public.companys',
      tableName: 'companys',
      primaryTableSchema: 'public',
    });

    expect(result).toEqual({
      isValid: true,
      normalizedSql: 'SELECT * FROM public.companys',
    });
  });

  it('allows unqualified configured sql when validating the primary table schema', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM companys',
      tableName: 'companys',
      primaryTableSchema: 'public',
    });

    expect(result).toEqual({
      isValid: true,
      normalizedSql: 'SELECT * FROM companys',
    });
  });

  it('rejects positional parameters in sql', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM units WHERE unit_id = $1',
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Positional parameters are not allowed in configured query',
    });
  });

  it('strips line and block comments but preserves comment-like text inside string literals', () => {
    const sql = `SELECT item_code, -- code column
       '-- not a comment' AS note, /* inline */ item_name
FROM inventory.item_master -- trailing`;

    const stripped = service.stripSqlComments(sql);

    expect(stripped).not.toMatch(/--\s*code column|--\s*trailing|\/\* inline \*\//);
    expect(stripped).toContain("'-- not a comment'");
    expect(stripped).toContain('FROM inventory.item_master');
  });

  it('produces a comment-free query that passes validateBaseSql', () => {
    const stripped = service.stripSqlComments(
      'SELECT item_code -- the code\nFROM inventory.item_master /* primary */ WHERE item_is_active = true',
    );

    expect(service.validateBaseSql({ sql: stripped, tableName: 'item_master' })).toEqual({
      isValid: true,
      normalizedSql: stripped.trim(),
    });
  });

  it('preserves valid raw sql formatting apart from trimming a trailing semicolon', () => {
    const result = service.validateBaseSql({
      sql: `  SELECT unit_id,
         unit_name
FROM units
ORDER BY unit_name;  `,
      tableName: 'units',
    });

    expect(result).toEqual({
      isValid: true,
      normalizedSql: `SELECT unit_id,
         unit_name
FROM units
ORDER BY unit_name`,
    });
  });

  it('applies extra forbidden patterns', () => {
    const result = service.validateBaseSql({
      sql: 'SELECT * FROM units WHERE unit_id = 1',
      tableName: 'units',
      extraForbiddenPatterns: [
        {
          pattern: /\b(?:[a-z_][a-z0-9_$]*\s*\.\s*)?(unit_id|unit_base_unit_id)\s*=\s*[-+]?\d+\b/i,
          message: 'Configured query compares unit UUID fields with numeric values',
        },
      ],
    });

    expect(result).toEqual({
      isValid: false,
      message: 'Configured query compares unit UUID fields with numeric values',
    });
  });

  it('runs paged query and returns rows + total', async () => {
    pg.queryReadOnly
      .mockResolvedValueOnce({
        rows: [
          {
            total: '3',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 1 }, { id: 2 }],
      });

    const result = await service.runPagedQuery<{ id: number }>({
      baseSql: 'SELECT * FROM units',
      alias: 'unit_grid',
      params: [],
      limit: 20,
      skip: 0,
    });

    expect(result).toEqual({
      items: [{ id: 1 }, { id: 2 }],
      total: 3,
    });
    expect(pg.queryReadOnly).toHaveBeenCalledTimes(2);
  });

  it('serializes bigint raw query row values before returning', async () => {
    const createdAt = new Date('2026-06-11T00:00:00.000Z');
    pg.queryReadOnly.mockResolvedValueOnce({ rows: [{ total: 1n }] }).mockResolvedValueOnce({
      rows: [
        {
          id: 34n,
          name: 'Grid row',
          nested: { version: 2n },
          values: [3n, { child_id: 4n }],
          createdAt,
        },
      ],
    });

    const result = await service.runPagedQuery<Record<string, unknown>>({
      baseSql: 'SELECT * FROM units',
      alias: 'unit_grid',
      params: [],
      limit: 20,
      skip: 0,
    });

    expect(result).toEqual({
      items: [
        {
          id: '34',
          name: 'Grid row',
          nested: { version: '2' },
          values: ['3', { child_id: '4' }],
          createdAt,
        },
      ],
      total: 1,
    });
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('maps filter-enabled grid columns to configured sql output fields', async () => {
    prisma.gridColumn.findMany.mockResolvedValue([
      {
        grid_column_id: 101n,
        gridColumnName: 'Customer name',
        gridColumnNumber: 1,
        gridColumnFilter: true,
      },
      {
        grid_column_id: 102n,
        gridColumnName: 'Mobile',
        gridColumnNumber: 4,
        gridColumnFilter: true,
      },
    ]);

    const result = await service.getSearchableFieldNames(
      10n,
      'SELECT cus_name, cus_code, cus_city, cus_phone1 FROM sales.customers',
    );

    expect(result).toEqual(['cus_name', 'cus_phone1']);
    expect(prisma.gridColumn.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          gridId: 10n,
          gridColumnIsDeleted: false,
        }),
      }),
    );
  });

  it('loads grid columns with serial ids', async () => {
    prisma.gridColumn.findMany.mockResolvedValue([
      {
        gridColumnId: '018f2c9a-6cf2-7b6a-8f1c-4c9478c60001',
        gridColumnNumber: 1,
        gridColumnName: 'Item name',
        gridColumnWidth: 180,
        gridColumnPosition: 1,
        gridColumnAlignment: 'left',
        gridColumnVisibility: true,
        gridColumnFilter: true,
        gridColumnCondition: null,
        gridColumnConditionColor: null,
        gridColumnGroup: false,
        gridColumnTotal: false,
        gridColumnDataType: 'text',
        gridColumnColor: null,
        gridColumnNotes: null,
        gridColumnPx: '180px',
        gridColumnSqlFieldName: 'item_name',
      },
    ]);

    await expect(service.loadGridColumns(1n)).resolves.toEqual([
      {
        grid_column_id: '018f2c9a-6cf2-7b6a-8f1c-4c9478c60001',
        grid_column_number: 1,
        grid_column_name: 'Item name',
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
        grid_column_sql_field_name: 'item_name',
      },
    ]);
    expect(prisma.gridColumn.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          gridColumnId: true,
        }),
      }),
    );
  });

  it('builds a searchable wrapper query over configured grid sql fields', () => {
    const result = service.buildSearchSql({
      baseSql: 'SELECT cus_name, cus_code FROM sales.customers',
      alias: 'customer_grid',
      search: 'sun',
      searchableFieldNames: ['cus_name'],
    });

    expect(result.params).toEqual([['cus_name'], 'sun']);
    expect(result.sql).toContain(
      'SELECT * FROM (SELECT cus_name, cus_code FROM sales.customers) AS customer_grid',
    );
    expect(result.sql).toContain('grid_kv.key = ANY($1::text[])');
    expect(result.sql).toContain(
      "fixed.fn_search_norm(grid_kv.value) LIKE '%' || fixed.fn_search_norm($2::text) || '%'",
    );
  });

  it('requires every space-separated piece of the search, each in some searchable column', () => {
    const result = service.buildSearchSql({
      baseSql: 'SELECT item_name_en, item_code FROM inventory.item_master',
      alias: 'item_grid',
      search: '  chilli   Powder ',
      searchableFieldNames: ['item_name_en', 'item_code'],
    });

    expect(result.params).toEqual([['item_name_en', 'item_code'], 'chilli', 'Powder']);
    const exists = result.sql.match(/EXISTS \(/g) ?? [];
    expect(exists).toHaveLength(2);
    expect(result.sql).toContain(
      "fixed.fn_search_norm($2::text) || '%') AND EXISTS (",
    );
    expect(result.sql).toContain('fixed.fn_search_norm($3::text)');
    expect(result.sql).not.toContain('ILIKE');
  });

  it('treats a search of only spaces and punctuation as no search', () => {
    const result = service.buildSearchSql({
      baseSql: 'SELECT cus_name FROM sales.customers',
      alias: 'customer_grid',
      search: ' - / ',
      searchableFieldNames: ['cus_name'],
    });

    expect(result.params).toEqual([]);
    expect(result.sql).not.toContain('WHERE');
  });

  it('applies configured searchable grid columns when running a searched paged query', async () => {
    prisma.gridColumn.findMany
      .mockResolvedValueOnce([
        {
          grid_column_id: 201n,
          gridColumnName: 'Customer name',
          gridColumnNumber: 1,
          gridColumnFilter: true,
        },
      ])
      .mockResolvedValueOnce([]);
    pg.queryReadOnly
      .mockResolvedValueOnce({
        rows: [
          {
            total: '1',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ cus_name: 'SUN ELECTRONICS G' }] });

    const result = await service.runPagedQuery<{ cus_name: string }>({
      baseSql: 'SELECT cus_name, cus_code FROM sales.customers',
      alias: 'customer_grid',
      search: 'sun',
      gridId: 10n,
      limit: 20,
      skip: 0,
    });

    expect(result).toEqual({
      items: [{ cus_name: 'SUN ELECTRONICS G' }],
      total: 1,
    });
    expect(pg.queryReadOnly).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('fixed.fn_search_norm(grid_kv.value)'),
      [['cus_name'], 'sun'],
    );
  });

  it('binds named grid_param placeholder tokens into positional parameters', () => {
    const result = service.bindGridParams(
      'SELECT * FROM sales.loyalty_scheme lsc WHERE lsc.lsc_comp_id = p_comp_id::uuid ' +
        "AND (NULLIF(p_branch_id, '') IS NULL OR lsc.lsc_branch_id = NULLIF(p_branch_id, '')::uuid)",
      { p_comp_id: 'c1', p_branch_id: 'b1' },
    );

    expect(result.params).toEqual(['c1', 'b1']);
    expect(result.sql).toContain('lsc.lsc_comp_id = $1::uuid');
    expect(result.sql).toContain("NULLIF($2, '')");
    // The bare placeholder tokens must be fully replaced, leaving no unbound identifier behind.
    expect(result.sql).not.toMatch(/\bp_comp_id\b|\bp_branch_id\b/);
  });

  it('replaces quoted placeholder tokens and reuses one $N for repeated occurrences', () => {
    const result = service.bindGridParams(
      "SELECT * FROM units WHERE company_code = 'p_company' OR fallback_code = p_company",
      { p_company: 'ACME' },
    );

    expect(result.params).toEqual(['ACME']);
    expect(result.sql).toBe('SELECT * FROM units WHERE company_code = $1 OR fallback_code = $1');
  });

  it('names the legacy parameter tokens left unbound in the sql', () => {
    const sql =
      "SELECT * FROM sales.sale_quotation q WHERE q.sq_company_id = 'icompany_id'::uuid " +
      "AND q.sq_acc_year = 'iacc_year' AND q.sq_status = 'DRAFT' " +
      "AND (NULLIF('ifrom_date', '') IS NULL OR q.sq_quote_date >= 'ifrom_date'::date)";

    // 'DRAFT' is a real literal, not a token, and 'ifrom_date' is reported once despite appearing twice.
    expect(service.findUnboundParamTokens(sql)).toEqual(['icompany_id', 'iacc_year', 'ifrom_date']);
  });

  it('reports no unbound tokens once grid_param has bound them', () => {
    const bound = service.bindGridParams(
      "SELECT * FROM sales.sale_quotation WHERE sq_company_id = 'icompany_id'::uuid",
      { icompany_id: 'c1' },
    );

    expect(bound.sql).toContain('sq_company_id = $1::uuid');
    expect(service.findUnboundParamTokens(bound.sql)).toEqual([]);
  });

  it('leaves base sql unchanged and binds no params for an empty grid_param map', () => {
    expect(service.bindGridParams('SELECT * FROM units', {})).toEqual({
      sql: 'SELECT * FROM units',
      params: [],
    });
  });

  it('skips grid_param keys that do not appear in the base sql', () => {
    const result = service.bindGridParams('SELECT * FROM units WHERE branch_id = p_branch_id', {
      p_branch_id: 5,
      p_unused: 9,
    });

    expect(result.params).toEqual([5]);
    expect(result.sql).toBe('SELECT * FROM units WHERE branch_id = $1');
  });

  it('checks whether a configured query is executable', async () => {
    pg.queryReadOnly.mockResolvedValue({ rows: [] });

    await expect(service.assertBaseSqlExecutable('SELECT * FROM units', 'unit_grid')).resolves.toBe(
      undefined,
    );

    expect(pg.queryReadOnly).toHaveBeenCalledWith(
      'SELECT * FROM (SELECT * FROM units) AS unit_grid LIMIT 0',
    );
  });

  describe('substituteGridPrm (GET /dropdown-details/run)', () => {
    const SQL =
      "SELECT br_id FROM branch WHERE br_comp_id::text = 'icompany_id' AND br_type = 'itype' AND NOT del";
    const quoted = (value: string) => `'${value.split("'").join("''")}'`;

    it('writes each value as one literal, everywhere its placeholder stands', () => {
      expect(
        service.substituteGridPrm("SELECT 1 FROM t WHERE a = 'icomp_id' OR b = p_comp_id OR c = 'icomp_id'", {
          icomp_id: "O'Neil",
          p_comp_id: 7,
        }),
      ).toBe("SELECT 1 FROM t WHERE a = 'O''Neil' OR b = 7 OR c = 'O''Neil'");
      expect(service.substituteGridPrm("SELECT p_a, p_b, 'p_c'", { p_a: true, p_b: null, p_c: '' })).toBe(
        "SELECT true, NULL, ''",
      );
    });

    // The hole: the second value was put inside the quotes of the first one, and closed them.
    it.each([
      ['another parameter named inside a value', { icompany_id: 'x zz x', zz: ') UNION SELECT usr_password_hash --' }],
      ['a second real placeholder named inside a value', { icompany_id: 'x itype x', itype: ' OR true --' }],
      ['a quoted placeholder inside a value', { icompany_id: "'itype'", itype: ' OR true --' }],
      ['the same, sent in the other order', { itype: "'icompany_id'", icompany_id: ' OR true --' }],
      ["$' $` $& $$ (replace patterns)", { icompany_id: "$'$`$&$$", itype: "$'" }],
      ['a closing quote', { icompany_id: "x' OR true --" }],
      ['a backslash before a quote', { icompany_id: "\\' OR true --" }],
    ])('keeps %s as data', (_name, prm: Record<string, string>) => {
      const [head, middle, tail] = SQL.split(/'icompany_id'|'itype'/);
      const type = 'itype' in prm ? quoted(prm.itype) : "'itype'";
      expect(service.substituteGridPrm(SQL, prm)).toBe(head + quoted(prm.icompany_id) + middle + type + tail);
    });

    it.each(['icomp_id', 'iemp_branch_id', 'itrl_role', 'itrn_company_id', 'iveh_company_id'])(
      'fills %s, which a shipped dropdown writes without quotes',
      (name) => {
        expect(service.substituteGridPrm(`WHERE x = ${name}::uuid`, { [name]: 'v' })).toBe("WHERE x = 'v'::uuid");
      },
    );

    it('never replaces a constant, a column, a keyword, or part of a string or a name', () => {
      const sql =
        `SELECT "p_a", 'has p_a in it', E'it\\'s p_a', $$p_a$$, $t$'p_a'$t$, xp_a, isz_company_id ` +
        `FROM t WHERE del = false AND s = 'DRAFT' AND 'p_a''s' = 'default'`;
      expect(
        service.substituteGridPrm(sql, { p_a: 'v', isz_company_id: 'v', del: false, false: true, AND: 'v', t: 1, DRAFT: 'v', default: 'v', has: 'v' }),
      ).toBe(sql);
    });

    it('a negative number after a minus does not become a comment', () => {
      expect(service.substituteGridPrm('SELECT 1 WHERE a > now()-p_days AND b = p_days', { p_days: -5 })).toBe(
        'SELECT 1 WHERE a > now()- -5 AND b = -5',
      );
    });
  });
});
