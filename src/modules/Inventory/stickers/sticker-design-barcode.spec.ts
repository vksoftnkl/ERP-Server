import { bodyHasBarcode, designBarcodeOf } from './sticker.rules';

const body = (...elements: unknown[]) => JSON.stringify({ bands: [{ elements }] });
const qr = (value: unknown) => ({ kind: 'QRCODE', value });

describe('designBarcodeOf', () => {
  it.each([
    ['a BARCODE element', body({ kind: 'BARCODE', value: 'x' }), 'NEEDED'],
    ['a QR of the barcode', body(qr('{{ row.barcode }}')), 'NEEDED'],
    ['the same through label', body(qr('{{label.barcode}}')), 'NEEDED'],
    ['a QR with a fallback', body(qr('{{ row.barcode|default(row.item_code) }}')), 'WANTED'],
    [
      'a fallback QR and a BARCODE',
      body(qr('{{ row.barcode|default("x") }}'), { kind: 'BARCODE' }),
      'NEEDED',
    ],
    ['a QR of a link that holds more', body(qr('https://x/{{ row.barcode }}')), 'NONE'],
    ['a QR of the name', body(qr('{{ label.item_name }}')), 'NONE'],
    ['a FIELD that prints the digits', body({ kind: 'FIELD', value: '{{ row.barcode }}' }), 'NONE'],
    ['a QR without a value', body(qr(undefined)), 'NONE'],
    ['no design', null, 'NONE'],
    ['a body that does not parse', '{', 'NONE'],
  ])('%s', (_name, text, want) => {
    expect(designBarcodeOf(text)).toBe(want);
    expect(bodyHasBarcode(text)).toBe(want === 'NEEDED');
  });
});
