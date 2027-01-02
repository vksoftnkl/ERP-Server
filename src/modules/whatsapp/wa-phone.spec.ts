import { choosePhone, normalisedOrNull, normalisePhone, phoneCandidates, phoneFromDigits, readPhone, stopKey, stopNumber, typedForm } from './wa-phone';

describe('normalisePhone: the wide reading (the chat button of Price List)', () => {
  const ok = (raw: string) => normalisePhone(raw);
  it('keeps the Qt cases: digits only, 00 dropped, 0 + 10 digits, 10 digits get 91', () => {
    expect(ok('98653 22154')).toEqual({ ok: true, phone: '919865322154' });
    expect(ok('+91 98653-22154')).toEqual({ ok: true, phone: '919865322154' });
    expect(ok('0091 9865322154')).toEqual({ ok: true, phone: '919865322154' });
    expect(ok('09865322154')).toEqual({ ok: true, phone: '919865322154' });
    expect(ok('447911123456')).toEqual({ ok: true, phone: '447911123456' });
  });
  it('refuses a landline or a short number in India (91 + [6-9] + 9 digits)', () => {
    expect(ok('0422 2345678')).toEqual({ ok: false, reason: 'BAD' });
    expect(ok('4222345678')).toEqual({ ok: false, reason: 'BAD' });
    expect(ok('12345')).toEqual({ ok: false, reason: 'BAD' });
    expect(ok('9865322154123456')).toEqual({ ok: false, reason: 'BAD' });
  });
  it("lets the relay's fake numbers 916000NNNNNN through", () => {
    expect(ok('916000131026')).toEqual({ ok: true, phone: '916000131026' });
    expect(ok('916000000000')).toEqual({ ok: true, phone: '916000000000' });
  });
  it('says EMPTY for nothing at all', () => {
    expect(ok('')).toEqual({ ok: false, reason: 'EMPTY' });
    expect(normalisePhone(null)).toEqual({ ok: false, reason: 'EMPTY' });
  });
});

describe('readPhone: what was typed or stands on a card (owner, 01-01-2027; the table of server-keys.md)', () => {
  it.each([
    '9876543210', '98765 43210', '98765-43210', '98765.43210', '(98765) 43210', '98765\u00a043210', '98765\u201343210', '\u202a98765 43210\u202c', ' 9876543210\t',
    '09876543210', '919876543210', '+91 98765 43210', '(+91) 98765-43210', '0091 9876543210',
  ])('Indian: %s', (raw) => expect(readPhone(raw)).toEqual({ ok: true, phone: '919876543210' }));

  it.each([
    ['9198765432', '919198765432'], ['+44 7911 123456', '447911123456'], ['+65 9123 4567', '6591234567'], ['+1 202 555 0123', '12025550123'],
    ['+971 50 123 4567', '971501234567'], ['+37012345', '37012345'], ['+123456789012345', '123456789012345'],
  ])('%s is %s', (raw, phone) => expect(readPhone(raw)).toEqual({ ok: true, phone }));

  it.each([
    '98765432101', '987654321012', '987654321', '0919876543210', '00919876543210123', '+91 98765 4321', '+91 98765 432101', '+91 4222 345678', '447911123456', '00447911123456',
    '04222345678', '4222345678', '5876543210', '+999 12345678', '+0 9876543210', '+1234567', '+1234567890123456', '9876543210, 9123456789', '9876543210/11', 'Ph 9876543210',
    '9876543210+', '++919876543210', '12345', '0000000000',
  ])('refused: %s', (raw) => expect(readPhone(raw)).toEqual({ ok: false, reason: 'BAD' }));

  it.each(['', '  ', '-', 'NIL', '+', null, undefined])('empty: %s', (raw) => expect(readPhone(raw)).toEqual({ ok: false, reason: 'EMPTY' }));

  it("the relay's fake numbers pass", () => expect(readPhone('916000131026')).toEqual({ ok: true, phone: '916000131026' }));
});

describe('numbers of Meta and of our log', () => {
  it('Meta: as it is, short foreign ones too', () => {
    expect(['919876543210', '447911123456', '6591234567', '+447911123456'].map(phoneFromDigits)).toEqual(['919876543210', '447911123456', '6591234567', '447911123456']);
    expect(['', null, undefined, '12345', '0919876543210', '1234567890123456'].map(phoneFromDigits)).toEqual([null, null, null, null, null, null]);
  });

  it('a logged number goes to the same number again', () => {
    for (const n of ['919876543210', '447911123456', '6591234567']) expect(readPhone(typedForm(n))).toEqual({ ok: true, phone: n });
    expect(readPhone(typedForm('0919876543210')).ok).toBe(false);
    expect(readPhone(typedForm('')).ok).toBe(false);
  });

  it('a STOP is kept in the form the table takes (11 to 15 digits), and read back', () => {
    for (const n of ['37012345', '6591234567', '12025550123', '919876543210', '123456789012345']) {
      expect(stopKey(n)).toMatch(/^[0-9]{11,15}$/);
      expect(stopNumber(stopKey(n))).toBe(n);
    }
    expect(stopKey('919876543210')).toBe('919876543210');
  });

  it('a card is found by its STOP, with or without +; what can be sent to is matched under the same number', () => {
    for (const [card, n] of [['447911123456', '447911123456'], ['0044 7911 123456', '447911123456'], ['+447911123456', '447911123456'], ['4512345678', '4512345678'],
      ['+6591234567', '6591234567'], ['98765 43210', '919876543210'], ['+919876543210', '919876543210']]) expect(normalisedOrNull(card)).toBe(n);
    for (const card of ['4222345678', '04222345678', '12345', 'NIL', '', null]) expect(normalisedOrNull(card)).toBeNull();
  });
});

describe('the number order (Q4)', () => {
  const ledger = { whatsapp: '0422 2345678', phone1: '9865322154', phone2: null };
  it('master WhatsApp → phone 1 → phone 2 → typed on the document; the first usable wins', () => {
    expect(choosePhone(phoneCandidates({ ledger, docPhone: '9800012345', walkIn: false }))).toEqual({
      ok: true,
      phone: '919865322154',
      source: 'PHONE1',
    });
  });
  it('a number typed in the send popup goes first', () => {
    expect(choosePhone(phoneCandidates({ ledger, bodyPhone: '9800099999', walkIn: false }))).toMatchObject({
      phone: '919800099999',
      source: 'TYPED',
    });
  });
  it('a walk-in gets the typed number only', () => {
    expect(choosePhone(phoneCandidates({ ledger, walkIn: true }))).toEqual({ ok: false, code: 'WA_NO_NUMBER', tried: [] });
    expect(choosePhone(phoneCandidates({ ledger, docPhone: '98000 12345', walkIn: true }))).toMatchObject({
      phone: '919800012345',
      source: 'TYPED',
    });
  });
  it('one digit too many on the card: the next number, else WA_BAD_NUMBER', () => {
    const wrong = { whatsapp: '98765432101', phone1: null, phone2: null };
    expect(choosePhone(phoneCandidates({ ledger: { ...wrong, phone2: '9865322154' }, walkIn: false }))).toMatchObject({ phone: '919865322154', source: 'PHONE2' });
    expect(choosePhone(phoneCandidates({ ledger: wrong, walkIn: false }))).toMatchObject({ ok: false, code: 'WA_BAD_NUMBER' });
  });
  it('only landlines → WA_BAD_NUMBER; nothing → WA_NO_NUMBER', () => {
    expect(
      choosePhone(phoneCandidates({ ledger: { whatsapp: '04222345678', phone1: null, phone2: null }, walkIn: false })),
    ).toEqual({ ok: false, code: 'WA_BAD_NUMBER', tried: ['WHATSAPP'] });
    expect(choosePhone(phoneCandidates({ ledger: null, walkIn: false }))).toMatchObject({ ok: false, code: 'WA_NO_NUMBER' });
  });
});
