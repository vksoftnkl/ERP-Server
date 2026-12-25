import { Prisma } from '@prisma/client';
export type MenuRight = 'view' | 'create' | 'edit' | 'delete' | 'print' | 'export' | 'post' | 'cancel' | 'amend' | 'override' | 'retender';
export type MenuRights = Record<MenuRight, boolean>;
export declare const NO_RIGHTS: Readonly<MenuRights>;
export declare const RIGHT_COLUMN: Record<MenuRight, string>;
type RightsClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function loadRights(client: RightsClient, userId: string, menuId: number): Promise<MenuRights>;
export declare function assertMenuRight(client: RightsClient, params: {
    userId: string | null;
    menuId: number;
    right: MenuRight;
    codePrefix: string;
    action: string;
}): Promise<MenuRights>;
export type MenuFeatureRight = 'readBill';
export declare const FEATURE_RIGHT: Record<MenuFeatureRight, {
    column: string;
    verb: string;
}>;
export declare function loadFeatureRight(client: RightsClient, userId: string | null, menuId: number, right: MenuFeatureRight): Promise<boolean>;
export declare function assertMenuFeatureRight(client: RightsClient, params: {
    userId: string | null;
    menuId: number;
    right: MenuFeatureRight;
    codePrefix: string;
    action: string;
}): Promise<void>;
export {};
