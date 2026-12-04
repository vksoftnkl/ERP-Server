import { PrintLogEntry, PrintLogService } from './print-log.service';

/** PRINT_COUNTERS: the gate pass (doc type DELIVERY_NOTE) bumps sdn_print_count — delivery tracking P5. */
describe('PrintLogService print counters', () => {
  const entry = (over: Partial<PrintLogEntry> = {}): PrintLogEntry => ({
    accYear: '2026-2027',
    companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292',
    branchId: null,
    deviceId: null,
    srcModule: 'SALES',
    srcDocType: 'DELIVERY_NOTE',
    srcDocId: '01a1e303-8daa-7d8c-9275-f7f62f7107b4',
    srcAccYear: '2026-2027',
    purposeId: 'p',
    templateId: 't',
    versionId: 'v',
    printerId: null,
    outputMode: 'PRINT',
    copyNo: 1,
    copyLabel: 'GATE COPY',
    lang: 'en-IN',
    params: null,
    status: 'SUCCESS',
    error: null,
    pageCount: 1,
    byteCount: 10,
    durationMs: 1,
    printedBy: null,
    ...over,
  });

  const make = () => {
    const prisma = {
      printLog: { create: jest.fn(() => ({})) },
      $transaction: jest.fn(async (ops: unknown[]) => ops.map((_, i) => ({ plgId: `plg${i}` }))),
      $executeRaw: jest.fn(async () => 1),
    };
    return { log: new PrintLogService(prisma as never), prisma };
  };

  const sqlOf = (call: unknown[]) => {
    const q = call[0] as { sql?: string; strings?: string[]; values?: unknown[] };
    return { text: (q.sql ?? q.strings?.join('?') ?? '').replace(/\s+/g, ' '), values: q.values };
  };

  it('a PRINT of a gate pass bumps sdn_print_count once (copy 1 only)', async () => {
    const { log, prisma } = make();
    await log.record([entry(), entry({ copyNo: 2, copyLabel: 'DRIVER / CUSTOMER COPY' })]);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const { text, values } = sqlOf(prisma.$executeRaw.mock.calls[0] as unknown[]);
    expect(text).toContain(
      'UPDATE sales.sale_delivery_note SET sdn_print_count = sdn_print_count + 1',
    );
    expect(values).toEqual(['01a1e303-8daa-7d8c-9275-f7f62f7107b4', '2026-2027']);
  });

  it.each([
    [
      'DELIVERY_CHALLAN',
      'UPDATE sales.sale_dc SET sdc_print_count = sdc_print_count + 1',
      'sdc_acc_year',
    ],
    [
      'DC_RETURN',
      'UPDATE sales.sale_dc_return SET sdr_print_count = sdr_print_count + 1',
      'sdr_acc_year',
    ],
  ])(
    'Sales DC P5: a PRINT of a %s bumps its count once, by id and year (copy 1 only)',
    async (docType, update, yearCol) => {
      const { log, prisma } = make();
      const DOC = '01a1e7cb-c786-75fd-b973-21b78e6a7a0e';
      await log.record([
        entry({ srcDocType: docType, srcDocId: DOC, copyLabel: 'ORIGINAL' }),
        entry({ srcDocType: docType, srcDocId: DOC, copyNo: 2, copyLabel: 'DUPLICATE' }),
        entry({ srcDocType: docType, srcDocId: DOC, copyNo: 3, copyLabel: 'TRIPLICATE' }),
      ]);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      const { text, values } = sqlOf(prisma.$executeRaw.mock.calls[0]);
      expect(text).toContain(update);
      expect(text).toContain(`${yearCol} = ?::char(9)`);
      expect(values).toEqual([DOC, '2026-2027']);
    },
  );

  it('a REPRINT of a challan counts too; a preview-only FILE does not', async () => {
    const { log, prisma } = make();
    await log.record([entry({ srcDocType: 'DELIVERY_CHALLAN', outputMode: 'REPRINT' })]);
    await log.record([entry({ srcDocType: 'DC_RETURN', outputMode: 'FILE' })]);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('a file save or a failed print does not count', async () => {
    const { log, prisma } = make();
    await log.record([entry({ outputMode: 'FILE' })]);
    await log.record([entry({ status: 'FAILED', error: 'x' })]);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });
});

/** Txn date rule decision 63: the render's year is the one holding the business day. */
describe('PrintLogService.currentAccYear', () => {
  const yearRow = (name: string, isCurrent: boolean) => ({
    fy_id: `fy-${name}`,
    fy_year_name: `${name}`,
    fy_begin_date: `${name.slice(0, 4)}-04-01`,
    fy_end_date: `${name.slice(5)}-03-31`,
    fy_books_begin_date: null,
    fy_status: 'OPEN',
    fy_is_current: isCurrent,
  });
  const make = (today: string, year: ReturnType<typeof yearRow> | null, fail = false) => {
    const $queryRaw = jest.fn(async (query: readonly string[], ...values: unknown[]) => {
      const sql = query.join('?');
      if (fail) throw new Error('db down');
      if (sql.includes('fn_app_settings_effective')) return [{ v: '04:00' }];
      if (sql.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: today }];
      if (sql.includes('FROM public.fiscal_years')) return year ? [{ ...year, values }] : [];
      return [];
    });
    return { log: new PrintLogService({ $queryRaw } as never), $queryRaw };
  };

  it('takes the year holding today, asked by date with the flag as the fallback', async () => {
    const { log, $queryRaw } = make('2027-04-01', yearRow('2027-2028', false));

    await expect(log.currentAccYear('019c8ea6-19e9-78a8-b15f-749e1cde7292', '2026-2027')).resolves.toBe('2027-2028');
    const yearRead = $queryRaw.mock.calls.find(([q]) => q.join('?').includes('FROM public.fiscal_years'));
    expect(yearRead?.[0].join('?')).toContain('fy_is_current = true');
    expect(yearRead?.slice(1)).toEqual(['019c8ea6-19e9-78a8-b15f-749e1cde7292', '2027-04-01', '2027-04-01']);
  });

  it('uses the caller fallback when the company has no year, else the April–March year of today', async () => {
    await expect(make('2027-04-01', null).log.currentAccYear('c', '2026-2027')).resolves.toBe('2026-2027');
    await expect(make('2027-03-31', null).log.currentAccYear('c', null)).resolves.toBe('2026-2027');
    await expect(make('2027-04-01', null).log.currentAccYear('c', 'junk')).resolves.toBe('2027-2028');
  });

  it('never throws: a database failure falls back to the shop calendar', async () => {
    const answer = await make('x', null, true).log.currentAccYear('c', null);
    expect(answer).toMatch(/^\d{4}-\d{4}$/);
  });
});
