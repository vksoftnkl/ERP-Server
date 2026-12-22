import { ConfigService } from '@nestjs/config';
import { PgService } from "../../database/pg/pg.service";
import { AiReportError, type AirSetupReason } from './ai-report.errors';
export type AiSqlAccessState = {
    ready: true;
    recordFunctions: ReadonlySet<string>;
} | {
    ready: false;
    setup: AirSetupReason;
    why: string;
};
interface RoleCheckRow {
    role_name: string;
    is_super: boolean;
    bypass_rls: boolean;
    member_of_super: boolean;
    owns_table: boolean;
    can_write: boolean;
}
export declare const AI_ROLE_CHECK_SQL = "\nSELECT current_user::text AS role_name,\n       r.rolsuper AS is_super,\n       r.rolbypassrls AS bypass_rls,\n       EXISTS (SELECT 1 FROM pg_roles m\n                WHERE m.oid <> r.oid AND (m.rolsuper OR m.rolbypassrls)\n                  AND pg_has_role(r.oid, m.oid, 'MEMBER')) AS member_of_super,\n       EXISTS (SELECT 1 FROM pg_class c\n                WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')\n                  AND pg_has_role(r.oid, c.relowner, 'MEMBER')) AS owns_table,\n       EXISTS (SELECT 1 FROM pg_class c\n                 JOIN pg_namespace n ON n.oid = c.relnamespace\n                WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')\n                  AND n.nspname NOT IN ('pg_catalog', 'information_schema')\n                  AND n.nspname NOT LIKE 'pg\\_toast%'\n                  AND (has_table_privilege(r.oid, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')\n                       OR has_any_column_privilege(r.oid, c.oid, 'INSERT, UPDATE'))) AS can_write\n  FROM pg_roles r\n WHERE r.rolname = current_user";
export declare const AI_RECORD_FUNCTIONS_SQL = "\nWITH danger AS (\n  SELECT unnest(ARRAY['record'::regtype, '\"any\"'::regtype, 'anyelement'::regtype,\n                      'anynonarray'::regtype, 'anycompatible'::regtype,\n                      'anycompatiblenonarray'::regtype])::oid AS t\n)\nSELECT DISTINCT lower(p.proname) AS name\n  FROM pg_proc p\n WHERE p.pronargs >= 1\n   AND p.pronargs - p.pronargdefaults <= 1\n   AND (p.proargtypes[0] IN (SELECT t FROM danger)\n        OR p.provariadic IN (SELECT t FROM danger)\n        OR EXISTS (SELECT 1 FROM pg_type ty\n                    WHERE ty.oid = p.proargtypes[0] AND (ty.typtype = 'c' OR ty.typrelid <> 0)))";
export declare function unsafeReasons(row: RoleCheckRow): string[];
export declare class AiSqlAccess {
    private readonly config;
    private readonly pg;
    private readonly logger;
    private kept;
    private pending;
    private lastWhy;
    private readonly companyRuns;
    constructor(config: ConfigService, pg: PgService);
    siteOnly(): AiSqlAccessState | null;
    state(now?: number): Promise<AiSqlAccessState>;
    assertReady(): Promise<ReadonlySet<string>>;
    assertSite(): void;
    invalidate(why: string): void;
    withCompanySlot<T>(companyId: string, run: () => Promise<T>): Promise<T>;
    runningFor(companyId: string): number;
    private check;
    private not;
    private say;
}
export declare function notSetUp(setup: AirSetupReason, why: string): AiReportError;
export {};
