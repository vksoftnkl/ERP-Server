import { HttpException, ValidationPipe } from '@nestjs/common';
import { HOUSE_VALIDATION_OPTIONS } from 'src/common/validation/house-validation';
import { BR_LIMITS, layoutProblem, pagesProblem, ParseBillDto } from '../bill-read.dto';
import { SaveBillLayoutDto } from '../bill-layouts';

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

describe('layoutProblem: the charges taught (Teach bill layout, owner 26-12)', () => {
  const layout = { kind: 'PDF', table: { x0: 0.05, y0: 0.1, x1: 0.95, y1: 0.4 }, headWords: ['Item'], columns: [{ meaning: 'name', x0: 0.1, x1: 0.4 }], spots: {} };
  const CHG = '385cc2f6-7517-47d1-8008-03e06315882b';
  const pick = (over: Record<string, unknown> = {}) => ({ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: CHG, ...over });
  it('good: none, [], picks with a charge id, a pick with chargeId null (a row marked a charge, picked in the bill), 40 picks', () => {
    expect(layoutProblem(layout)).toBeNull();
    expect(layoutProblem({ ...layout, charges: [] })).toBeNull();
    expect(layoutProblem({ ...layout, charges: [pick(), pick({ name: 'LABOUR', chargeId: null })] })).toBeNull();
    expect(layoutProblem({ ...layout, charges: [pick({ chargeId: CHG.toUpperCase() })] })).toBeNull();
    expect(layoutProblem({ ...layout, charges: [pick({ name: 'x'.repeat(BR_LIMITS.chargeNameLength) })] })).toBeNull();
    expect(layoutProblem({ ...layout, charges: Array.from({ length: BR_LIMITS.layoutCharges }, (_, i) => pick({ name: `Charge ${i}` })) })).toBeNull();
  });
  it('too many, or not a list', () => {
    expect(BR_LIMITS.layoutCharges).toBe(40);
    expect(layoutProblem({ ...layout, charges: Array.from({ length: 41 }, () => pick()) })).toBe('layout.charges must be a list of at most 40 charges');
    expect(layoutProblem({ ...layout, charges: pick() })).toBe('layout.charges must be a list of at most 40 charges');
    expect(layoutProblem({ ...layout, charges: null })).toBe('layout.charges must be a list of at most 40 charges');
  });
  it('bad keys: exactly { name, chargeId }, both there', () => {
    expect(layoutProblem({ ...layout, charges: [pick({ amount: 50 })] })).toBe('layout.charges.0 must be { name, chargeId }');
    expect(layoutProblem({ ...layout, charges: [pick(), { name: 'LABOUR' }] })).toBe('layout.charges.1 must be { name, chargeId }');
    expect(layoutProblem({ ...layout, charges: [{ chargeId: CHG }] })).toBe('layout.charges.0 must be { name, chargeId }');
    expect(layoutProblem({ ...layout, charges: ['FREIGHT'] })).toBe('layout.charges.0 must be { name, chargeId }');
    expect(layoutProblem({ ...layout, charges: [null] })).toBe('layout.charges.0 must be { name, chargeId }');
  });
  it('name: text of 1 to 200 characters', () => {
    expect(layoutProblem({ ...layout, charges: [pick({ name: '' })] })).toBe('layout.charges.0.name must be text of 1 to 200 characters');
    expect(layoutProblem({ ...layout, charges: [pick({ name: 'x'.repeat(201) })] })).toBe('layout.charges.0.name must be text of 1 to 200 characters');
    expect(layoutProblem({ ...layout, charges: [pick({ name: 50 })] })).toBe('layout.charges.0.name must be text of 1 to 200 characters');
    expect(layoutProblem({ ...layout, charges: [pick({ name: null })] })).toBe('layout.charges.0.name must be text of 1 to 200 characters');
  });
  it('name: plain text (no control characters)', () => {
    expect(layoutProblem({ ...layout, charges: [pick({ name: 'FREIGHT\u0000' })] })).toBe('layout.charges.0.name must be plain text (no control characters)');
    expect(layoutProblem({ ...layout, charges: [pick({ name: 'FREIGHT\n' })] })).toBe('layout.charges.0.name must be plain text (no control characters)');
    expect(layoutProblem({ ...layout, charges: [pick({ name: '\ud800' })] })).toBe('layout.charges.0.name must be plain text (no control characters)');
  });
  it('chargeId: a uuid or null', () => {
    const bad = 'layout.charges.0.chargeId must be a charge id (uuid) or null';
    expect(layoutProblem({ ...layout, charges: [pick({ chargeId: 'c-frt' })] })).toBe(bad);
    expect(layoutProblem({ ...layout, charges: [pick({ chargeId: '' })] })).toBe(bad);
    expect(layoutProblem({ ...layout, charges: [pick({ chargeId: 7 })] })).toBe(bad);
    expect(layoutProblem({ ...layout, charges: [pick({ chargeId: `${CHG}' OR 1=1` })] })).toBe(bad);
  });
  it('both routes take them through the house ValidationPipe and keep them as sent', async () => {
    const pipe = new ValidationPipe(HOUSE_VALIDATION_OPTIONS);
    const charges = [pick(), pick({ name: 'LABOUR', chargeId: null })];
    const parse = await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', branchId: '01a2aaaa-0000-7000-8000-0000000000b0', accYear: '2026-2027', pages: [page()], layout: { ...layout, charges } },
      { type: 'body', metatype: ParseBillDto }) as ParseBillDto;
    expect(parse.layout?.charges).toEqual(charges);
    const save = await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges } },
      { type: 'body', metatype: SaveBillLayoutDto }) as SaveBillLayoutDto;
    expect(save.layout.charges).toEqual(charges);
    let said = '';
    try { await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges: [pick({ chargeId: 'x' })] } }, { type: 'body', metatype: SaveBillLayoutDto }); }
    catch (e) { said = JSON.stringify((e as HttpException).getResponse()); }
    expect(said).toMatch(/layout\.charges\.0\.chargeId must be a charge id \(uuid\) or null/);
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
