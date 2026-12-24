import * as fs from 'fs';
import * as path from 'path';
import { parseBill } from '../bill-read.parser';
import type { BrPage } from '../bill-read.types';
import { fmtScore, scoreBill, type BrTruth } from './score';

/**
 * OCR Read bill — the 14 made-up sample bills (Shared/Prathap/purchase/ocr/samples/ → fixtures/: the words as the desktop
 * sends them, and the truth the bills were printed from). The parser is told nothing about a bill: no file name, no supplier.
 *
 * THE RULE: no wrong value is ever shown as OK (wrongOk = 0), and no check offers a wrong value.
 * Two sets of readings of the same 14 bills: fixtures-engine/ (the Qt engine, what the desktop sends) and fixtures/ (the first proof, poorer).
 * The floors below are what the parser reads today (23-12-2026); a change that reads less fails here.
 * A name, batch or code read from a picture is never OK here (nothing proves it): it counts as read, for a look.
 *   read     cells right, shown OK or for a look (of `cells`)        offered  cells left empty with the right value offered
 *   missing  cells left empty, nothing offered                       flagged  wrong value, shown LOOK / ERROR
 * A name is compared ignoring spaces ("100g" = "100 g"); a blank printed cell = 0; tax may differ by a paisa (CGST and SGST are each rounded).
 */
const TRUTH = path.join(__dirname, 'fixtures');
const SETS = ['fixtures-engine', 'fixtures'] as const;
const OUR_GSTIN = '33AAAAA9000A1ZR';
interface Floor { lines: number; cells: number; read: number; offered: number; missing: number; flagged: number; header: number; wrongOffer?: number }
/** 07: the sample's QR carries 15/12/2026, its print 18.12.26: the QR's date is offered (the one "wrong offer"), the print stays, for a look. */
const FLOORS: Record<string, Record<string, Floor>> = {
  // the Qt engine's readings (run-engine, 23-12-2026): what the desktop really sends
  'fixtures-engine': {
    '01-pdf-boxed':             { lines: 10, cells: 70, read: 70, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 70 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '02-pdf-discount-free':     { lines: 11, cells: 110, read: 110, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 110 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '03-pdf-batch-expiry':      { lines: 12, cells: 120, read: 120, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 120 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '04-pdf-other-state-igst':  { lines: 9, cells: 63, read: 63, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 63 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '05-pdf-two-pages':         { lines: 45, cells: 315, read: 315, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 315 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '06-pdf-odd-headings':      { lines: 8, cells: 48, read: 48, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 48 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '07-pdf-einvoice-qr':       { lines: 9, cells: 63, read: 63, offered: 0, missing: 0, flagged: 0, header: 7, wrongOffer: 1 },   // OK 63 look 0; header OK 6 look 1 offered 0 missing 0 flagged 0; WRONG-OK 0
    '08-scan-flat-300':         { lines: 10, cells: 70, read: 70, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 60 look 10; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '09-scan-tilted':           { lines: 12, cells: 84, read: 84, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 72 look 12; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '10-scan-low-150':          { lines: 10, cells: 70, read: 70, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 60 look 10; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '11-photo-good-light':      { lines: 9, cells: 63, read: 63, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 54 look 9; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '12-photo-poor-light':      { lines: 9, cells: 63, read: 59, offered: 0, missing: 0, flagged: 4, header: 7 },   // OK 54 look 5; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '13-scan-dot-matrix':       { lines: 9, cells: 63, read: 55, offered: 1, missing: 1, flagged: 6, header: 6 },   // OK 22 look 33; header OK 3 look 3 offered 0 missing 0 flagged 1; WRONG-OK 0
    '14-photo-thermal-roll':    { lines: 7, cells: 28, read: 28, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 21 look 7; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
  },
  // the first proof's readings: poorer, kept as the harder set
  fixtures: {
    '01-pdf-boxed':             { lines: 10, cells: 70, read: 70, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 70 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '02-pdf-discount-free':     { lines: 11, cells: 110, read: 110, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 110 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '03-pdf-batch-expiry':      { lines: 12, cells: 120, read: 120, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 120 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '04-pdf-other-state-igst':  { lines: 9, cells: 63, read: 63, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 63 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '05-pdf-two-pages':         { lines: 45, cells: 315, read: 315, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 315 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '06-pdf-odd-headings':      { lines: 8, cells: 48, read: 48, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 48 look 0; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '07-pdf-einvoice-qr':       { lines: 9, cells: 63, read: 63, offered: 0, missing: 0, flagged: 0, header: 7, wrongOffer: 1 },   // OK 63 look 0; header OK 6 look 1 offered 0 missing 0 flagged 0; WRONG-OK 0
    '08-scan-flat-300':         { lines: 10, cells: 70, read: 70, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 60 look 10; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '09-scan-tilted':           { lines: 12, cells: 84, read: 84, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 72 look 12; header OK 6 look 1 offered 0 missing 0 flagged 0; WRONG-OK 0
    '10-scan-low-150':          { lines: 10, cells: 70, read: 68, offered: 1, missing: 0, flagged: 1, header: 7 },   // OK 56 look 12; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '11-photo-good-light':      { lines: 9, cells: 63, read: 63, offered: 0, missing: 0, flagged: 0, header: 7 },   // OK 54 look 9; header OK 7 look 0 offered 0 missing 0 flagged 0; WRONG-OK 0
    '12-photo-poor-light':      { lines: 9, cells: 63, read: 45, offered: 4, missing: 9, flagged: 5, header: 5 },   // OK 8 look 37; header OK 1 look 4 offered 0 missing 2 flagged 0; WRONG-OK 0
    '13-scan-dot-matrix':       { lines: 9, cells: 63, read: 38, offered: 15, missing: 5, flagged: 5, header: 2 },   // OK 5 look 33; header OK 0 look 2 offered 0 missing 3 flagged 2; WRONG-OK 0
    '14-photo-thermal-roll':    { lines: 7, cells: 28, read: 14, offered: 14, missing: 0, flagged: 0, header: 7 },   // OK 7 look 7; header OK 4 look 0 offered 3 missing 0 flagged 0; WRONG-OK 0
  },
};
const names = fs.readdirSync(TRUTH).filter((f) => f.endsWith('.truth.json')).map((f) => f.replace('.truth.json', '')).sort();
const load = (name: string, set: string = 'fixtures-engine') => ({
  pages: (JSON.parse(fs.readFileSync(path.join(__dirname, set, `${name}.words.json`), 'utf8')) as { pages: BrPage[] }).pages,
  truth: JSON.parse(fs.readFileSync(path.join(TRUTH, `${name}.truth.json`), 'utf8')) as BrTruth,
});

describe.each(SETS)('the 14 sample bills, readings in %s', (set) => {
  it('are all here', () => expect(names.filter((n) => fs.existsSync(path.join(__dirname, set, `${n}.words.json`)))).toHaveLength(14));

  describe.each(names)('%s', (name) => {
    const { pages, truth } = load(name, set);
    const parsed = parseBill(pages, { buyerGstin: OUR_GSTIN, today: '2026-12-23' });
    const s = scoreBill(parsed, truth);
    const report = `${fmtScore(name, s)}\n${s.detail.join('\n')}`;

    it('shows no wrong value as OK', () => expect([s.cells.wrongOk, s.header.wrongOk, report]).toEqual([0, 0, report]));
    it('reads every line of the bill, and no line that is not on it', () => expect([s.linesRead, report]).toEqual([s.linesTruth, report]));
    it('reads the supplier GSTIN, or says it could not', () => {
      const sup = parsed.gstins.find((g) => g.role === 'SUPPLIER');
      if (sup?.valid) expect(sup.value).toBe(truth.gstin);                       // a GSTIN with a right check digit is the printed one
      expect(parsed.gstins.some((g) => g.role === 'SUPPLIER' && g.value === OUR_GSTIN)).toBe(false);
    });
    it('reads no less than before', () => {
      const f = FLOORS[set][name];
      expect(f).toBeDefined();
      const got = { lines: s.linesRead, read: s.cells.right + s.cells.rightLook, offered: s.cells.offered, missing: s.cells.missing, flagged: s.cells.wrongFlagged, header: s.header.right + s.header.rightLook + s.header.offered, wrongOffer: s.cells.wrongOffer + s.header.wrongOffer };
      expect([got.lines, report]).toEqual([f.lines, report]);
      expect([got.read + got.offered >= f.read + f.offered, got.read >= f.read, got.missing <= f.missing, got.flagged <= f.flagged, got.header >= f.header, got.wrongOffer <= (f.wrongOffer ?? 0), report]).toEqual([true, true, true, true, true, true, report]);
    });
    it('offers a layout whose columns are in order and inside the page', () => {
      const l = parsed.detectedLayout;
      expect(l).not.toBeNull();
      expect(l!.kind).toBe(pages.every((p) => p.source === 'PDF_TEXT') ? 'PDF' : 'SCAN');
      expect(l!.columns.every((c, i) => c.x0 < c.x1 && c.x0 >= -0.05 && c.x1 <= 1.05 && (i === 0 || c.x0 >= l!.columns[i - 1].x1 - 1e-6))).toBe(true);
      for (const need of ['name', 'qty', 'rate', 'amount']) expect(l!.columns.map((c) => c.meaning)).toContain(need);
    });
    it('reads no worse by the layout it offered', () => {
      const again = parseBill(pages, { layout: parsed.detectedLayout, buyerGstin: OUR_GSTIN, today: '2026-12-23' });
      const s2 = scoreBill(again, truth);
      expect(again.layoutUsed).toBe('GIVEN');
      expect([s2.cells.wrongOk, s2.header.wrongOk, s2.linesRead]).toEqual([0, 0, s.linesTruth]);
      expect(s2.cells.right + s2.cells.rightLook + s2.cells.offered).toBeGreaterThanOrEqual(s.cells.right + s.cells.rightLook + s.cells.offered);
    });
  });

  it('a clean scan of one supplier\'s layout reads that supplier\'s tilted scan (08 → 09), a PDF layout its two-page bill (01 → 05), and is dropped for another supplier\'s bill (01 → 02)', () => {
    const lay = (n: string) => parseBill(load(n, set).pages).detectedLayout;
    const by = (n: string, from: string) => { const b = load(n, set); const p = parseBill(b.pages, { layout: lay(from), buyerGstin: OUR_GSTIN }); return { p, s: scoreBill(p, b.truth) }; };
    const a = by('09-scan-tilted', '08-scan-flat-300');
    expect([a.p.layoutUsed, a.s.linesRead, a.s.cells.wrongOk, a.s.header.wrongOk]).toEqual(['GIVEN', 12, 0, 0]);
    const b = by('05-pdf-two-pages', '01-pdf-boxed');
    expect([b.p.layoutUsed, b.s.linesRead, b.s.cells.right, b.s.header.right]).toEqual(['GIVEN', 45, 315, 7]);
    const c = by('02-pdf-discount-free', '01-pdf-boxed');
    expect([c.p.layoutUsed, c.s.cells.right, c.p.checks.map((k) => k.code)]).toEqual(['GENERAL', 110, ['BR_LAYOUT_MISMATCH']]);
  });
});
