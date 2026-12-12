import type { PrismaClient } from '@prisma/client';
import { IMPORT_FORM_PLATFORM, loadFormFields } from 'src/common/master-import/import-visibility';
import type { CustomerFormField } from './customer-import.columns';

/** The Customer card's menu and the platform whose Visibility Settings the template follows. */
export const CUSTOMER_CARD_MENU_ID = 10;
export const CUSTOMER_CARD_PLATFORM = IMPORT_FORM_PLATFORM;

type FormClient = Pick<PrismaClient, 'formSection'>;

/**
 * Customer Import plan rev 3 §5.1 — the Customer card's Desktop form rows (fixed.form_section +
 * form_field, menu 10) in card order, through the engine's loadFormFields (Supplier Import plan
 * rev 1 §5.0). Read-only.
 */
export async function loadCustomerFormFields(client: FormClient): Promise<CustomerFormField[]> {
  return loadFormFields(client, CUSTOMER_CARD_MENU_ID);
}
