import { HttpException, ValidationPipe } from '@nestjs/common';
import { createHouseValidationPipe, HOUSE_VALIDATION_OPTIONS } from 'src/common/validation/house-validation';
import { BR_LIMITS, layoutProblem, pagesProblem, ParseBillDto } from '../bill-read.dto';
import { SaveBillLayoutDto } from '../bill-layouts';
import type { BrLayout } from '../bill-read.types';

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
  it('bad keys: exactly { name, chargeId } (and a spot), both there', () => {
    expect(layoutProblem({ ...layout, charges: [pick({ amount: 50 })] })).toBe('layout.charges.0 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
    expect(layoutProblem({ ...layout, charges: [pick(), { name: 'LABOUR' }] })).toBe('layout.charges.1 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
    expect(layoutProblem({ ...layout, charges: [{ chargeId: CHG }] })).toBe('layout.charges.0 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
    expect(layoutProblem({ ...layout, charges: ['FREIGHT'] })).toBe('layout.charges.0 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
    expect(layoutProblem({ ...layout, charges: [null] })).toBe('layout.charges.0 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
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
    expect((save.layout as BrLayout).charges).toEqual(charges);
    let said = '';
    try { await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges: [pick({ chargeId: 'x' })] } }, { type: 'body', metatype: SaveBillLayoutDto }); }
    catch (e) { said = JSON.stringify((e as HttpException).getResponse()); }
    expect(said).toMatch(/layout\.charges\.0\.chargeId must be a charge id \(uuid\) or null/);
  });
});

describe('layoutProblem: a box drawn round a charge (Teach bill layout, owner 28-12)', () => {
  const layout = { kind: 'PDF', table: { x0: 0.05, y0: 0.1, x1: 0.95, y1: 0.4 }, headWords: ['Item'], columns: [{ meaning: 'name', x0: 0.1, x1: 0.4 }], spots: {} };
  const CHG = '385cc2f6-7517-47d1-8008-03e06315882b';
  const spot = { x: 0.5, y: 0.6, w: 0.4, h: 0.02 };
  const pick = (over: Record<string, unknown> = {}) => ({ name: 'Freight Charges', chargeId: CHG, spot, ...over });
  const with1 = (over: Record<string, unknown>) => layoutProblem({ ...layout, charges: [pick(over)] });
  it('good: a spot on the page; a spot of null or none (a pick of a table row); one ending on the edge; a pick with no charge yet', () => {
    expect(with1({})).toBeNull();
    expect(with1({ spot: null })).toBeNull();
    expect(layoutProblem({ ...layout, charges: [{ name: 'LABOUR', chargeId: null }, pick({ chargeId: null })] })).toBeNull();
    expect(with1({ spot: { x: 0, y: 0, w: 1, h: 1 } })).toBeNull();
    expect(with1({ spot: { x: 0.6, y: 0.9, w: 0.4005, h: 0.1004 } })).toBeNull();          // fractions rounded from pixels: a hair past the edge
  });
  it('exactly { x, y, w, h }', () => {
    const bad = 'layout.charges.0.spot must be { x, y, w, h }';
    expect(with1({ spot: { ...spot, label: 'Freight' } })).toBe(bad);
    expect(with1({ spot: { x: 0.5, y: 0.6, w: 0.4 } })).toBe(bad);
    expect(with1({ spot: [0.5, 0.6, 0.4, 0.02] })).toBe(bad);
    expect(with1({ spot: 'box' })).toBe(bad);
    expect(layoutProblem({ ...layout, charges: [pick(), pick({ spot: {} })] })).toBe('layout.charges.1.spot must be { x, y, w, h }');
  });
  it('fractions of the page, 0 to 1', () => {
    const bad = 'layout.charges.0.spot: x, y, w, h must be fractions of the page (0 to 1)';
    expect(with1({ spot: { ...spot, x: -0.1 } })).toBe(bad);
    expect(with1({ spot: { ...spot, h: 1.5 } })).toBe(bad);
    expect(with1({ spot: { ...spot, y: '0.6' } })).toBe(bad);
    expect(with1({ spot: { ...spot, w: Number.NaN } })).toBe(bad);
    expect(with1({ spot: { ...spot, x: null } })).toBe(bad);
  });
  it('a box, not a point: w and h above 0', () => {
    expect(with1({ spot: { ...spot, w: 0 } })).toBe('layout.charges.0.spot: w and h must be above 0 (a box, not a point)');
    expect(with1({ spot: { ...spot, h: 0 } })).toBe('layout.charges.0.spot: w and h must be above 0 (a box, not a point)');
  });
  it('on the page: x + w and y + h at most 1', () => {
    expect(with1({ spot: { x: 0.7, y: 0.6, w: 0.4, h: 0.02 } })).toBe('layout.charges.0.spot must lie on the page: x + w and y + h at most 1');
    expect(with1({ spot: { x: 0.1, y: 0.95, w: 0.4, h: 0.06 } })).toBe('layout.charges.0.spot must lie on the page: x + w and y + h at most 1');
  });
  it('both routes take it through the house ValidationPipe and keep it as sent; a bad one is the layout 400', async () => {
    const pipe = new ValidationPipe(HOUSE_VALIDATION_OPTIONS);
    const charges = [pick(), { name: 'LABOUR', chargeId: null }];
    const parse = await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', branchId: '01a2aaaa-0000-7000-8000-0000000000b0', accYear: '2026-2027', pages: [page()], layout: { ...layout, charges } },
      { type: 'body', metatype: ParseBillDto }) as ParseBillDto;
    expect(parse.layout?.charges).toEqual(charges);
    const save = await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges } },
      { type: 'body', metatype: SaveBillLayoutDto }) as SaveBillLayoutDto;
    expect((save.layout as BrLayout).charges).toEqual(charges);
    let said: { errors?: { code: string; message: string }[] } = {};
    try { await createHouseValidationPipe().transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges: [pick({ spot: { ...spot, w: 0 } })] } }, { type: 'body', metatype: SaveBillLayoutDto }); }
    catch (e) { said = (e as HttpException).getResponse() as typeof said; }
    expect(said.errors?.[0]).toMatchObject({ code: 'VALIDATION_BILL_READ_LAYOUT', message: expect.stringContaining('layout.charges.0.spot: w and h must be above 0') });
  });
});

describe('layoutProblem: a row taught as an item (Teach "Item", owner 28-12)', () => {
  const layout = { kind: 'PDF', table: { x0: 0.05, y0: 0.1, x1: 0.95, y1: 0.4 }, headWords: ['Item'], columns: [{ meaning: 'name', x0: 0.1, x1: 0.4 }], spots: {} };
  const CHG = '385cc2f6-7517-47d1-8008-03e06315882b';
  const item = (over: Record<string, unknown> = {}) => ({ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: null, item: true, ...over });
  const with1 = (over: Record<string, unknown>) => layoutProblem({ ...layout, charges: [item(over)] });
  it('good: { name, chargeId: null, item: true }; spot null with it; item false is a charge pick (with a charge, a box)', () => {
    expect(with1({})).toBeNull();
    expect(with1({ spot: null })).toBeNull();
    expect(with1({ item: false, chargeId: CHG })).toBeNull();
    expect(with1({ item: false, chargeId: CHG, spot: { x: 0.5, y: 0.6, w: 0.4, h: 0.02 } })).toBeNull();
    expect(layoutProblem({ ...layout, charges: [item(), { name: 'Freight Charges', chargeId: CHG }] })).toBeNull();
  });
  it('refused: item with a charge id, item with a box, item not true / false', () => {
    expect(with1({ chargeId: CHG })).toBe('layout.charges.0 is an item (item true): its chargeId must be null');
    expect(with1({ spot: { x: 0.5, y: 0.6, w: 0.4, h: 0.02 } })).toBe('layout.charges.0 is an item (item true): it takes no box (leave spot out)');
    expect(with1({ item: 'yes' })).toBe('layout.charges.0.item must be true or false');
    expect(with1({ item: 1 })).toBe('layout.charges.0.item must be true or false');
    expect(with1({ item: null })).toBe('layout.charges.0.item must be true or false');
    expect(with1({ item: true, kind: 'ITEM' })).toBe('layout.charges.0 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
    expect(layoutProblem({ ...layout, charges: [{ name: 'P&F', item: true }] })).toBe('layout.charges.0 must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }');
    // its name as a charge pick's: 1 to 200 characters of plain text
    expect(with1({ name: '' })).toBe(`layout.charges.0.name must be text of 1 to ${BR_LIMITS.chargeNameLength} characters`);
  });
  it('item picks count in the 40', () => {
    const forty = Array.from({ length: 40 }, (_, i) => (i % 2 ? item({ name: `Row ${i}` }) : { name: `Charge ${i}`, chargeId: CHG }));
    expect(layoutProblem({ ...layout, charges: forty })).toBeNull();
    expect(layoutProblem({ ...layout, charges: [...forty, item({ name: 'One more' })] })).toBe('layout.charges must be a list of at most 40 charges');
  });
  it('both routes keep it as sent through the house ValidationPipe; a bad one is the layout 400', async () => {
    const pipe = new ValidationPipe(HOUSE_VALIDATION_OPTIONS);
    const charges = [item(), { name: 'Freight Charges', chargeId: CHG }];
    const parse = await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', branchId: '01a2aaaa-0000-7000-8000-0000000000b0', accYear: '2026-2027', pages: [page()], layout: { ...layout, charges } },
      { type: 'body', metatype: ParseBillDto }) as ParseBillDto;
    expect(parse.layout?.charges).toEqual(charges);
    const save = await pipe.transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges } },
      { type: 'body', metatype: SaveBillLayoutDto }) as SaveBillLayoutDto;
    expect((save.layout as BrLayout).charges).toEqual(charges);
    let said: { errors?: { code: string; message: string }[] } = {};
    try { await createHouseValidationPipe().transform({ companyId: '01a2aaaa-0000-7000-8000-0000000000c0', supplierId: '01a2aaaa-0000-7000-8000-00000000005a', kind: 'PDF', layout: { ...layout, charges: [item({ chargeId: CHG })] } }, { type: 'body', metatype: SaveBillLayoutDto }); }
    catch (e) { said = (e as HttpException).getResponse() as typeof said; }
    expect(said.errors?.[0]).toMatchObject({ code: 'VALIDATION_BILL_READ_LAYOUT', message: expect.stringContaining('layout.charges.0 is an item (item true): its chargeId must be null') });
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
