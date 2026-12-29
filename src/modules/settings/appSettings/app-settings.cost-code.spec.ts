import {
  LABEL_COST_CODE_DECIMAL_KEY,
  LABEL_COST_CODE_KEY,
  keyRuleErrors,
  normalizeKeyedValue,
} from './app-settings.validation';

describe.each([
  [LABEL_COST_CODE_KEY, 'inventory.label_cost_code'],
  [LABEL_COST_CODE_DECIMAL_KEY, 'inventory.label_cost_code_decimal'],
])('%s — the cost-code letters key rule (sticker printing S-P1, S1)', (KEY, spelling) => {
  it('is the setting key', () => {
    expect(KEY).toBe(spelling);
  });
  const field = 'data[0].asvValue';
  it('ten different letters pass, upper-cased', () => {
    expect(keyRuleErrors(KEY, 'BLACKHORSE', field)).toEqual([]);
    expect(normalizeKeyedValue(KEY, ' blackhorse ')).toBe('BLACKHORSE');
    expect(keyRuleErrors(KEY, 'blackhorse', field)).toEqual([]);
  });
  it('a repeated letter, too few, digits → APP_SETTING_COST_CODE_INVALID on the entry', () => {
    for (const bad of ['BLACKHORSB', 'ABC', 'BLACKH0RSE', 'BLACKHORSEX']) {
      expect(keyRuleErrors(KEY, bad, field)).toEqual([
        expect.objectContaining({ code: 'APP_SETTING_COST_CODE_INVALID', field }),
      ]);
    }
  });
  it('null (the blank) is legal, and other keys are untouched', () => {
    expect(keyRuleErrors(KEY, null, field)).toEqual([]);
    expect(keyRuleErrors('stock.auto_batch_no', 'ABC', field)).toEqual([]);
    expect(normalizeKeyedValue('company.name_note', ' mixed Case ')).toBe(' mixed Case ');
  });
});
