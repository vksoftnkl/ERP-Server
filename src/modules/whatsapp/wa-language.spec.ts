import { pickLanguage, type TemplateMirror } from './wa-language';

const t = (lang: string, status = 'APPROVED', name = 'nex_order_confirm_v1'): TemplateMirror => ({
  name,
  lang,
  status,
  params: ['customer_name'],
  headerKind: 'DOCUMENT',
});

describe('pickLanguage (§5.2 step 5, Q7)', () => {
  const base = { templateName: 'nex_order_confirm_v1' };
  it('the party language, else the company default', () => {
    expect(pickLanguage({ ...base, partyLang: 'ta', templates: [t('en'), t('ta')] })).toMatchObject({ ok: true, lang: 'ta', note: null });
    expect(pickLanguage({ ...base, companyDefault: 'ta', templates: [t('en'), t('ta')] })).toMatchObject({ ok: true, lang: 'ta' });
    expect(pickLanguage({ ...base, templates: [t('en'), t('ta')] })).toMatchObject({ ok: true, lang: 'en' });
  });
  it('Tamil not approved → English, with the note', () => {
    expect(pickLanguage({ ...base, partyLang: 'ta', templates: [t('en'), t('ta', 'PENDING')] })).toMatchObject({
      ok: true,
      lang: 'en',
      wanted: 'ta',
      note: 'ta not approved yet: sent in English',
    });
  });
  it('none approved → WA_TEMPLATE_NOT_APPROVED', () => {
    expect(pickLanguage({ ...base, partyLang: 'ta', templates: [t('en', 'PENDING'), t('ta', 'REJECTED')] })).toMatchObject({
      ok: false,
      code: 'WA_TEMPLATE_NOT_APPROVED',
      wanted: 'ta',
    });
  });
  it('a test (no party) goes in the company language, else English, as every other message', () => {
    const test = (companyDefault: string, templates: TemplateMirror[]) =>
      pickLanguage({ templateName: 'nex_test_v1', companyDefault, templates });
    const [en, ta] = [t('en', 'APPROVED', 'nex_test_v1'), t('ta', 'APPROVED', 'nex_test_v1')];
    expect(test('ta', [en, ta])).toMatchObject({ ok: true, lang: 'ta', note: null });
    expect(test('en', [en, ta])).toMatchObject({ ok: true, lang: 'en', note: null });
    expect(test('ta', [en, t('ta', 'PENDING', 'nex_test_v1')])).toMatchObject({ ok: true, lang: 'en', wanted: 'ta', note: 'ta not approved yet: sent in English' });
    expect(test('en', [ta])).toMatchObject({ ok: false, code: 'WA_TEMPLATE_NOT_APPROVED', wanted: 'en' });
    expect(test('ta', [t('en_US', 'APPROVED', 'hello_world')])).toMatchObject({ ok: false, code: 'WA_TEMPLATE_NOT_APPROVED' });
  });
});
