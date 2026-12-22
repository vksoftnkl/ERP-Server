"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IMPORT_FORM_PLATFORM = void 0;
exports.loadFormFields = loadFormFields;
exports.IMPORT_FORM_PLATFORM = 'Desktop';
async function loadFormFields(client, menuId) {
    const sections = await client.formSection.findMany({
        where: { sectionMenuId: menuId, sectionPlatform: exports.IMPORT_FORM_PLATFORM },
        orderBy: [{ sectionPosition: 'asc' }, { sectionId: 'asc' }],
        include: { fields: { orderBy: [{ fieldPosition: 'asc' }, { fieldId: 'asc' }] } },
    });
    return sections.flatMap((section) => section.fields.map((field) => ({
        fieldName: field.fieldName,
        guiName: field.fieldGuiName,
        secondaryText: field.fieldSecondaryText,
        sectionVisible: section.sectionVisibility,
        fieldVisible: field.fieldVisibility,
    })));
}
//# sourceMappingURL=import-visibility.js.map