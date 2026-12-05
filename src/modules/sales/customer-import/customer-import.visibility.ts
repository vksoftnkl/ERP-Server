import type { PrismaClient } from '@prisma/client';
import type { CustomerFormField } from './customer-import.columns';

/** The Customer card's menu and the platform whose Visibility Settings the template follows. */
export const CUSTOMER_CARD_MENU_ID = 10;
export const CUSTOMER_CARD_PLATFORM = 'Desktop';

type FormClient = Pick<PrismaClient, 'formSection'>;

/**
 * Customer Import plan rev 3 §5.1 — the Customer card's Desktop form rows (fixed.form_section +
 * form_field, menu 10) in card order: section position, then field position. The same filter
 * as WidgetMasterService.getConfig, whose module does not export the service. Read-only.
 */
export async function loadCustomerFormFields(client: FormClient): Promise<CustomerFormField[]> {
  const sections = await client.formSection.findMany({
    where: { sectionMenuId: CUSTOMER_CARD_MENU_ID, sectionPlatform: CUSTOMER_CARD_PLATFORM },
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
