import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { HOSTILE } from './sheet-hostile';

/** The files run in a process of their own with a heap of 400 MB: one that runs out of memory cannot be caught in here. */
describe('files whose XML asks for a lot', () => {
  const big = ['1,200,000 pieces in one text', '5,000,000 unknown tags in a row', '400 sheets', 'a tail of 40,000,000 letters'];
  const nothing = ['row 4,000,000,000', 'the last cell of a sheet', 'tags never closed', '19,000,000 spaces in a value', '2,800,000 comments', 'a prefix on 3,300,000 tags', '1,500,000 empty CDATA in a value', '2,500,000 comments in a value', '9,000 rows with 2,000 spaces in the tag'];
  const damaged = ['indexes out of this world', '20 sheets on one part', '20 hidden sheets on one part', '6,000,000 tags without an end'];
  const want = (what: string): string => (big.includes(what) || what.startsWith('499 sheets') ? 'PUR_BILL_SHEET_FILE_TOO_BIG' : damaged.includes(what) ? 'PUR_BILL_SHEET_UNREADABLE' : nothing.includes(what) || what.startsWith('one tail') ? 'PUR_BILL_SHEET_EMPTY' : 'ok');
  const root = join(__dirname, '../../../../..');
  const child = spawnSync(process.execPath, ['--max-old-space-size=400', '-r', 'ts-node/register/transpile-only', '-r', 'tsconfig-paths/register', join(__dirname, 'sheet-hostile.ts')], { cwd: root, encoding: 'utf8', timeout: 170_000, maxBuffer: 50 * 1024 * 1024 });
  const lines = new Map(child.stdout.split('\n').filter((l) => l.startsWith('HOSTILE|')).map((l) => { const [, what, answer, ms, held] = l.split('|'); return [what, { answer, ms: Number(ms), held: Number(held) }]; }));
  if (process.env.SHOW_HOSTILE) console.log(child.stdout);
  it.each(Object.keys(HOSTILE))('%s', (what) => {
    const got = lines.get(what);
    expect(got?.answer).toBe(want(what));
    expect(got?.held).toBeLessThan(2000);                                                     // the aim is 500 ms; a busy build machine is slower
  });
  it('the process lived to the end', () => { expect([child.status, child.signal]).toEqual([0, null]); });
});
