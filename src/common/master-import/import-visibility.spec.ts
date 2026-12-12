import { IMPORT_FORM_PLATFORM, loadFormFields } from './import-visibility';

describe('master import visibility (Supplier Import plan rev 1 §5.0)', () => {
  it("reads the card's Desktop rows in card order, with each section's visibility", async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        sectionVisibility: true,
        fields: [
          { fieldName: 'supName', fieldGuiName: 'Name', fieldSecondaryText: null, fieldVisibility: true },
          { fieldName: 'supWebsite', fieldGuiName: null, fieldSecondaryText: 'Web', fieldVisibility: false },
        ],
      },
      { sectionVisibility: false, fields: [{ fieldName: 'supNotes', fieldGuiName: 'Notes', fieldSecondaryText: null, fieldVisibility: true }] },
    ]);
    const rows = await loadFormFields({ formSection: { findMany } } as never, 22);
    expect(findMany.mock.calls[0][0]).toMatchObject({ where: { sectionMenuId: 22, sectionPlatform: IMPORT_FORM_PLATFORM } });
    expect(IMPORT_FORM_PLATFORM).toBe('Desktop');
    expect(rows).toEqual([
      { fieldName: 'supName', guiName: 'Name', secondaryText: null, sectionVisible: true, fieldVisible: true },
      { fieldName: 'supWebsite', guiName: null, secondaryText: 'Web', sectionVisible: true, fieldVisible: false },
      { fieldName: 'supNotes', guiName: 'Notes', secondaryText: null, sectionVisible: false, fieldVisible: true },
    ]);
  });
});
