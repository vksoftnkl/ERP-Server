import { Prisma } from '@prisma/client';
import { buildLines, countsOf, dayPlus, detailOf, holdingsOf, kgPerBird, savedOf, slotsOf, totalsOf, type Clock, type Count, type Holding } from '../meat-day.rules';
import type { BirdCountRow, CountRow, HoldingRow, MovementRow } from '../meat-day.sql';

/** For the specs: a small shop's papers, placed into the shifts as movementsSql places them. */
export const CLOCK: Clock = { dayStart: '04:00', shift2Start: '13:30' };
export const BIRD = 'bird';
export const MEAT = 'meat';
export const KGB = 2.066;
export const D = (v: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(v);
/** '2026-12-24 13:42' on the shop's clock. */
export const us = (ist: string): number => Date.parse(`${ist.replace(' ', 'T')}:00+05:30`) * 1000;

export interface Paper {
  at: string;
  item?: string;
  godown?: string;
  txn: string;
  /** Signed. */
  kg: number;
  /** The birds the paper itself carries. */
  birds?: number;
  doc?: string;
  /** The time of its first version, when it was amended since. */
  first?: string;
  saved?: string;
  party?: string;
  internal?: boolean;
}

export const holding = (itemId: string, godownId = 'main'): HoldingRow => ({ itemId, godownId, godown: godownId.toUpperCase(), lotId: `${itemId}-${godownId}` });

export function count(at: string, docDate: string, shift: number | null, itemId: string, kg: number, more: Partial<CountRow> & { godown?: string; savedAt?: string } = {}): CountRow {
  const { godown = 'main', savedAt, ...rest } = more;
  return {
    itemId, godownId: godown, lotId: `${itemId}-${godown}`, refno: `PHY ${at}`, docDate, shift, atUs: BigInt(us(at)), savedUs: BigInt(us(savedAt ?? at)), by: 'SATHYARAJ',
    kg: D(kg), shelfKg: D(kg), undeliveredKg: D(0), birds: null, rate: D(itemId === MEAT ? 223.55 : 114.915), ...rest,
  };
}
/** A count of birds: the kg is birds x last receipt's kg. */
export const countBirds = (at: string, docDate: string, shift: number | null, birds: number, more: Parameters<typeof count>[5] = {}): CountRow =>
  count(at, docDate, shift, BIRD, D(birds).times(KGB).toNumber(), { birds, ...more });

/** What movementsSql answers: papers between their holding's cuts, by the time of their first version. */
export function movementsOf(papers: readonly Paper[], holdings: readonly Holding[]): MovementRow[] {
  const by = new Map<string, MovementRow & { lateKg: Prisma.Decimal }>();
  papers.forEach((p, i) => {
    const h = holdings.findIndex((x) => x.itemId === (p.item ?? MEAT) && x.godownId === (p.godown ?? 'main'));
    const own = us(p.at);
    const eff = p.first ? Math.min(own, us(p.first)) : own;
    const n = holdings[h].cuts.filter((c) => c < eff).length;
    if (n < 1 || n >= holdings[h].cuts.length) return;
    const doc = p.doc ?? `doc${i}`;
    const key = `${h}|${n}|${p.txn}|${doc}`;
    const row = by.get(key) ?? {
      h: h + 1, n, txn: p.txn, internal: p.internal ?? false, fromBird: p.txn.startsWith('REPACK'), doc, kg: D(0), atUs: BigInt(eff), refno: doc,
      partyId: p.party ?? null, postedUs: BigInt(us(p.saved ?? p.at)), late: null, lateKg: D(0),
    };
    row.kg = row.kg.plus(p.kg);
    if (us(p.saved ?? p.at) > savedOf(holdings[h])[n - 1]) row.lateKg = row.lateKg.plus(p.kg);
    by.set(key, row);
  });
  return [...by.values()].filter((r) => !r.kg.isZero() || !r.lateKg.isZero()).map(({ lateKg, ...r }) => ({ ...r, late: lateKg.isZero() ? null : [r.doc!] }));
}

export function run(o: { from: string; to?: string; now?: string; papers: readonly Paper[]; counts?: readonly CountRow[]; holdings?: readonly HoldingRow[] }) {
  const to = o.to ?? o.from;
  const slots = slotsOf(dayPlus(o.from, -1), to, CLOCK);
  const counts: Count[] = countsOf(o.counts ?? [], CLOCK);
  const holdings = holdingsOf(o.holdings ?? [holding(BIRD), holding(MEAT)], BIRD, counts, slots);
  const birdCounts: BirdCountRow[] = o.papers.flatMap((p, i) => (p.birds === undefined ? [] : [{ doc: p.doc ?? `doc${i}`, birds: p.birds, kg: null }]));
  const built = buildLines({
    slots,
    holdings,
    movements: movementsOf(o.papers, holdings),
    birdCounts,
    perBird: kgPerBird([{ docDate: '2026-12-01', perCount: D(KGB) }], { minKg: null, maxKg: null }),
    clock: CLOCK,
    nowUs: us(o.now ?? '2026-12-31 12:00'),
  });
  const shown = built.lines.slice(2);
  const names = new Map([[BIRD, 'LIVE BROILER'], [MEAT, 'BROILER MEAT']]);
  const parties = new Map([['a', 'HOTEL ANNAPOORNA'], ['s', 'HOTEL SARAVANA']]);
  return { lines: shown.map((l) => l.line), totals: totalsOf(shown), detail: (i: number) => detailOf(built, i + 2, { slots, counts, parties, names }) };
}

/** The six lines of the plan's picture: date, shift, bought, sent, sold alive, cleaned, dead, counted, made kg, billed, challan, spoiled, counted kg. */

export const EXAMPLE: ReadonlyArray<readonly [string, 1 | 2, number, number, number, number, number, number | null, number, number, number, number, number | null]> = [
  ['2026-12-23', 1, 600, 200, 6, 250, 4, 259, 353.9, 271.3, 40, 0.5, 58.3],
  ['2026-12-23', 2, 0, 0, 3, 112, 2, 142, 158.7, 170.4, 22, 0.6, 22.2],
  ['2026-12-24', 1, 895, 300, 12, 270, 3, 450, 384.45, 232.4, 60, 0.8, 106.75],
  ['2026-12-24', 2, 0, 0, 5, 160, 1, 284, 226.4, 251.3, 24, 1.25, 55.9],
  ['2026-12-25', 1, 590, 200, 8, 240, 2, null, 338.2, 246.5, 48, 0, null],
  ['2026-12-25', 2, 0, 0, 4, 155, 0, 266, 219.8, 236.15, 30, 0.9, 52.1],
];

export function example(): { papers: Paper[]; counts: CountRow[] } {
  const papers: Paper[] = [];
  const counts: CountRow[] = [countBirds('2026-12-22 21:48', '2026-12-22', 2, 120), count('2026-12-22 21:48', '2026-12-22', 2, MEAT, 18.6)];
  for (const [day, shift, bought, sent, alive, cleaned, dead, birds, made, billed, challan, spoiled, kg] of EXAMPLE) {
    const t = `${day} ${shift === 1 ? '10' : '18'}:`;
    const bird = (m: string, txn: string, n: number, own: boolean) => n && papers.push({ at: t + m, item: BIRD, txn, kg: D(n).times(txn === 'PURCHASE' ? KGB : -KGB).toNumber(), ...(own ? { birds: n } : {}) });
    bird('00', 'PURCHASE', bought, true);
    bird('05', 'TRANSFER_OUT', sent, false);
    bird('10', 'SALE', alive, false);
    bird('15', 'REPACK_OUT', cleaned, true);
    bird('20', 'DAMAGE', dead, true);
    papers.push({ at: t + '15', txn: 'REPACK_IN', kg: made }, { at: t + '30', txn: 'SALE', kg: -billed });
    if (day === '2026-12-24' && shift === 1) papers.push({ at: t + '31', txn: 'DC_ISSUE', kg: -28.5, party: 'a' }, { at: t + '32', txn: 'DC_ISSUE', kg: -31.5, party: 's' });
    else papers.push({ at: t + '31', txn: 'DC_ISSUE', kg: -challan, party: 'a' });
    if (spoiled) papers.push({ at: t + '40', txn: 'DAMAGE', kg: -spoiled });
    const at = `${day} ${shift === 1 ? '13:42' : '21:48'}`;
    if (birds !== null) counts.push(countBirds(at, day, shift, birds));
    if (kg !== null) counts.push(count(at, day, shift, MEAT, kg));
  }
  return { papers, counts };
}
