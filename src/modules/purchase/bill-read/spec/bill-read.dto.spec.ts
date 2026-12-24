import { HttpException, ValidationPipe } from '@nestjs/common';
import { HOUSE_VALIDATION_OPTIONS } from 'src/common/validation/house-validation';
import { BR_LIMITS, layoutProblem, pagesProblem, ParseBillDto } from '../bill-read.dto';

// OCR Read bill — the request is bounded before anything is parsed
const word = { t: 'A', x: 1, y: 1, w: 5, h: 5, c: 90 };
const page = (words: unknown[] = [word], extra: Record<string, unknown> = {}) => ({ source: 'OCR', width: 600, height: 800, words, ...extra });

describe('pagesProblem', () => {
  it('a plain page passes', () => expect(pagesProblem([page(), page([], { qr: ['x'] })])).toBeNull());
  it('needs 1 to 20 pages', () => {
    expect(pagesProblem([])).toMatch(/at least one/);
    expect(pagesProblem('x')).toMatch(/at least one/);
    expect(pagesProblem(Array.from({ length: BR_LIMITS.pages + 1 }, () => page()))).toMatch(/at most 20 pages/);
  });
  it('bounds the words of a page and of the whole request', () => {
    const many = Array.from({ length: BR_LIMITS.wordsPerPage + 1 }, () => word);
    expect(pagesProblem([page(many)])).toMatch(/at most 6000 words on a page/);
    const full = Array.from({ length: BR_LIMITS.wordsPerPage }, () => word);
    expect(pagesProblem(Array.from({ length: 6 }, () => page(full)))).toMatch(/at most 30000 words in all/);
  });
  it('bounds a word', () => {
    expect(pagesProblem([page([{ ...word, t: 'x'.repeat(BR_LIMITS.wordLength + 1) }])])).toMatch(/at most 200 characters/);
    expect(pagesProblem([page([{ ...word, c: 101 }])])).toMatch(/0 to 100/);
    expect(pagesProblem([page([{ ...word, x: Number.NaN }])])).toMatch(/x \/ y/);
    expect(pagesProblem([page([{ ...word, w: -1 }])])).toMatch(/w \/ h/);
    expect(pagesProblem([page([{ ...word, evil: 1 }])])).toMatch(/evil is not a known key/);
    expect(pagesProblem([page([null])])).toMatch(/must be an object/);
  });
  it('refuses unknown keys, a wrong source, a huge page, long QR texts', () => {
    expect(pagesProblem([page([word], { companyId: 'x' })])).toMatch(/companyId is not a known key/);
    expect(pagesProblem([{ ...page(), source: 'PHOTO' }])).toMatch(/PDF_TEXT or OCR/);
    expect(pagesProblem([{ ...page(), width: 1e9 }])).toMatch(/width/);
    expect(pagesProblem([page([word], { qr: ['x'.repeat(BR_LIMITS.qrLength + 1)] })])).toMatch(/4096/);
    expect(pagesProblem([page([word], { qr: Array.from({ length: 11 }, () => 'x') })])).toMatch(/at most 10/);
  });
});

describe('layoutProblem', () => {
  const layout = { kind: 'PDF', table: { x0: 0.05, y0: 0.1, x1: 0.95, y1: 0.4 }, headWords: ['Sl', 'Item'], columns: [{ meaning: 'name', x0: 0.1, x1: 0.4 }], spots: { billNo: { label: 'Bill No', x: 0.6, y: 0.06, w: 0.1, h: 0.01 }, billDate: null } };
  it('a taught layout passes', () => expect(layoutProblem(layout)).toBeNull());
  it('refuses what is not a layout', () => {
    expect(layoutProblem({ ...layout, kind: 'FAX' })).toMatch(/PDF or SCAN/);
    expect(layoutProblem({ ...layout, columns: [{ meaning: 'price', x0: 0.1, x1: 0.4 }] })).toMatch(/meaning must be one of/);
    expect(layoutProblem({ ...layout, columns: [{ meaning: 'name', x0: 0.4, x1: 0.1 }] })).toMatch(/x0 before x1/);
    expect(layoutProblem({ ...layout, columns: [] })).toMatch(/1 to 40 columns/);
    expect(layoutProblem({ ...layout, table: { x0: 0, y0: 0, x1: 2, y1: 1 } })).toMatch(/fractions/);
    expect(layoutProblem({ ...layout, sql: 'x' })).toMatch(/sql is not a known key/);
    expect(layoutProblem({ ...layout, spots: { total: { label: 'x'.repeat(61), x: 0, y: 0, w: 0, h: 0 } } })).toMatch(/at most 60/);
    expect(layoutProblem(null)).toMatch(/object/);
  });
  it('refuses control characters (the database takes none)', () => {
    expect(layoutProblem({ ...layout, headWords: ['Sl', 'It\u0000em'] })).toMatch(/headWords must be plain text/);
    expect(layoutProblem({ ...layout, headWords: ['\ud800'] })).toMatch(/headWords must be plain text/);
    expect(layoutProblem({ ...layout, spots: { billNo: { label: 'Bill\u0000', x: 0, y: 0, w: 0, h: 0 } } })).toMatch(/billNo\.label must be plain text/);
  });
});

describe('ParseBillDto through the house ValidationPipe', () => {
  const pipe = new ValidationPipe(HOUSE_VALIDATION_OPTIONS);
  const run = (body: unknown) => pipe.transform(body, { type: 'body', metatype: ParseBillDto });
  const body = { companyId: '01a2aaaa-0000-7000-8000-0000000000c0', branchId: '01a2aaaa-0000-7000-8000-0000000000b0', accYear: '2026-2027', pages: [page([{ ...word, t: '0123' }], { qr: ['abc'] })] };
  const refused = async (b: unknown) => { try { await run(b); return 'passed'; } catch (e) { return JSON.stringify((e as HttpException).getResponse()); } };
  it('keeps the words as sent (numbers stay numbers, texts stay texts)', async () => {
    const dto = await run(body) as ParseBillDto;
    expect(dto.pages[0].words[0]).toEqual({ t: '0123', x: 1, y: 1, w: 5, h: 5, c: 90 });
    expect(dto.pages[0].qr).toEqual(['abc']);
  });
  it('refuses an unknown key, a missing company, pages out of bounds', async () => {
    expect(await refused({ ...body, userId: 'x' })).toMatch(/userId/);
    expect(await refused({ ...body, companyId: undefined })).toMatch(/companyId/);
    expect(await refused({ ...body, pages: [] })).toMatch(/at least one/);
    expect(await refused({ ...body, pages: [page([{ ...word, hack: 1 }])] })).toMatch(/hack is not a known key/);
    expect(await refused({ ...body, layout: { kind: 'FAX' } })).toMatch(/PDF or SCAN/);
    expect(await refused({ ...body, accYear: '2026\u0000' })).toMatch(/accYear must be plain text/);
    expect(await refused({ ...body, layout: { kind: 'PDF', table: { x0: 0, y0: 0, x1: 1, y1: 1 }, headWords: ['\u0000'], columns: [{ meaning: 'name', x0: 0, x1: 1 }] } })).toMatch(/headWords must be plain text/);
    expect(await refused({ ...body, fileSha256: 'zz' })).toMatch(/fileSha256/);
    expect(await refused({ ...body, fileSha256: 'AB'.repeat(32) })).toMatch(/lower-case hex/);
    expect(await refused({ ...body, fileSha256: 'ab'.repeat(32) })).toBe('passed');
  });
});
