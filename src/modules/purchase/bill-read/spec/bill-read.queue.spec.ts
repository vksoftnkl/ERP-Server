import { BrSheetQueue } from '../bill-read.queue';
import { refusal } from './sheet-maker';

// Read bill from Excel — only a few files are read at a time
const gate = () => { let open!: () => void; const shut = new Promise<void>((r) => { open = r; }); return { shut, open }; };
const tick = () => new Promise((r) => setImmediate(r));

it('two at a time, the next in their order, and a place is given on after an error too', async () => {
  const q = new BrSheetQueue({ atOnce: 2, waiting: 8, ms: 5000 }), gates = [gate(), gate(), gate(), gate()], started: number[] = [];
  const jobs = gates.map((g, i) => q.run(async () => { started.push(i); await g.shut; if (i === 0) throw new Error('bad file'); return i; }));
  await tick(); expect(started).toEqual([0, 1]);
  gates[0].open(); await expect(jobs[0]).rejects.toThrow('bad file');
  await tick(); expect(started).toEqual([0, 1, 2]);
  gates.forEach((g) => g.open());
  expect(await Promise.all(jobs.slice(1))).toEqual([1, 2, 3]);
  expect(await q.run(async () => 'free again')).toBe('free again');
});
it('too many waiting: refused at once; waited too long: refused, and its place is not lost', async () => {
  const q = new BrSheetQueue({ atOnce: 1, waiting: 1, ms: 30 }), g = gate();
  const first = q.run(() => g.shut), ran = jest.fn(async () => 1), second = refusal(() => q.run(ran));
  expect(await refusal(() => q.run(ran))).toEqual({ status: 429, code: 'PUR_BILL_SHEET_BUSY' });
  expect(await second).toEqual({ status: 429, code: 'PUR_BILL_SHEET_BUSY' });
  expect(ran).not.toHaveBeenCalled();
  g.open(); await first;
  expect(await q.run(ran)).toBe(1);
});
