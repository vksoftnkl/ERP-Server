import type { PrismaClient } from '@prisma/client';
export declare const IMPORT_FORM_PLATFORM = "Desktop";
export interface ImportFormField {
    fieldName: string;
    guiName: string | null;
    secondaryText: string | null;
    sectionVisible: boolean;
    fieldVisible: boolean;
}
type FormClient = Pick<PrismaClient, 'formSection'>;
export declare function loadFormFields(client: FormClient, menuId: number): Promise<ImportFormField[]>;
export {};
