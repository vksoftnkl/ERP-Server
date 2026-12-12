import type { AppSettingEffectiveItem } from '../../modules/settings/appSettings/types/app-settings-api.types';
import {
  cardDefaultDisplay,
  defaultsListOf,
  isBlankDefault,
  readFormDefaults,
  readPlainDefault,
  stateDisplay,
  templateBranchIdOf,
  type ImportResolvedDefault,
} from './import-defaults';

const KEY = 'masters.supplier_form_defaults';
const item = (value: unknown, scope: string | null = null) =>
  ({ asdKey: KEY, value, override: scope ? { asvScope: scope } : null }) as unknown as AppSettingEffectiveItem;

describe('master import defaults (Supplier Import plan rev 1 §5.0)', () => {
  it('reads the template as JSON, and where it was set', () => {
    expect(readFormDefaults([item('{"supCity":"Erode"}', 'BRANCH')], KEY)).toEqual({
      json: { supCity: 'Erode' },
      source: 'BRANCH',
    });
    expect(readFormDefaults([item({ supCity: 'Erode' })], KEY)).toEqual({ json: { supCity: 'Erode' }, source: 'COMPANY' });
    expect(readFormDefaults([item('  ')], KEY)).toEqual({ json: null, source: 'COMPANY' });
    expect(readFormDefaults([item('[1]')], KEY)).toEqual({ json: null, source: 'COMPANY' });
    expect(readFormDefaults([item('{bad')], KEY).json).toBeNull();
    expect(readFormDefaults([], KEY)).toEqual({ json: null, source: 'COMPANY' });
  });

  it('reads plain template values with the text the screen shows', () => {
    expect(readPlainDefault('YESNO', 'yes')).toEqual({ value: true, display: 'Yes' });
    expect(readPlainDefault('YESNO', false)).toEqual({ value: false, display: 'No' });
    expect(readPlainDefault('INT', '30')).toEqual({ value: 30, display: '30' });
    expect(readPlainDefault('INT', 'x')).toBeNull();
    expect(readPlainDefault('DECIMAL', 2.5)).toEqual({ value: '2.50', display: '2.50' });
    expect(readPlainDefault('DIGITS', 638001)).toEqual({ value: '638001', display: '638001' });
    expect(readPlainDefault('TEXT', ' Erode ')).toEqual({ value: 'Erode', display: 'Erode' });
    expect(readPlainDefault('INT_LIST', [1, 2])).toEqual({ value: [1, 2], display: '1, 2' });
    expect(readPlainDefault('INT_LIST', [1, -2])).toBeNull();
    expect(readPlainDefault('TEXT', { a: 1 })).toBeNull();
  });

  it('knows a blank value, a card default and a state as shown', () => {
    expect([null, undefined, ' ', ''].every(isBlankDefault)).toBe(true);
    expect(isBlankDefault(0)).toBe(false);
    expect(cardDefaultDisplay(true)).toBe('Yes');
    expect(cardDefaultDisplay(0)).toBe('0');
    expect(stateDisplay('33', 'Tamil Nadu')).toBe('33 · Tamil Nadu');
  });

  it('takes the template branch only when it looks like a uuid', () => {
    expect(templateBranchIdOf({ supBranchId: ' 019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab ' }, 'supBranchId')).toBe(
      '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab',
    );
    expect(templateBranchIdOf({ supBranchId: 'main' }, 'supBranchId')).toBeNull();
    expect(templateBranchIdOf(null, 'supBranchId')).toBeNull();
  });

  it('lists the defaults: the columns, then the template-only keys, then the branch', () => {
    const byKey = new Map<string, ImportResolvedDefault>([
      ['supCity', { key: 'supCity', value: 'Erode', display: 'Erode', source: 'COMPANY' }],
      ['supActive', { key: 'supActive', value: true, display: 'Yes', source: 'CARD' }],
      ['supTags', { key: 'supTags', value: [1, 2], display: '1, 2', source: 'BRANCH' }],
    ]);
    const list = defaultsListOf({
      byKey,
      headers: new Map([
        ['supName', 'Supplier name'],
        ['supCity', 'City'],
        ['supPhone', 'Mobile'],
      ]),
      templateKeys: [
        { key: 'supActive', header: 'Active' },
        { key: 'supTags', header: 'Tags' },
        { key: 'supCity', header: 'City again' },
      ],
      nameKey: 'supName',
      branch: { key: 'supBranchId', id: 'b1', name: 'Main', source: 'BRANCH' },
    });
    expect(list).toEqual([
      { key: 'supCity', header: 'City', value: 'Erode', display: 'Erode', source: 'COMPANY' },
      { key: 'supPhone', header: 'Mobile', value: null, display: '', source: null },
      { key: 'supActive', header: 'Active', value: true, display: 'Yes', source: 'CARD' },
      { key: 'supTags', header: 'Tags', value: '1,2', display: '1, 2', source: 'BRANCH' },
      { key: 'supBranchId', header: 'Branch', value: 'b1', display: 'Main', source: 'BRANCH' },
    ]);
    const noBranch = defaultsListOf({
      byKey: new Map(),
      headers: new Map(),
      templateKeys: [],
      nameKey: 'supName',
      branch: { key: 'supBranchId', id: null, name: null, source: 'BRANCH' },
    });
    expect(noBranch).toEqual([{ key: 'supBranchId', header: 'Branch', value: null, display: '', source: null }]);
  });
});
