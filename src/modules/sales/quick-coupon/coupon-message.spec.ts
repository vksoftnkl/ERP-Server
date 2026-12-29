import { COUPON_MESSAGES, MESSAGE_KEYS, couponMessage, usedAtText } from './coupon-message';

const VALUES = {
  customer_name: 'LAKSHMI',
  amount: '100',
  min_bill: '1,500',
  code: 'QC1031-4TWM7K',
  last_date: '29/01/2027',
};

describe('the message of a coupon', () => {
  it('reads as approved, with the shop and the place in it', () => {
    expect(couponMessage('BIRTHDAY', 'Amazon Retail', 'Coimbatore Branch', VALUES).en).toBe(
      'Happy Birthday LAKSHMI! You get ₹100 off on your next bill of ₹1,500 or more. Code: QC1031-4TWM7K. ' +
        'Use on or before 29/01/2027 at our Coimbatore shop. - Amazon Retail. Reply STOP to get no more messages from us.',
    );
  });

  it.each(MESSAGE_KEYS)('%s leaves no open place in either language', (key) => {
    const { en, ta } = couponMessage(key, 'Shop', null, VALUES);
    for (const text of [en, ta]) {
      expect(text).not.toContain('{{');
      for (const value of Object.values(VALUES)) expect(text).toContain(value);
    }
  });

  it('keeps the places the screen fills', () => {
    const { en, ta } = couponMessage('GENERAL', 'Shop', null);
    for (const key of Object.keys(VALUES)) {
      expect(en).toContain(`{{${key}}}`);
      expect(ta).toContain(`{{${key}}}`);
    }
    expect(en).toContain('at any of our shops. - Shop.');
  });

  it('does not read a customer name as a pattern', () => {
    const name = "$& {{code}} $'";
    expect(couponMessage('GENERAL', 'S', null, { ...VALUES, customer_name: name }).en).toContain(
      `Hello ${name}, here`,
    );
  });

  it('says every shop when no branch is named', () => {
    expect(usedAtText(null).en).toBe('any of our shops');
    expect(usedAtText('Branch').en).toBe('our Branch shop');
  });

  it.each(MESSAGE_KEYS)('%s: a bill of exactly the min bill counts', (key) => {
    const { en, ta } = COUPON_MESSAGES[key];
    expect(en).toContain('on your next bill of ₹{{min_bill}} or more.');
    expect(ta).toContain('₹{{min_bill}} அல்லது அதற்கு மேல் வாங்கும் உங்கள் அடுத்த பில்லில்');
  });

  it('never speaks of luck or a prize', () => {
    for (const { en } of Object.values(COUPON_MESSAGES)) expect(en).not.toMatch(/win|luck|prize/i);
  });
});
