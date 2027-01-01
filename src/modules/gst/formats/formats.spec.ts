import {
  cleanDigits,
  cleanIrn,
  ewayNoShapeOk,
  irnShapeOk,
  sameDocNo,
  sheetDigits,
} from './number-rules';
import { pinInState, pinShapeOk } from './pin-state';
import { readSignedQr } from './signed-qr';

const IRN = 'a5c12dca80e743321740b001fd70953e8738d109865d28ba4013750f2046f229';
/** As long as the portal's: 256 bytes of RS256, 342 letters. */
const SIGNATURE = Buffer.alloc(256, 0xa7).toString('base64url');
const jwt = (payload: unknown, signature = SIGNATURE) =>
  ['x', Buffer.from(JSON.stringify(payload)).toString('base64url'), signature].join('.');

describe('gst formats', () => {
  it('takes an IRN of 64 letters and numbers, typed with blanks and capitals', () => {
    expect(irnShapeOk(cleanIrn(` ${IRN.slice(0, 30).toUpperCase()} ${IRN.slice(30)}\n`))).toBe(
      true,
    );
    expect(irnShapeOk(IRN.slice(1))).toBe(false);
    expect(irnShapeOk(`${IRN.slice(1)}-`)).toBe(false);
  });

  it.each<[string, string, boolean]>([
    ['541012345678', '2026-12-31', true],
    ['54101234567890', '2026-12-31', false],
    ['541012345678', '2027-01-01', true],
    ['54101234567890', '2027-01-01', true],
    ['5410123456789', '2027-01-01', false],
    ['54101234567', '2027-01-01', false],
    ['541012345678901', '2027-01-01', false],
    ['54101234567X', '2026-12-31', false],
    ['5410123456789X', '2027-01-01', false],
  ])('the e-way bill number %s made on %s: %s', (no, madeOn, ok) => {
    expect(ewayNoShapeOk(no, madeOn)).toBe(ok);
  });

  it('takes the blanks out of a typed number, and both lengths of a vehicle sheet from 2027', () => {
    expect(cleanDigits('5410 1234 5678')).toBe('541012345678');
    expect([sheetDigits('2026-12-31'), sheetDigits('2027-01-01')]).toEqual([[10], [10, 11]]);
  });

  it('compares document numbers as the portal does', () => {
    expect(sameDocNo('bil00054', 'BIL00054 ')).toBe(true);
    expect(sameDocNo('bil00054', 'bil00055')).toBe(false);
  });

  it('reads the signed QR, whose data is a JSON text', () => {
    const data = {
      SellerGstin: '33AAPCA6346P1Z2',
      BuyerGstin: '33DJYPS0819D1ZX',
      DocNo: 'bil00054',
      DocDt: '03/11/2026',
      TotInvVal: 1156,
      Irn: IRN,
    };
    expect(readSignedQr(jwt({ data: JSON.stringify(data), iss: 'NIC' }))).toEqual({
      sellerGstin: '33AAPCA6346P1Z2',
      buyerGstin: '33DJYPS0819D1ZX',
      docNo: 'bil00054',
      docDate: '2026-11-03',
      total: '1156',
      irn: IRN,
    });
  });

  it.each(['', 'hello', 'a.b.c', jwt({ data: '{}' }), jwt(5), jwt(null)])(
    'does not take %p for a signed QR',
    (text) => {
      expect(readSignedQr(text)).toBeNull();
    },
  );

  it.each<[string, string, boolean]>([
    ['whole', SIGNATURE, true],
    ['empty', '', false],
    ['cut in the middle', SIGNATURE.slice(0, 171), false],
    ['short by one letter', SIGNATURE.slice(0, -1), false],
    ['with a letter outside base64url', `${SIGNATURE.slice(0, -1)}+`, false],
    ['with a blank inside', `${SIGNATURE.slice(0, 100)} ${SIGNATURE.slice(100)}`, false],
  ])('a signed QR whose signature is %s', (_, signature, read) => {
    const text = jwt({ data: JSON.stringify({ DocNo: 'bil00054', Irn: IRN }) }, signature);
    expect(readSignedQr(text) !== null).toBe(read);
  });

  it('knows a PIN of another state', () => {
    expect(pinShapeOk('621801')).toBe(true);
    expect(pinShapeOk('021801')).toBe(false);
    expect(pinInState('621801', '33')).toBe(true);
    expect(pinInState('621801', '32')).toBe(false);
    expect(pinInState('621801', '97')).toBe(true);
  });
});
