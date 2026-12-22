import { Prisma } from '@prisma/client';
export type SqlSlots = Readonly<Record<string, string>>;
export declare function slot(name: string): string;
export declare function renderSql(sql: Prisma.Sql, slots: SqlSlots): string;
