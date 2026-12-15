import {
  PriceListRunStore,
  RUN_CAP_PER_USER,
  RUN_CAP_TOTAL,
  RUN_IDLE_MS,
  RUN_ROW_CAP_TOTAL,
  type RunData,
} from './price-list-run.store';
import type { PriceListRow } from './types/price-list.types';

const CO = 'c0000000-0000-0000-0000-000000000001';

function data(rows = 1): RunData {
  return {
    choices: {} as RunData['choices'],
    head: {} as RunData['head'],
    levels: [],
    tiles: {} as RunData['tiles'],
    changedSinceFrom: { mode: 'NONE', date: null, sentOnText: null },
    groups: [],
    schemes: [],
    warnings: [],
    rows: Array.from({ length: rows }, (_, i) => ({ itemId: `i${i}` }) as PriceListRow),
    extra: new Map(),
    stockRead: false,
    at: '2026-12-14T11:42:00',
    fyText: null,
    company: { addr1: null, addr2: null, addr3: null, gstin: null, phone: null },
  };
}

describe('PriceListRunStore (decision 4)', () => {
  let store: PriceListRunStore;
  let t: number;

  beforeEach(() => {
    store = new PriceListRunStore();
    t = 1_000_000;
    store.now = () => t;
  });

  it('answers only its own user, and only for its company when named', () => {
    const run = store.put('u1', CO, data());
    expect(store.get(run.runId, 'u1')?.runId).toBe(run.runId);
    expect(store.get(run.runId, 'u2')).toBeNull();
    expect(store.get(run.runId, 'u1', { companyId: 'other' })).toBeNull();
    expect(store.get(run.runId, 'u1', { companyId: CO })?.runId).toBe(run.runId);
    expect(store.get('nope', 'u1')).toBeNull();
  });

  it('lives 15 minutes idle; every read renews it', () => {
    const run = store.put('u1', CO, data());
    t += RUN_IDLE_MS - 1;
    expect(store.get(run.runId, 'u1')).not.toBeNull();
    t += RUN_IDLE_MS - 1;
    expect(store.get(run.runId, 'u1')).not.toBeNull();
    expect(store.expiresAt(run)).toBe(t + RUN_IDLE_MS);
    t += RUN_IDLE_MS + 1;
    expect(store.get(run.runId, 'u1')).toBeNull();
  });

  it(`keeps ${RUN_CAP_PER_USER} runs per user: the oldest goes`, () => {
    const ids = Array.from({ length: RUN_CAP_PER_USER + 1 }, () => {
      t += 1;
      return store.put('u1', CO, data()).runId;
    });
    expect(store.get(ids[0], 'u1')).toBeNull();
    expect(store.get(ids[ids.length - 1], 'u1')).not.toBeNull();
    expect(store.size().runs).toBe(RUN_CAP_PER_USER);
  });

  it(`caps ${RUN_CAP_TOTAL} runs and ${RUN_ROW_CAP_TOTAL} rows in all; the newest always stays`, () => {
    for (let i = 0; i < RUN_CAP_TOTAL + 5; i++) {
      t += 1;
      store.put(`u${i}`, CO, data());
    }
    expect(store.size().runs).toBe(RUN_CAP_TOTAL);
    t += 1;
    const big = store.put('big', CO, data(RUN_ROW_CAP_TOTAL + 10));
    expect(store.get(big.runId, 'big')).not.toBeNull();
    expect(store.size().runs).toBe(1);
  });
});
