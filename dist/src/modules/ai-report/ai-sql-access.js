"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiSqlAccess = exports.AI_RECORD_FUNCTIONS_SQL = exports.AI_ROLE_CHECK_SQL = void 0;
exports.unsafeReasons = unsafeReasons;
exports.notSetUp = notSetUp;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const pg_service_1 = require("../../database/pg/pg.service");
const bug_log_utils_1 = require("../bug-log/bug-log.utils");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_errors_1 = require("./ai-report.errors");
exports.AI_ROLE_CHECK_SQL = `
SELECT current_user::text AS role_name,
       r.rolsuper AS is_super,
       r.rolbypassrls AS bypass_rls,
       EXISTS (SELECT 1 FROM pg_roles m
                WHERE m.oid <> r.oid AND (m.rolsuper OR m.rolbypassrls)
                  AND pg_has_role(r.oid, m.oid, 'MEMBER')) AS member_of_super,
       EXISTS (SELECT 1 FROM pg_class c
                WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
                  AND pg_has_role(r.oid, c.relowner, 'MEMBER')) AS owns_table,
       EXISTS (SELECT 1 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
                  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
                  AND n.nspname NOT LIKE 'pg\\_toast%'
                  AND (has_table_privilege(r.oid, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
                       OR has_any_column_privilege(r.oid, c.oid, 'INSERT, UPDATE'))) AS can_write
  FROM pg_roles r
 WHERE r.rolname = current_user`;
exports.AI_RECORD_FUNCTIONS_SQL = `
WITH danger AS (
  SELECT unnest(ARRAY['record'::regtype, '"any"'::regtype, 'anyelement'::regtype,
                      'anynonarray'::regtype, 'anycompatible'::regtype,
                      'anycompatiblenonarray'::regtype])::oid AS t
)
SELECT DISTINCT lower(p.proname) AS name
  FROM pg_proc p
 WHERE p.pronargs >= 1
   AND p.pronargs - p.pronargdefaults <= 1
   AND (p.proargtypes[0] IN (SELECT t FROM danger)
        OR p.provariadic IN (SELECT t FROM danger)
        OR EXISTS (SELECT 1 FROM pg_type ty
                    WHERE ty.oid = p.proargtypes[0] AND (ty.typtype = 'c' OR ty.typrelid <> 0)))`;
function unsafeReasons(row) {
    const out = [];
    if (row.is_super)
        out.push('is a superuser');
    if (row.bypass_rls)
        out.push('has BYPASSRLS');
    if (row.member_of_super)
        out.push('is a member of a superuser / BYPASSRLS role');
    if (row.owns_table)
        out.push('owns a table (or is a member of a table owner)');
    if (row.can_write)
        out.push('can INSERT / UPDATE / DELETE / TRUNCATE a table');
    return out;
}
let AiSqlAccess = class AiSqlAccess {
    config;
    pg;
    logger = new common_1.Logger('AskNexERP');
    kept = null;
    pending = null;
    lastWhy = null;
    companyRuns = new Map();
    constructor(config, pg) {
        this.config = config;
        this.pg = pg;
    }
    siteOnly() {
        const role = (0, bug_log_utils_1.bugCaptureRoleOf)(this.config);
        if (role === 'SITE')
            return null;
        return this.not('SERVER_ROLE', role === 'LIVE'
            ? 'SERVER_ROLE=LIVE: Ask NexERP works only on a shop server (SERVER_ROLE=SITE)'
            : 'SERVER_ROLE=SITE is not set: Ask NexERP works only on a shop server');
    }
    async state(now = Date.now()) {
        const site = this.siteOnly();
        if (site)
            return site;
        if (!this.pg.hasAiPool()) {
            return this.not('DB_LOGIN', 'DATABASE_AI_URL is not set: the AI SQL of Ask NexERP does not run on this server');
        }
        const k = this.kept;
        if (k && (k.state.ready || now - k.at < ai_report_constants_1.AI_SQL_RECHECK_MS))
            return k.state;
        this.pending ??= this.check().finally(() => {
            this.pending = null;
        });
        return this.pending;
    }
    async assertReady() {
        const s = await this.state();
        if (!s.ready)
            throw notSetUp(s.setup, s.why);
        return s.recordFunctions;
    }
    assertSite() {
        const s = this.siteOnly();
        if (s && !s.ready)
            throw notSetUp(s.setup, s.why);
    }
    invalidate(why) {
        if (this.kept)
            this.logger.warn(`AI database login: ${why}; it is checked again at next use`);
        this.kept = null;
    }
    async withCompanySlot(companyId, run) {
        const key = companyId.toLowerCase();
        const n = this.companyRuns.get(key) ?? 0;
        if (n >= ai_report_constants_1.AI_COMPANY_SQL_RUNS_MAX) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, `Ask NexERP is busy: this company already runs ${n} reports.`, {
                extra: { busy: 'COMPANY' },
                params: { reason: `${n} stored-SQL runs of company ${key} at once` },
            });
        }
        this.companyRuns.set(key, n + 1);
        try {
            return await run();
        }
        finally {
            const left = (this.companyRuns.get(key) ?? 1) - 1;
            if (left > 0)
                this.companyRuns.set(key, left);
            else
                this.companyRuns.delete(key);
        }
    }
    runningFor(companyId) {
        return this.companyRuns.get(companyId.toLowerCase()) ?? 0;
    }
    async check() {
        let state;
        let keep = true;
        try {
            const { rows } = await this.pg.queryAi(exports.AI_ROLE_CHECK_SQL);
            const row = rows[0];
            const reasons = row ? unsafeReasons(row) : ['could not be read from pg_roles'];
            if (reasons.length > 0) {
                state = this.not('DB_LOGIN', `DATABASE_AI_URL logs in as ${row?.role_name ?? '?'}, which ${reasons.join(', ')}: ` +
                    'Ask NexERP will not run AI SQL with it');
            }
            else {
                const fns = await this.pg.queryAi(exports.AI_RECORD_FUNCTIONS_SQL);
                state = { ready: true, recordFunctions: new Set(fns.rows.map((r) => r.name)) };
                this.say(`AI database login ${row.role_name} checked: read-only, AI SQL runs under it`);
            }
        }
        catch (e) {
            keep = !(e instanceof pg_service_1.AiPoolError && e.kind === 'BUSY');
            const text = e instanceof Error ? e.message : String(e);
            state = this.not('DB_LOGIN', `DATABASE_AI_URL: the login check failed (${text.slice(0, 300)})`);
        }
        this.kept = keep ? { state, at: Date.now() } : null;
        return state;
    }
    not(setup, why) {
        this.say(why, true);
        return { ready: false, setup, why };
    }
    say(why, warn = false) {
        if (why === this.lastWhy)
            return;
        this.lastWhy = why;
        if (warn)
            this.logger.warn(why);
        else
            this.logger.log(why);
    }
};
exports.AiSqlAccess = AiSqlAccess;
exports.AiSqlAccess = AiSqlAccess = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService,
        pg_service_1.PgService])
], AiSqlAccess);
function notSetUp(setup, why) {
    return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_SET_UP, 'Ask NexERP is not set up on this server.', {
        extra: { setup },
        params: { reason: why },
    });
}
//# sourceMappingURL=ai-sql-access.js.map