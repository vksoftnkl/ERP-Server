import { HttpException, InternalServerErrorException } from '@nestjs/common';
import {
  accYearLabelOf,
  accYearStartIst,
  bugCaptureRoleFromText,
  bugCaptureRoleOf,
  buildErrorRecord,
  capHits,
  detailUrl,
  insideCheckWindow,
  maskPath,
  moreKey,
  prismaSafeMessage,
  STRIP_LIMITS,
  capJson,
  checkHitsOf,
  checkKey,
  dueTrigger,
  isSecretKey,
  istText,
  istTodayAt,
  maskForKey,
  nextNightlyAt,
  nightlyHourOf,
  bugChecksEnabled,
  escapeLike,
  NUL_MARK,
  resolveBugLogSource,
  withoutNul,
  routeLabel,
  stripSecrets,
  stripUrlSecrets,
} from './bug-log.utils';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const USER = '019e441b-6e48-7918-b246-b857ffb35db1';

describe('bug-log utils — the server id', () => {
  it('takes BUG_LOG_SOURCE when set, else host/database', () => {
    expect(resolveBugLogSource({ BUG_LOG_SOURCE: ' shop-1 ' }, 'postgres://u@h:5432/ERP', 'pc')).toBe('shop-1');
    expect(resolveBugLogSource({}, 'postgres://u:x@localhost:5432/ERP?schema=public', 'VK-PC')).toBe('vk-pc/ERP');
    expect(resolveBugLogSource({}, undefined, 'VK-PC')).toBe('vk-pc');
    expect(resolveBugLogSource({}, 'not a url', 'pc')).toBe('pc');
    expect(resolveBugLogSource({ BUG_LOG_SOURCE: 'x'.repeat(150) }, undefined, 'pc')).toHaveLength(100);
  });
});

describe('bug-log utils — secrets (Q4)', () => {
  it.each([
    ['usrPassword', true],
    ['password', true],
    ['witnessPin', true],
    ['supervisorPin', true],
    ['refresh_token', true],
    ['x-access-token', true],
    ['authorization', true],
    ['set-cookie', true],
    ['otpCode', true],
    ['clientSecret', true],
    ['pins', true],
    ['pincode', false],
    ['shipping', false],
    ['tenders', false],
    ['spinner', false],
    ['tdAmount', false],
  ])('%s is secret: %s', (key, secret) => {
    expect(isSecretKey(key)).toBe(secret);
  });

  it('replaces secret values deep in the body and keeps the rest', () => {
    const out = stripSecrets({
      usrLoginName: 'VKPOS',
      usrPassword: 'x1',
      tenders: [{ tdAmount: 10, cardPin: '1234' }],
      nested: { auth: { accessToken: 'abc' } },
      when: new Date('2026-12-13T00:00:00Z'),
      big: BigInt(5),
    }) as Record<string, unknown>;
    expect(out).toEqual({
      usrLoginName: 'VKPOS',
      usrPassword: '[removed]',
      tenders: [{ tdAmount: 10, cardPin: '[removed]' }],
      nested: { auth: { accessToken: '[removed]' } },
      when: '2026-12-13T00:00:00.000Z',
      big: '5',
    });
  });

  it('strips secret query parameters from the url', () => {
    expect(stripUrlSecrets('/api/v1/x?token=abc&page=2')).toBe('/api/v1/x?token=%5Bremoved%5D&page=2');
    expect(stripUrlSecrets('/api/v1/x')).toBe('/api/v1/x');
  });

  it('caps a large value with a preview', () => {
    expect(capJson({ a: 1 }, 100)).toEqual({ a: 1 });
    const capped = capJson({ a: 'x'.repeat(500) }, 100) as { truncated: boolean; size: number; preview: string };
    expect(capped.truncated).toBe(true);
    expect(capped.preview).toHaveLength(100);
  });
});

describe('bug-log utils — ERROR rows', () => {
  it('masks ids, numbers and quoted values in the key', () => {
    expect(maskForKey(`GRN D1/00004 (${COMPANY}) produced no voucher legs: "ZT-ITEM" 12.50`)).toBe(
      'GRN D#/# (:id) produced no voucher legs: "?" #',
    );
  });

  it('labels the matched route without the api prefix, ids masked in a raw path', () => {
    expect(routeLabel('post', '/api/v1/purchase/grns/save', '/api/v1/purchase/grns/save?x=1')).toBe('POST purchase/grns/save');
    expect(routeLabel('GET', null, `/api/v1/receipts/${COMPANY}?a=1`)).toBe('GET receipts/:id');
  });

  it('builds the row from the verified token, never from a header nobody checked', () => {
    const error = new Error(`GRN D1/00004 produced no voucher legs`);
    const record = buildErrorRecord({
      source: 'pc/ERP',
      exception: error,
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      request: {
        method: 'POST',
        originalUrl: '/api/v1/purchase/grns/save?token=abc',
        route: { path: '/api/v1/purchase/grns/save' },
        body: { grnNo: 'D1/00004', usrPassword: 'secret' },
        user: { sub: USER, device_id: null, company_id: COMPANY, branch_id: BRANCH },
        contextScope: { company_id: COMPANY, branch_id: BRANCH },
        clientInfo: { platform: 'desktop', build: 12, version: '1.2.0' },
      },
    });
    expect(record).toMatchObject({
      source: 'pc/ERP',
      companyId: COMPANY,
      branchId: BRANCH,
      userId: USER,
      deviceId: null,
      appVersion: '1.2.0',
      code: 'INTERNAL_ERROR',
      route: 'POST purchase/grns/save',
      message: 'GRN D1/00004 produced no voucher legs',
      key: `POST purchase/grns/save|INTERNAL_ERROR|${COMPANY}|GRN D#/# produced no voucher legs`,
    });
    expect(record.details.body).toEqual({ grnNo: 'D1/00004', usrPassword: '[removed]' });
    expect(record.details.url).toBe('/api/v1/purchase/grns/save?token=%5Bremoved%5D');
    expect(typeof record.details.stack).toBe('string');
    expect(record.details.error).toMatchObject({ name: 'Error', message: 'GRN D1/00004 produced no voucher legs' });
  });

  it('two documents with the same fault share one key', () => {
    const one = buildErrorRecord({ source: 's', exception: new Error('GRN D1/00004 produced no voucher legs'), statusCode: 500, code: null, request: { method: 'POST', route: { path: '/api/v1/purchase/grns/save' } } });
    const two = buildErrorRecord({ source: 's', exception: new Error('GRN D1/00017 produced no voucher legs'), statusCode: 500, code: null, request: { method: 'POST', route: { path: '/api/v1/purchase/grns/save' } } });
    expect(one.key).toBe(two.key);
    expect(one.code).toBe('INTERNAL_ERROR');
  });

  it('reads a thrown 5xx house body, and has no user / company when nobody logged in', () => {
    const exception = new InternalServerErrorException({
      success: false,
      message: 'Boom',
      errors: [{ field: 'x', code: 'TILL_BROKEN', message: 'Drawer 7 broke' }],
    });
    const record = buildErrorRecord({ source: 's', exception, statusCode: 500, code: 'TILL_BROKEN', request: { method: 'GET', url: '/api/v1/till/x', user: { sub: 'not-a-uuid' } } });
    expect(record.message).toBe('Drawer 7 broke');
    expect(record.code).toBe('TILL_BROKEN');
    expect(record.userId).toBeNull();
    expect(record.companyId).toBeNull();
    expect(record.route).toBe('GET till/x');
    expect(new HttpException('x', 503)).toBeTruthy();
  });

  it('survives a non-Error throw and an empty request', () => {
    const record = buildErrorRecord({ source: 's', exception: { weird: true }, statusCode: 500, code: null, request: {} });
    expect(record.message).toBe('Internal server error');
    expect(record.route).toBe('GET');
  });
});

describe('bug-log utils — CHECK rows', () => {
  it('keys a hit by code | company | doc type | doc id and keeps one row per key', () => {
    const hits = checkHitsOf('M9', [
      { company_id: COMPANY, branch_id: null, doc_type: 'CUSTOMER', doc_id: 'a', doc_no: 'C1', user_id: null, message: 'GSTIN 07 vs 33', detail: { x: 1 } },
      { company_id: COMPANY, doc_type: 'CUSTOMER', doc_id: 'a', message: 'again' },
      { company_id: 'bad', doc_type: 'CUSTOMER', doc_id: 'b', message: '' },
    ]);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ key: `M9|${COMPANY}|CUSTOMER|a`, docNo: 'C1', message: 'GSTIN 07 vs 33', detail: { x: 1 } });
    expect(hits[1]).toMatchObject({ key: 'M9||CUSTOMER|b', companyId: null, message: 'Check M9 found this.' });
    expect(checkKey('G2', null, null, null)).toBe('G2|||');
  });
});

describe('bug-log utils — the IST clock', () => {
  it('starts the year on 01/04 00:00 IST', () => {
    expect(accYearStartIst(new Date('2026-12-13T08:00:00Z')).toISOString()).toBe('2026-03-31T18:30:00.000Z');
    // 31/03/2027 23:00 IST is still 2026-2027.
    expect(accYearStartIst(new Date('2027-03-31T17:30:00Z')).toISOString()).toBe('2026-03-31T18:30:00.000Z');
    // 01/04/2027 00:10 IST is 2027-2028.
    expect(accYearStartIst(new Date('2027-03-31T18:40:00Z')).toISOString()).toBe('2027-03-31T18:30:00.000Z');
  });

  it("names today's 02:00 IST and the next nightly slot", () => {
    const now = new Date('2026-12-13T08:00:00Z'); // 13:30 IST
    expect(istTodayAt(now, 2).toISOString()).toBe('2026-12-12T20:30:00.000Z');
    expect(nextNightlyAt(now, 2).toISOString()).toBe('2026-12-13T20:30:00.000Z');
    const early = new Date('2026-12-12T19:00:00Z'); // 13/12 00:30 IST
    expect(nextNightlyAt(early, 2).toISOString()).toBe('2026-12-12T20:30:00.000Z');
    expect(istText(now)).toBe('13-12-2026 01:30 PM');
    expect(istText(new Date('2026-12-12T18:35:00Z'))).toBe('13-12-2026 12:05 AM');
    expect(istText(null)).toBeNull();
  });

  it('STARTUP when the last run is over 20 h old, NIGHTLY once past 02:00 with no run since', () => {
    const now = new Date('2026-12-13T08:00:00Z'); // 13:30 IST, today's 02:00 = 12-12 20:30Z
    const h = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
    expect(dueTrigger({ now, lastStartedOn: null, hour: 2, atStartup: true })).toBe('STARTUP');
    expect(dueTrigger({ now, lastStartedOn: h(21), hour: 2, atStartup: true })).toBe('STARTUP');
    // 19 h ago = 12-12 18:30 IST: not stale, but before today's 02:00 → NIGHTLY catch-up.
    expect(dueTrigger({ now, lastStartedOn: h(19), hour: 2, atStartup: true })).toBe('NIGHTLY');
    expect(dueTrigger({ now, lastStartedOn: h(5), hour: 2, atStartup: true })).toBeNull();
    expect(dueTrigger({ now, lastStartedOn: h(5), hour: 2, atStartup: false })).toBeNull();
    expect(dueTrigger({ now, lastStartedOn: null, hour: 2, atStartup: false })).toBe('NIGHTLY');
    // 01:00 IST: today's 02:00 not reached → nothing, even with yesterday's run.
    const night = new Date('2026-12-12T19:30:00Z');
    expect(dueTrigger({ now: night, lastStartedOn: new Date('2026-12-11T20:35:00Z'), hour: 2, atStartup: false })).toBeNull();
    // 02:10 IST, last run yesterday 02:05 → NIGHTLY.
    const after = new Date('2026-12-12T20:40:00Z');
    expect(dueTrigger({ now: after, lastStartedOn: new Date('2026-12-11T20:35:00Z'), hour: 2, atStartup: false })).toBe('NIGHTLY');
  });

  it('reads BUG_CHECK_HOUR and BUG_CHECK_ENABLED', () => {
    expect(nightlyHourOf(undefined, 2)).toBe(2);
    expect(nightlyHourOf('3', 2)).toBe(3);
    expect(nightlyHourOf('24', 2)).toBe(2);
    expect(nightlyHourOf('x', 2)).toBe(2);
    expect(nightlyHourOf('', 2)).toBe(2);
    expect(bugChecksEnabled(undefined)).toBe(true);
    expect(bugChecksEnabled('false')).toBe(false);
    expect(bugChecksEnabled('0')).toBe(false);
    expect(bugChecksEnabled('true')).toBe(true);
  });
});

describe('bug-log utils — NUL never reaches Postgres (text and jsonb refuse it)', () => {
  it('replaces NUL in strings, keys and arrays at any depth, and leaves everything else alone', () => {
    const when = new Date('2026-12-13T00:00:00Z');
    expect(withoutNul({ 'a\u0000k': ['x\u0000y', 1, null, { deep: '\u0000\u0000' }], n: 5, ok: true, when })).toEqual({
      [`a${NUL_MARK}k`]: [`x${NUL_MARK}y`, 1, null, { deep: `${NUL_MARK}${NUL_MARK}` }],
      n: 5,
      ok: true,
      when,
    });
    expect(withoutNul('plain')).toBe('plain');
    expect(withoutNul(null)).toBeNull();
  });

  it('an ERROR row built from a request holding NUL has none anywhere: key, message, route, details', () => {
    const record = buildErrorRecord({
      source: 's',
      exception: new Error('invalid byte sequence for encoding "UTF8": 0x00 in "a\u0000b"'),
      statusCode: 500,
      code: 'INTERNAL\u0000ERROR',
      request: {
        method: 'GET',
        originalUrl: '/api/v1/batch-prefixes/list?search=a%00b',
        route: { path: '/api/v1/batch-prefixes/list' },
        query: { search: 'a\u0000b', ['k\u0000']: '1' },
        body: { lines: [{ note: '\u0000' }] },
        clientInfo: { platform: 'desktop', build: 1, version: '1.\u00002' },
      },
    });
    expect(JSON.stringify(record)).not.toContain('\\u0000');
    expect(Object.values(record).some((v) => typeof v === 'string' && v.includes('\u0000'))).toBe(false);
    expect(record.message).toContain(`a${NUL_MARK}b`);
    expect(record.code).toBe(`INTERNAL${NUL_MARK}ERROR`);
    expect(record.details.query).toEqual({ search: `a${NUL_MARK}b`, [`k${NUL_MARK}`]: '1' });
    expect(record.appVersion).toBe(`1.${NUL_MARK}2`);
  });
});

describe('bug-log utils — LIKE wildcards in a search are literal', () => {
  it.each([
    ['%', '\\%'],
    ['_', '\\_'],
    ['%_', '\\%\\_'],
    ['a\\b', 'a\\\\b'],
    ['100% off_x', '100\\% off\\_x'],
    ['G2', 'G2'],
    ['', ''],
  ])('%j → %j', (text, escaped) => {
    expect(escapeLike(text)).toBe(escaped);
  });
});

describe('bug-log utils — review fix batch 13-12', () => {
  it.each([
    ['apiKey', true],
    ['appKey', true],
    ['privateKey', true],
    ['access_key', true],
    ['x-api-key', true],
    ['apikey', true],
    ['clientCredentials', true],
    ['x-signature', true],
    ['hmac', true],
    ['webhookHmac', true],
    ['keys', true],
    ['keyword', false],
    ['monkey', false],
    ['pincode', false],
    ['shipping', false],
  ])('F4 secret word: %s → %s', (key, secret) => {
    expect(isSecretKey(key)).toBe(secret);
  });

  it('F4: the API key of a GST provider account and a company credential are removed from the body', () => {
    const record = buildErrorRecord({
      source: 's',
      exception: new Error('boom'),
      statusCode: 500,
      code: null,
      request: { method: 'POST', route: { path: '/api/v1/gst/provider-accounts' }, body: { gspName: 'NIC', apiKey: 'AK-123', appKey: 'APP-9', clientSecret: 'cs' } },
    });
    expect(record.details.body).toEqual({ gspName: 'NIC', apiKey: '[removed]', appKey: '[removed]', clientSecret: '[removed]' });
  });

  it('F4: details.url is the route pattern, never the path as sent (a token in the path)', () => {
    const token = 'f3a9c2e1b7d84a6c9e0f1a2b3c4d5e6f';
    const record = buildErrorRecord({
      source: 's',
      exception: new Error('boom'),
      statusCode: 500,
      code: null,
      request: { method: 'GET', originalUrl: `/api/v1/print-share/${token}?copy=2&otp=1234`, route: { path: '/api/v1/print-share/:token' }, params: { token } },
    });
    expect(record.details.url).toBe('/api/v1/print-share/:token?copy=2&otp=%5Bremoved%5D');
    expect(JSON.stringify(record)).not.toContain(token);
    expect(detailUrl(null, `/api/v1/print-share/${token}/12?x=1`)).toBe('/api/v1/print-share/:value/:n?x=1');
    expect(detailUrl('/api/v1/a/:id', '/api/v1/a/5')).toBe('/api/v1/a/:id');
    expect(maskPath(`/a/${COMPANY}/b`)).toBe('/a/:id/b');
    expect(routeLabel('GET', null, `/api/v1/print-share/${token}`)).toBe('GET print-share/:value');
  });

  it('F4: a Prisma error keeps only its last line (the call arguments are never stored)', () => {
    const prismaError = new Error(
      'Invalid `prisma.gstCompanyCredential.create()` invocation:\n\n{\n  data: {\n    gccPassword: "hunter2",\n    gccAppKey: "APP-9"\n  }\n}\n\nArgument `gccCompanyId` is missing.',
    );
    prismaError.name = 'PrismaClientValidationError';
    prismaError.stack = `PrismaClientValidationError: ${prismaError.message}\n    at Mn (/app/node_modules/@prisma/client/runtime/library.js:29:1363)`;
    const record = buildErrorRecord({ source: 's', exception: prismaError, statusCode: 500, code: null, request: { method: 'POST', route: { path: '/api/v1/x' } } });
    expect(record.message).toBe('Argument `gccCompanyId` is missing.');
    expect(JSON.stringify(record)).not.toContain('hunter2');
    expect(JSON.stringify(record)).not.toContain('APP-9');
    expect(record.details.stack).toBe('PrismaClientValidationError: Argument `gccCompanyId` is missing.\n    at Mn (/app/node_modules/@prisma/client/runtime/library.js:29:1363)');
    expect(prismaSafeMessage('one line')).toBe('one line');
  });

  it('F9: the ERROR key holds the company, "-" without one', () => {
    const base = { source: 's', exception: new Error('boom'), statusCode: 500, code: null };
    const a = buildErrorRecord({ ...base, request: { method: 'GET', route: { path: '/api/v1/x' }, contextScope: { company_id: COMPANY } } });
    const none = buildErrorRecord({ ...base, request: { method: 'GET', route: { path: '/api/v1/x' } } });
    expect(a.key).toBe(`GET x|INTERNAL_ERROR|${COMPANY}|boom`);
    expect(none.key).toBe('GET x|INTERNAL_ERROR|-|boom');
  });

  it('N6: a huge body is walked only so far: keys, items, strings and the whole walk are capped', () => {
    const wide: Record<string, string> = {};
    for (let i = 0; i < 50_000; i++) wide[`k${i}`] = 'v';
    const out = stripSecrets(wide) as Record<string, unknown>;
    expect(Object.keys(out)).toHaveLength(STRIP_LIMITS.keys + 1);
    expect(out['[more keys]']).toBe('10000 or more');
    const long = stripSecrets('x'.repeat(20_000)) as string;
    expect(long.startsWith('x'.repeat(STRIP_LIMITS.string))).toBe(true);
    expect(long.endsWith('[12000 more characters]')).toBe(true);
    const many = stripSecrets(Array.from({ length: 150 }, () => Array.from({ length: 150 }, () => 1))) as unknown[][];
    const flat = JSON.stringify(many);
    expect(flat).toContain('[cut]');
    expect(many.flat().filter((v) => v === 1).length).toBeLessThan(STRIP_LIMITS.nodes);
    const record = buildErrorRecord({ source: 's', exception: new Error('boom'), statusCode: 500, code: null, request: { method: 'POST', route: { path: '/api/v1/x' }, body: wide } });
    expect(JSON.stringify(record.details.body).length).toBeLessThan(40_000);
  });

  it('F5: at most `max` hits are kept (key order), the rest one "and N more" row per company', () => {
    const OTHER = '019c8ea6-0000-7000-8000-000000000002';
    const rows = [
      ...['e', 'a', 'd', 'c', 'b'].map((d) => ({ company_id: COMPANY, doc_type: 'VOUCHER', doc_id: d, message: d })),
      ...['y', 'z'].map((d) => ({ company_id: OTHER, doc_type: 'VOUCHER', doc_id: d, message: d })),
    ];
    const hits = checkHitsOf('T2', rows);
    expect(capHits('T2', 'Draft', hits, 10)).toHaveLength(7);
    // Key order: OTHER's uuid sorts before COMPANY's.
    const capped = capHits('T2', 'Draft', hits, 3);
    expect(capped.slice(0, 3).map((h) => h.docId)).toEqual(['y', 'z', 'a']);
    expect(capped.slice(3)).toEqual([
      expect.objectContaining({ key: moreKey('T2', COMPANY), companyId: COMPANY, docId: null, detail: { more: 4, listed: 3, total: 7 } }),
    ]);
    expect(capped[3].message).toContain('found 4 more problem(s)');
    const one = capHits('T2', 'Draft', hits, 1);
    expect(one.map((h) => [h.docId, h.companyId, (h.detail as { more?: number } | null)?.more ?? null])).toEqual([
      ['y', OTHER, null],
      [null, OTHER, 1],
      [null, COMPANY, 5],
    ]);
    expect(one[1].key).toBe(`T2|${OTHER}|MORE|`);
  });

  it('F7: the window year, and which open rows a run may close', () => {
    expect(accYearLabelOf(new Date('2026-03-31T18:30:00Z'))).toBe('2026-2027'); // 01-04-2026 00:00 IST
    expect(accYearLabelOf(new Date('2026-03-31T18:29:59Z'))).toBe('2025-2026');
    expect(accYearLabelOf(accYearStartIst(new Date('2027-04-01T03:00:00Z')))).toBe('2027-2028');
    expect(insideCheckWindow(null, '2027-2028')).toBe(true);
    expect(insideCheckWindow('2027-2028', '2027-2028')).toBe(true);
    expect(insideCheckWindow('2026-2027', '2027-2028')).toBe(false);
  });

  it('F1: bug capture only where SERVER_ROLE=SITE is written', () => {
    expect(bugCaptureRoleFromText(' site ')).toBe('SITE');
    expect(bugCaptureRoleFromText('LIVE')).toBe('LIVE');
    expect(bugCaptureRoleFromText(undefined)).toBe('NONE');
    expect(bugCaptureRoleFromText('')).toBe('NONE');
    expect(bugCaptureRoleFromText('shop')).toBe('NONE');
    expect(bugCaptureRoleOf({ get: (k: string) => (k === 'SERVER_ROLE' ? 'SITE' : 'LIVE') } as never)).toBe('SITE');
    expect(bugCaptureRoleOf(null)).toBe('NONE');
  });
});
