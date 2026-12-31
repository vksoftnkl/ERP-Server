import { HttpException } from '@nestjs/common';
import { WaConnectionController } from './controllers/wa-connection.controller';
import { WaConnectionService } from './wa-connection.service';
import { WaSendService } from './wa-send.service';
import { WaStore } from './wa-store.service';
import { WA_SETTING_DEFAULTS } from './wa-settings.service';

/** Any call on it fails the test: a refused request must not get this far. */
const untouched = (name: string) =>
  new Proxy({}, { get: (_t, key) => () => { throw new Error(`${name}.${String(key)} was called`); } });

function controller(right: 'yes' | 'no') {
  const rights = jest.fn(async () => {
    if (right === 'no') throw new HttpException({ errors: [{ code: 'WA_RIGHT' }] }, 403);
  });
  const store = {
    right: rights,
    loginCompanyId: () => 'co',
    assertCompany: WaStore.prototype.assertCompany,
    prisma: untouched('prisma'),
    assertMainServer: () => { throw new Error('assertMainServer came before the company'); },
    row: () => { throw new Error('row was read'); },
  };
  const none = untouched('service') as never;
  const service = new WaConnectionService(store as never, none, none, none, none, none);
  return { rights, c: new WaConnectionController(service, none, store as never) };
}

const OTHER = { companyId: 'other' };
const ROUTES: [string, (c: WaConnectionController) => Promise<unknown>][] = [
  ['connection/get', (c) => c.get(OTHER)],
  ['connection/activate', (c) => c.activate({ ...OTHER, activationCode: 'X' })],
  ['connection/connect-start', (c) => c.connectStart(OTHER)],
  ['connection/refresh', (c) => c.refresh(OTHER)],
  ['connection/disconnect', (c) => c.disconnect(OTHER)],
  ['connection/rotate-key', (c) => c.rotateKey(OTHER)],
  ['connection/test', (c) => c.test({ ...OTHER, phone: '9000000001' })],
  ['settings/get', (c) => c.settingsGet(OTHER)],
  ['settings/save', (c) => c.settingsSave({ ...OTHER, defaultLanguage: 'en' })],
];

describe('307 routes: the right, then the login\'s own company, then the rest', () => {
  it.each(ROUTES)('%s for another company: 403 AUTH_COMPANY_NOT_ALLOWED, nothing touched', async (_name, call) => {
    const { c, rights } = controller('yes');
    const e = (await call(c).catch((x: unknown) => x)) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(403);
    expect((e.getResponse() as { errors: unknown[] }).errors).toEqual([
      { field: 'companyId', code: 'AUTH_COMPANY_NOT_ALLOWED', message: 'This login does not work in the company asked for' },
    ]);
    expect(rights).toHaveBeenCalledTimes(1);
  });
  it.each(ROUTES)('%s without the right: the right is refused first', async (_name, call) => {
    const e = (await call(controller('no').c).catch((x: unknown) => x)) as HttpException;
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('WA_RIGHT');
  });
});

describe('prepareTest: VK\'s test text in the company language, else English', () => {
  const row = (lang: string, status = 'APPROVED') => ({ name: 'nex_test_v1', lang, status, params: [], headerKind: 'NONE' });
  async function prepare(defaultLanguage: 'en' | 'ta', templates: unknown[]) {
    const create = jest.fn(async (args: { data: Record<string, unknown> }) => ({ wmlId: 'w', wmlAccYear: '2026-2027', ...args.data }));
    const store = {
      prisma: { $queryRaw: jest.fn(async () => [{ stopped: false }]), waMessageLog: { create } },
      row: jest.fn(async () => ({ wacState: 'CONNECTED' })),
      accYearOn: jest.fn(async () => '2026-2027'),
      istToday: () => '2026-12-31',
      templates: jest.fn(async () => templates),
    };
    const settings = { read: jest.fn(async () => ({ ...WA_SETTING_DEFAULTS, defaultLanguage })) };
    const none = {} as never;
    const service = new WaSendService(store as never, settings as never, none, none, none);
    const actor = { userId: null, userName: 'ZT', deviceId: null, branchId: null };
    const sent = await service.prepareTest({ companyId: 'co', phone: '9000000001', actor });
    return { sent, saved: create.mock.calls[0][0].data };
  }
  it('Tamil company, Tamil approved', async () => {
    const { sent, saved } = await prepare('ta', [row('en'), row('ta')]);
    expect(sent).toMatchObject({ status: 'SENDING', templateName: 'nex_test_v1', lang: 'ta', langNote: null, params: {}, pdf: null });
    expect(saved).toMatchObject({ wmlKind: 'TEST', wmlTemplateName: 'nex_test_v1', wmlLangWanted: 'ta', wmlLangSent: 'ta' });
  });
  it('Tamil company, only English approved: English, and the row says why', async () => {
    const { sent, saved } = await prepare('ta', [row('en'), row('ta', 'PENDING')]);
    expect(sent).toMatchObject({ status: 'SENDING', lang: 'en', langNote: 'ta not approved yet: sent in English' });
    expect(saved).toMatchObject({ wmlLangWanted: 'ta', wmlLangSent: 'en' });
  });
  it('not approved, or not there: a FAILED row WA_TEMPLATE_NOT_APPROVED', async () => {
    for (const templates of [[row('en', 'PENDING')], [], [{ ...row('en_US'), name: 'hello_world' }]]) {
      const { sent, saved } = await prepare('en', templates);
      expect(sent).toMatchObject({ status: 'FAILED', errorCode: 'WA_TEMPLATE_NOT_APPROVED' });
      expect(saved).toMatchObject({ wmlStatus: 'FAILED', wmlLangWanted: 'en', wmlLangSent: null });
    }
  });
});
