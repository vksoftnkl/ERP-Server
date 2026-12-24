import { BrItemIndex, normaliseBillItemName, rankSimilar, type BrMatchItem } from '../bill-read.match';
import { BR_MOST_LINES, parseBill, parseBillAsync } from '../bill-read.parser';
import { BR_ROW_WORDS, BR_SLOPE_WORDS, pageRows } from '../bill-read.rows';
import { editDistance } from '../bill-read.text';
import type { BrPage, BrWord } from '../bill-read.types';
import { runSteps } from '../bill-read.yield';

/**
 * OCR Read bill — the largest inputs the limits allow must not hold the server's one thread. In plain node each of these takes
 * 0.1 to 0.9 s with no block over 0.1 s; inside jest the same code runs some 5 times slower, hence the wide bounds. What they
 * catch is work that grows with the square or cube of the input (1 s to 36 s in plain node before 23-12-2026).
 */
const w = (t: string, x: number, y: number, c = 95): BrWord => ({ t, x, y, w: t.length * 5, h: 8, c });
const page = (words: BrWord[], source: BrPage['source'] = 'PDF_TEXT', width = 6000): BrPage => ({ source, width, height: 20000, words, qr: [] });
const rnd = (() => { let s = 7; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();
const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join('');
const head = (y: number) => [w('Description', 30, y), w('Qty', 300, y), w('Rate', 400, y), w('Amount', 500, y)];

/** Runs it while the event loop ticks: the whole time and the longest time nothing else could run. */
async function timed<T>(run: () => Promise<T>): Promise<{ result: T; ms: number; block: number }> {
  let block = 0, last = performance.now(), on = true;
  const tick = () => { const now = performance.now(); block = Math.max(block, now - last); last = now; if (on) setImmediate(tick); };
  setImmediate(tick);
  const from = performance.now();
  const result = await run();
  on = false;
  return { result, ms: performance.now() - from, block: Math.max(block, performance.now() - last) };
}

describe('the parser', () => {
  const rows95 = (cell: (r: number, c: number) => string) => page([w('Description', 30, 10), w('HSN', 300, 10), w('Unit', 380, 10),
    ...Array.from({ length: 95 }, (_, r) => [w(`Item${r}`, 30, 30 + r * 14), ...Array.from({ length: 60 }, (_x, c) => w(cell(r, c), 500 + c * 80, 30 + r * 14))]).flat()]);
  it.each<[string, () => BrPage[]]>([
    ['60 columns of figures without headings', () => [rows95(() => (rnd() * 1000).toFixed(2))]],
    ['60 columns of the same figure', () => [rows95(() => '1.00')]],
    ['20 scanned pages of 1500 words', () => Array.from({ length: 20 }, () => page(Array.from({ length: 1500 }, () => w(letters(9), rnd() * 5000, rnd() * 19000)), 'OCR'))],
    ['30000 words, one a row', () => Array.from({ length: 5 }, () => page(Array.from({ length: 6000 }, (_, i) => w(`descriptixxs${letters(1)}`, 30, i * 3)), 'OCR'))],
    ['30000 words on five rows', () => Array.from({ length: 5 }, () => page(Array.from({ length: 6000 }, (_, i) => w(i % 2 ? 'no' : 'inv', i * 16, 20)), 'PDF_TEXT', 100000))],
    ['7490 lines whose figures all read two ways', () => Array.from({ length: 5 }, () => page([...head(1), ...Array.from({ length: 1498 }, (_, r) => [w(`Item${r}`, 30, 20 + r * 12), w('68686868', 300, 20 + r * 12), w('88866688.86', 400, 20 + r * 12), w('8686868686.88', 500, 20 + r * 12)]).flat()], 'OCR'))],
  ])('%s', async (_what, pages) => {
    const input = pages();
    const t = await timed(() => parseBillAsync(input));
    expect(t.ms).toBeLessThan(15000);
    expect(t.block).toBeLessThan(1500);
  }, 40000);
  it('finds qty, rate and amount among 60 columns without headings', () => {
    const r = parseBill([rows95((row, c) => (c === 20 ? `${(row % 7) + 2}` : c === 31 ? `${row + 10}.50` : c === 58 ? (((row % 7) + 2) * (row + 10.5)).toFixed(2) : `${(row * 37 + c * 101) % 990}.${10 + ((row * c) % 89)}`))]);
    expect(r.lines).toHaveLength(95);
    expect([r.lines[3].cells.qty?.value, r.lines[3].cells.rate?.value, r.lines[3].cells.amount?.value]).toEqual([5, 13.5, 67.5]);
  });
  it('reads the first 1000 lines of a longer bill, and says so', () => {
    const r = parseBill([page([...head(1), ...Array.from({ length: 1200 }, (_, i) => [w(`Item${i}`, 30, 20 + i * 12), w('2', 300, 20 + i * 12), w('10.00', 400, 20 + i * 12), w('20.00', 500, 20 + i * 12)]).flat()])]);
    expect(r.lines).toHaveLength(BR_MOST_LINES);
    expect(r.checks.find((c) => c.code === 'BR_LINE_MISSING')).toMatchObject({ level: 'ERROR', message: 'This bill has 1200 lines; only the first 1000 were read.' });
  });
  it('in steps or in one go: the same answer, also when the straightened rows are used again', async () => {
    const pages = [page([...head(1), ...Array.from({ length: 40 }, (_, i) => [w(`Item${i}`, 30, 20 + i * 12), w('2', 300, 20 + i * 12), w('10.00', 400, 20 + i * 12), w('20.00', 500, 20 + i * 12)]).flat()], 'OCR', 700)];
    const rows: never[] = [];
    const a = await parseBillAsync(pages, { rows });
    expect(rows).toHaveLength(1);
    expect(a).toEqual(parseBill(pages));
    expect(await parseBillAsync(pages, { rows, layout: a.detectedLayout })).toEqual(parseBill(pages, { layout: a.detectedLayout }));
  });
});

describe('rows', () => {
  it('a dense tilted page (more words than the slope is told from) still falls into its rows', () => {
    const words = Array.from({ length: 130 }, (_, r) => Array.from({ length: 7 }, (_x, c) => { const x = 30 + c * 80, y = 40 + r * 14; return { ...w(`r${r}c${c}`, x, y), y: y - 0.04 * (x - 300) }; })).flat();
    expect(words.length).toBeGreaterThan(BR_SLOPE_WORDS);
    const got = pageRows({ source: 'OCR', width: 600, height: 1900, words }, 1).rows.map((r) => r.toks.map((t) => t.t).join(' '));
    expect(got).toEqual(Array.from({ length: 130 }, (_, r) => Array.from({ length: 7 }, (_x, c) => `r${r}c${c}`).join(' ')));
  });
  it('an endless row is cut, no word is lost', () => {
    const rows = pageRows(page(Array.from({ length: 1000 }, (_, i) => w('a', i * 6, 10))), 1).rows;
    expect(rows.every((r) => r.toks.length <= BR_ROW_WORDS)).toBe(true);
    expect(rows.reduce((n, r) => n + r.toks.length, 0)).toBe(1000);
  });
  it('editDistance is exact up to its limit', () => {
    const full = (a: string, b: string) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
    const word = () => Array.from({ length: Math.floor(rnd() * 8) }, () => 'abc'[Math.floor(rnd() * 3)]).join('');
    for (let n = 0; n < 3000; n++) { const a = word(), b = word(), max = n % 4; expect([a, b, max, editDistance(a, b, max)]).toEqual([a, b, max, Math.min(full(a, b), max + 1)]); }
  });
});

describe('the item search', () => {
  const V = 'GREEN TEA CLASSIC CLSC PREMIUM PREM SHAMPOO SHMP SOAP HAIR CREAM CREME BISCUIT BIS CHOCOLATE CHOCO MILK RICE BASMATI OIL GOLD SILVER LARGE'.split(' '), U = ['500 g', '200G', '1 KG', '90 ml', '', '10 PCS'];
  const any = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  const name = () => `${Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => any(V)).join(' ')} ${any(U)}`;
  const items = (n: number): BrMatchItem[] => Array.from({ length: n }, (_, i) => ({ itemId: `i${i}`, itemName: name(), hsn: any([null, '090240', '3305']), gstPct: any([null, 5, 18]), mrp: any([null, 10, 20]) }));
  it('gives what a full comparison with every item gives', () => {
    // each item ranked alone is a full comparison: no other item can push it out
    for (const n of [1, 5, 60]) {
      const list = items(n), index = runSteps(BrItemIndex.build(list));
      for (let k = 0; k < 60; k++) {
        const hint = { name: name(), hsn: any([null, '09024000']), gstPct: any([null, 5]), mrp: any([null, 10]) };
        const full = list.flatMap((it) => rankSimilar(hint, [it]).candidates).sort((a, b) => b.score - a.score || a.itemName.localeCompare(b.itemName));
        const got = index.rank(hint);
        expect(got.candidates.map((c) => [c.itemName, c.score])).toEqual(full.slice(0, 5).map((c) => [c.itemName, c.score]));
        expect(got.pick === null).toBe(!(full[0] && full[0].score >= 0.6 && (!full[1] || full[0].score - full[1].score >= 0.05)));
      }
    }
  });
  it('150 lines against 5000 items', () => {
    const list = items(5000).map((it, i) => ({ ...it, itemName: `${it.itemName} ${i % 700}` }));
    const from = performance.now();
    const index = runSteps(BrItemIndex.build(list));
    for (let i = 0; i < 150; i++) index.rank({ name: normaliseBillItemName(`${name()} ${i}`), hsn: null, gstPct: 5, mrp: null });
    expect(performance.now() - from).toBeLessThan(2500);
  });
});
