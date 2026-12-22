import type { PrismaClient } from '@prisma/client';
import type { CustomerFormField } from './customer-import.columns';
export declare const CUSTOMER_CARD_MENU_ID = 10;
export declare const CUSTOMER_CARD_PLATFORM = "Desktop";
type FormClient = Pick<PrismaClient, 'formSection'>;
export declare function loadCustomerFormFields(client: FormClient): Promise<CustomerFormField[]>;
export {};
