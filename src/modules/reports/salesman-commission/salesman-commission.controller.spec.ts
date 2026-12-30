import type { INestApplication } from '@nestjs/common';
import { VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import * as request from 'supertest';
import { SalesmanCommissionAccountsService } from './salesman-commission.accounts.service';
import { SalesmanCommissionController } from './salesman-commission.controller';
import { SalesmanCommissionService } from './salesman-commission.service';
import { SalesmanCommissionErrorCode } from './types/salesman-commission.types';

const ID = '019c6f6c-be87-7a11-8905-36092c46e501';
const ask = { companyId: ID, month: '2026-12-01' };
const KEY = 'a'.repeat(64);

describe('reports/salesman-commission over HTTP, the service left out', () => {
  const service = {
    filters: jest.fn(async () => ({ months: [] })),
    summary: jest.fn(async () => ({ salesmen: [] })),
    detail: jest.fn(async () => ({ rows: [] })),
    leftOut: jest.fn(async () => ({ rowCount: 0 })),
    shops: jest.fn(async () => ({ shops: [] })),
    approve: jest.fn(async () => ({ monthId: ID })),
    export: jest.fn(async () => ({ bills: [] })),
    view: jest.fn(async () => ({ rows: [] })),
    post: jest.fn(async () => ({ rows: [] })),
    cancel: jest.fn(async () => ({ rows: [] })),
  };
  let app: INestApplication;
  const post = (route: string, body: object) =>
    request(app.getHttpServer()).post(`/v1/reports/salesman-commission/${route}`).send(body);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SalesmanCommissionController],
      providers: [
        { provide: SalesmanCommissionService, useValue: service },
        { provide: SalesmanCommissionAccountsService, useValue: service },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(createHouseValidationPipe());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['summary', 'summary', { ...ask, branchId: null, empId: ID }],
    ['detail', 'detail', { ...ask, empId: ID, schemeId: 'CARD' }],
    ['detail', 'detail', { ...ask, empId: ID, schemeId: null }],
    ['left-out', 'leftOut', { ...ask, branchId: ID, empId: null, kind: 'NO_COST' }],
    ['left-out', 'leftOut', { ...ask, kind: null }],
    ['shops', 'shops', ask],
    ['approve', 'approve', { ...ask, figuresKey: KEY, shopsChecked: false }],
    ['export', 'export', ask],
    ['accounts', 'view', ask],
    ['accounts', 'view', { ...ask, entryDate: null }],
    ['accounts', 'view', { ...ask, entryDate: '2026-12-31' }],
    ['post-accounts', 'post', { ...ask, entryDate: '2026-12-31' }],
    ['cancel-accounts', 'cancel', { ...ask, cmeId: ID, reason: 'wrong ledger' }],
    // Without a reason it reaches the service, which has the words for it.
    ['cancel-accounts', 'cancel', { ...ask, cmeId: ID }],
  ] as const)('POST %s answers 200', async (route, method, body) => {
    const { status, body: answer } = await post(route, body);
    expect([status, answer.success]).toEqual([200, true]);
    expect(service[method]).toHaveBeenCalledWith(expect.objectContaining(body));
  });

  it('GET filters', async () => {
    const { status } = await request(app.getHttpServer()).get(
      `/v1/reports/salesman-commission/filters?companyId=${ID}`,
    );
    expect(status).toBe(200);
    expect(service.filters).toHaveBeenCalledWith(expect.objectContaining({ companyId: ID }));
  });

  it.each([
    ['summary', { ...ask, month: '2026-12-15' }],
    ['summary', { ...ask, month: '2026-13-01' }],
    ['summary', { companyId: ID }],
    ['summary', { ...ask, from: '2026-12-01' }],
    ['summary', { ...ask, branchId: 'x' }],
    ['detail', ask],
    ['detail', { ...ask, empId: ID, schemeId: 'x' }],
    ['left-out', { ...ask, kind: 'x' }],
    ['approve', { ...ask, figuresKey: 'x', shopsChecked: true }],
    ['approve', { ...ask, figuresKey: KEY }],
    ['approve', { ...ask, figuresKey: KEY, shopsChecked: 'false' }],
    ['accounts', { ...ask, entryDate: '31/12/2026' }],
    ['accounts', { ...ask, branchId: ID }],
    ['post-accounts', ask],
    ['post-accounts', { ...ask, entryDate: null }],
    ['post-accounts', { ...ask, entryDate: '2026-02-31' }],
    ['post-accounts', { ...ask, entryDate: '2026-12-31', amount: 5 }],
    ['cancel-accounts', { ...ask, reason: 'x' }],
    ['cancel-accounts', { ...ask, cmeId: 'x', reason: 'x' }],
    ['cancel-accounts', { ...ask, cmeId: ID, reason: 'x'.repeat(251) }],
  ])('POST %s refuses %j', async (route, body) => {
    expect((await post(route, body)).status).toBe(400);
    for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
  });
});

describe('Salesman Commission refusals in prisma/seed/Error_Messages.json', () => {
  const file = resolve(__dirname, '../../../../prisma/seed/Error_Messages.json');
  const { rows } = JSON.parse(readFileSync(file, 'utf8')) as {
    rows: Record<'code' | 'variant' | 'lang' | 'title' | 'line' | 'todo', string>[];
  };
  const wording = (code: string, variant = '') =>
    rows.filter((m) => m.code === code && m.lang === 'en' && m.variant === variant);

  it.each([
    ...Object.values(SalesmanCommissionErrorCode),
    'SMC_RIGHT_POST',
    'SMC_RIGHT_EXPORT',
    'SMC_RIGHT_CREATE',
    'SMC_RIGHT_CANCEL',
  ])('%s', (code) => {
    const found = wording(code);
    expect(found).toHaveLength(1);
    expect(found[0].title && found[0].line && found[0].todo).toBeTruthy();
  });

  it.each(['SMC_RIGHT_VIEW', 'SMC_COMPANY_REQUIRED'])('%s has its own words here', (code) => {
    const found = wording(code, 'screen=STATEMENT');
    expect(found).toHaveLength(1);
    expect(found[0].todo).not.toMatch(/save/i);
  });

  it.each(['SMC_HEAD_OFFICE_ONLY', 'SMC_RIGHT_CREATE'])(
    '%s speaks of accounts in its window',
    (code) => {
      const found = wording(code, 'screen=ACCOUNTS');
      expect(found).toHaveLength(1);
      expect(found[0].line).toMatch(/accounts/);
    },
  );
});
