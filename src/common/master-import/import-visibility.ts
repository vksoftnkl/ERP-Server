import type { PrismaClient } from '@prisma/client';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — a card's Visibility Settings, moved out of
 * customer-import.visibility.ts unchanged: the card's Desktop form rows (fixed.form_section +
 * form_field) in card order: section position, then field position. The same filter as
 * WidgetMasterService.getConfig, whose module does not export the service. Read-only.
 */

/** The platform whose Visibility Settings a template follows (the Qt card's). */
export const IMPORT_FORM_PLATFORM = 'Desktop';

/** One Desktop form_field row with its section's visibility. */
export interface ImportFormField {
  fieldName: string;
  guiName: string | null;
  secondaryText: string | null;
  sectionVisible: boolean;
  fieldVisible: boolean;
}

type FormClient = Pick<PrismaClient, 'formSection'>;

/** The card's (menu `menuId`) Desktop form rows in card order. */
export async function loadFormFields(client: FormClient, menuId: number): Promise<ImportFormField[]> {
  const sections = await client.formSection.findMany({
    where: { sectionMenuId: menuId, sectionPlatform: IMPORT_FORM_PLATFORM },
    orderBy: [{ sectionPosition: 'asc' }, { sectionId: 'asc' }],
    include: { fields: { orderBy: [{ fieldPosition: 'asc' }, { fieldId: 'asc' }] } },
  });
  return sections.flatMap((section) =>
    section.fields.map((field) => ({
      fieldName: field.fieldName,
      guiName: field.fieldGuiName,
      secondaryText: field.fieldSecondaryText,
      sectionVisible: section.sectionVisibility,
      fieldVisible: field.fieldVisibility,
    })),
  );
}
