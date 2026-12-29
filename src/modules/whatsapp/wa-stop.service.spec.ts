import { HttpException } from '@nestjs/common';
import { WaStopService } from './wa-stop.service';

const CO = 'co';
const N1 = '919865322154';
const N2 = '919865322155';
const STOPPED_ON = new Date('2026-12-14T19:00:00Z');

/** The party, the other ledgers with the numbers and the open rows; every write by its text. The live tests run the SQL. */
function harness(p: {
  party?: Record<string, unknown> | null;
  others?: Record<string, unknown>[];
  open?: string[];
  over?: boolean;
  added?: number;
  edit?: number[];
  offline?: boolean;
}) {
  let open = p.open ?? [];
  const party = p.party === undefined ? {} : p.party;
  const row = party && {
    id: 'P', name: 'ZT', raw: ['98653 22154', null, null], stoppedOn: null, customer: true, supplier: false, ...party,
  };
  const writes: { text: string; values: unknown[] }[] = [];
  const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    if (text.includes('pg_advisory_xact_lock')) return [{ locked: 1 }];
    if (text.includes('AS over')) return [{ over: p.over ?? false }];
    if (text.includes('UPDATE public.wa_stopped_number')) {
      writes.push({ text, values });
      const mine = values.find(Array.isArray) as string[];
      const closed = open.filter((n) => mine.includes(n));
      open = open.filter((n) => !mine.includes(n));
      return closed.map((phone) => ({ phone }));
    }
    if (text.includes('AS since')) {
      const asked = values.at(-1) as string[];
      return open.filter((n) => asked.includes(n)).map((phone) => ({ phone, since: STOPPED_ON }));
    }
    if (text.includes('AS "isParty"')) return p.others ?? [];
    if (text.includes('AS supplier')) return row ? [row] : [];
    throw new Error(`unexpected SQL: ${text}`);
  });
  const $executeRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    writes.push({ text, values });
    if (row && text.includes('led_wa_all_off_on = NULL') && values.at(-1) === 'P') row.stoppedOn = null;
    return p.added ?? 1;
  });
  const client = { $queryRaw, $executeRaw };
  const store = {
    prisma: { ...client, $transaction: (fn: (tx: unknown) => unknown) => fn(client) },
    loginCompanyId: () => CO,
    companyExists: async (id: string) => id !== 'nobody',
    offlineSite: () => p.offline ?? false,
    assertMainServer: () => {
      if (p.offline) throw new HttpException({ errors: [{ code: 'WA_SITE_OFFLINE' }] }, 409);
    },
    rights: async (menuId: number) => ({ edit: (p.edit ?? [10]).includes(menuId) }),
    right: async (_menu: number, right: string, _what: string, prefix: string) => {
      throw new HttpException({ errors: [{ code: `${prefix}_RIGHT_${right.toUpperCase()}` }] }, 403);
    },
    actor: async () => ({ userId: 'U', userName: 'VK', deviceId: null, branchId: null }),
  };
  const audit = { logEntityChange: jest.fn() };
  const service = new WaStopService(store as never, audit as never);
  const cleared = () => writes.filter((w) => w.text.includes('led_wa_all_off_on = NULL')).map((w) => w.values.at(-1));
  const lines = () => audit.logEntityChange.mock.calls.map(([l]) => l.pk);
  return { service, client, writes, cleared, lines, audit };
}
const other = (id: string, raw: string[], stoppedOn: Date | null = STOPPED_ON) => ({ id, name: id, raw, stoppedOn, isParty: true });
const code = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x: HttpException) => x);
  return e && [e.getStatus(), (e.getResponse() as { errors: { code: string }[] }).errors[0].code];
};

describe('a STOP comes in', () => {
  it.each([
    [{ added: 1 }, 'NEW'],
    [{ added: 0 }, 'SAME'],
  ])('%j: %s', async (p, kept) => {
    const h = harness(p);
    await expect(h.service.add(h.client as never, CO, N1, STOPPED_ON)).resolves.toBe(kept);
    expect(h.writes[0].text).toContain('DO NOTHING');
  });
  it('from before the last "Allow again": over, nothing written; 5 minutes for the clocks', async () => {
    const h = harness({ over: true });
    await expect(h.service.add(h.client as never, CO, N1, STOPPED_ON)).resolves.toBe('OVER');
    expect(h.client.$queryRaw.mock.calls.at(-1)?.slice(-2)).toEqual([STOPPED_ON, new Date('2026-12-14T19:05:00Z')]);
    expect(h.writes).toEqual([]);
  });
});

describe('who is stopped', () => {
  it('the number, with its day in India, and how many others have it', async () => {
    const h = harness({ open: [N1], others: [other('P', [N1]), other('Q', [N1]), { ...other('X', [N1]), isParty: false }] });
    await expect(h.service.status({ companyId: CO, partyId: 'P' })).resolves.toEqual({
      stopped: true, stoppedOn: '2026-12-15T00:30:00.000+05:30', stoppedOnText: '15/12/2026', numbers: [N1], sameNumber: 1, otherNumberOnly: false, canAllow: true,
    });
  });
  it('only the date on the ledger is left', async () => {
    const h = harness({ party: { stoppedOn: STOPPED_ON } });
    await expect(h.service.status({ companyId: CO, partyId: 'P' })).resolves.toMatchObject({ stopped: true, numbers: [], sameNumber: 0 });
  });
  it('with a phone: that number or his date, not another number of his; a landline cannot have typed STOP', async () => {
    const two = { raw: [N1, N2, null] };
    const ask = (phone: string, p = {}) => harness({ party: { ...two, ...p }, open: [N2] }).service.status({ companyId: CO, partyId: 'P', phone });
    await expect(ask('98653 22154')).resolves.toMatchObject({ stopped: false, stoppedOnText: null, numbers: [] });
    await expect(ask('98653 22155')).resolves.toMatchObject({ stopped: true, numbers: [N2] });
    await expect(ask('0422 2322154')).resolves.toMatchObject({ stopped: false });
    await expect(ask('98653 22154', { stoppedOn: STOPPED_ON })).resolves.toMatchObject({ stopped: true, numbers: [] });
  });
  it('another live company answers too, but Allow again is for the company of the login', async () => {
    const h = harness({ open: [N1] });
    await expect(h.service.status({ companyId: 'other', partyId: 'P' })).resolves.toMatchObject({ stopped: true, canAllow: false });
    expect(await code(h.service.allowAgain({ companyId: 'other', partyId: 'P', customerAsked: true }))).toEqual([404, 'LOOKUP_COMPANY_NOT_FOUND']);
  });
  it('about another company only whether and since when', async () => {
    const h = harness({ open: [N1], others: [other('Q', [N1])] });
    await expect(h.service.status({ companyId: 'other', partyId: 'P' })).resolves.toEqual({
      stopped: true, stoppedOn: '2026-12-15T00:30:00.000+05:30', stoppedOnText: '15/12/2026', numbers: [], sameNumber: 0,
      otherNumberOnly: false, canAllow: false,
    });
  });
  it.each<[string, Record<string, unknown>, string[], string | undefined, boolean]>([
    ['Phone 1 stopped, messages go to the WhatsApp number', { raw: [N2, N1, null] }, [N1], undefined, true],
    ['the number messages go to is stopped', { raw: [N1, N2, null] }, [N1], undefined, false],
    ['a landline is passed over, as a send does', { raw: ['0422 2322154', N1, N2] }, [N1], undefined, false],
    ['both stopped', { raw: [N1, N2, null] }, [N1, N2], undefined, false],
    ['he himself is stopped', { raw: [N2, N1, null], stoppedOn: STOPPED_ON }, [N1], undefined, false],
    ['nothing is stopped', { raw: [N2, N1, null] }, [], undefined, false],
    ['asked about that number', { raw: [N2, N1, null] }, [N1], N1, false],
  ])('otherNumberOnly: %s', async (_, party, open, phone, only) => {
    const state = await harness({ party, open }).service.status({ companyId: CO, partyId: 'P', phone });
    expect(state).toMatchObject({ otherNumberOnly: only, stopped: open.length > 0 || !!party.stoppedOn });
  });
  it('refusals', async () => {
    expect(await code(harness({}).service.status({ companyId: 'nobody', partyId: 'P' }))).toEqual([404, 'LOOKUP_COMPANY_NOT_FOUND']);
    expect(await code(harness({ party: null }).service.status({ companyId: CO, partyId: 'P' }))).toEqual([404, 'WA_PARTY_NOT_FOUND']);
    expect(await code(harness({}).service.status({ companyId: CO }))).toEqual([400, 'WA_BAD_NUMBER']);
  });
});

describe('Allow again', () => {
  const allow = (h: ReturnType<typeof harness>, customerAsked: unknown = true) =>
    h.service.allowAgain({ companyId: CO, partyId: 'P', customerAsked });

  it('closes his numbers, clears the dates, one history line each with the user', async () => {
    const h = harness({ party: { stoppedOn: STOPPED_ON }, open: [N1], others: [other('P', [N1]), other('Q', [N1])] });
    await expect(allow(h)).resolves.toMatchObject({ stopped: false, numbers: [] });
    expect([h.cleared(), h.lines()]).toEqual([['P', 'Q'], ['P', 'Q']]);
    expect(h.writes.filter((w) => w.text.includes('led_modified_on = now()')).map((w) => w.values)).toEqual([['U', 'P'], ['U', 'Q']]);
    expect(h.audit.logEntityChange.mock.calls[0][0]).toMatchObject({
      userId: 'U', notes: 'WhatsApp: allowed again, the customer asked',
      originalRecord: { ledWaAllOffOn: STOPPED_ON.toISOString(), waStoppedNumbers: N1 }, modifiedRecord: { ledWaAllOffOn: null, waStoppedNumbers: null },
    });
  });
  it('another customer keeps his date while another number of his is stopped', async () => {
    const h = harness({ open: [N1, N2], others: [other('Q', [N1, N2]), other('R', [N1], null)] });
    await allow(h);
    expect([h.cleared(), h.lines()]).toEqual([[], ['P']]);
  });
  it('only the date was left: his numbers get a closed row, others are not touched', async () => {
    const h = harness({ party: { stoppedOn: STOPPED_ON }, others: [other('Q', [N1])] });
    await allow(h);
    const insert = h.writes.find((w) => w.text.includes('INSERT INTO public.wa_stopped_number'));
    expect(insert?.values).toContainEqual([N1]);
    expect(h.cleared()).toEqual(['P']);
  });
  it('pressed twice: nothing more, no second line', async () => {
    const h = harness({ open: [N1] });
    await allow(h);
    await expect(allow(h)).resolves.toMatchObject({ stopped: false });
    expect(h.lines()).toEqual(['P']);
  });
  it.each<[string, Parameters<typeof harness>[0], unknown, unknown]>([
    ['not confirmed', {}, 'true', [400, 'WA_ALLOW_AGAIN_CONFIRM']],
    ['customer, no right', { edit: [22] }, true, [403, 'CUSTOMER_RIGHT_EDIT']],
    ['supplier, no right', { edit: [10], party: { customer: false, supplier: true } }, true, [403, 'PURCHASE_SUPPLIER_RIGHT_EDIT']],
    ['both, no right', { edit: [], party: { supplier: true } }, true, [403, 'CUSTOMER_RIGHT_EDIT']],
    ['both, one right is enough', { edit: [22], party: { supplier: true } }, true, null],
    ['a plain ledger', { party: { customer: false } }, true, [404, 'WA_PARTY_NOT_FOUND']],
    ['not there', { party: null }, true, [404, 'WA_PARTY_NOT_FOUND']],
    ["a shop's own server", { offline: true }, true, [409, 'WA_SITE_OFFLINE']],
  ])('%s', async (_, p, asked, refusal) => {
    const h = harness({ open: [N1], ...p });
    expect(await code(allow(h, asked))).toEqual(refusal);
    expect(h.writes.length > 0).toBe(refusal === null);
  });
});
