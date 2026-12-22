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
var PgService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PgService = exports.AiPoolError = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const pg_1 = require("pg");
const DATE_AS_TEXT = {
    getTypeParser: (oid, format) => oid === pg_1.types.builtins.DATE
        ? (value) => value
        : pg_1.types.getTypeParser(oid, format),
};
const AI_POOL_MAX = 3;
const AI_POOL_WAIT_MS = 5_000;
const POOL_WAIT_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect';
class AiPoolError extends Error {
    kind;
    constructor(kind, message, opts) {
        super(message, opts);
        this.kind = kind;
        this.name = 'AiPoolError';
    }
}
exports.AiPoolError = AiPoolError;
let PgService = PgService_1 = class PgService {
    logger = new common_1.Logger(PgService_1.name);
    pool;
    readOnlyPool;
    aiPool;
    constructor(configService) {
        const connectionString = configService.get('database.url');
        this.pool = new pg_1.Pool({
            ...(connectionString ? { connectionString } : {}),
            types: DATE_AS_TEXT,
        });
        const readOnlyConnectionString = configService.get('database.readOnlyUrl') || connectionString;
        this.readOnlyPool = new pg_1.Pool({
            ...(readOnlyConnectionString ? { connectionString: readOnlyConnectionString } : {}),
            options: '-c default_transaction_read_only=on',
            types: DATE_AS_TEXT,
        });
        const aiConnectionString = configService.get('database.aiUrl')?.trim() || '';
        this.aiPool = aiConnectionString
            ? new pg_1.Pool({
                connectionString: aiConnectionString,
                max: AI_POOL_MAX,
                connectionTimeoutMillis: AI_POOL_WAIT_MS,
                idleTimeoutMillis: 60_000,
                application_name: 'nexerp-ai',
                options: '-c default_transaction_read_only=on',
                types: DATE_AS_TEXT,
            })
            : null;
        this.aiPool?.on('error', (error) => this.logger.warn(`Ask NexERP AI pool: an idle connection failed (${error.message})`));
        if (!configService.get('database.readOnlyUrl')) {
            this.logger.warn('DATABASE_READONLY_URL is not set — configured grid/dropdown SQL runs under the primary DB role with session-level read-only enforcement only. Configure a dedicated read-only role for defense in depth.');
        }
    }
    query(text, params) {
        return this.pool.query(text, params);
    }
    queryReadOnly(text, params) {
        return this.readOnlyPool.query(text, params);
    }
    async queryReadOnlyTx(text, params, timeoutMs) {
        const client = await this.readOnlyPool.connect();
        try {
            await client.query('BEGIN READ ONLY');
            await client.query(`SET LOCAL statement_timeout = ${Math.trunc(timeoutMs)}`);
            const result = await client.query(text, params);
            await client.query('COMMIT');
            return result;
        }
        catch (error) {
            try {
                await client.query('ROLLBACK');
            }
            catch {
            }
            throw error;
        }
        finally {
            client.release();
        }
    }
    hasAiPool() {
        return this.aiPool !== null;
    }
    async queryAi(text, params) {
        const client = await this.connectAi();
        try {
            return await client.query(text, params);
        }
        finally {
            client.release();
        }
    }
    async queryAiTxCapped(text, params, opts) {
        const cap = Math.max(1, Math.trunc(opts.maxRows));
        const client = await this.connectAi();
        let broken = false;
        try {
            await client.query('BEGIN READ ONLY');
            await client.query('RESET ALL');
            await client.query(`SET LOCAL statement_timeout = ${Math.max(1, Math.trunc(opts.timeoutMs))}`);
            await client.query(`SET LOCAL work_mem = ${Math.max(64, Math.trunc(opts.workMemKb))}`);
            await client.query('SET LOCAL plan_cache_mode = force_custom_plan');
            await client.query('SET LOCAL jit = off');
            await client.query('SET LOCAL cursor_tuple_fraction = 1.0');
            await client.query(`DECLARE ai_capped NO SCROLL CURSOR FOR ${text}`, params);
            const result = await client.query(`FETCH FORWARD ${cap + 1} FROM ai_capped`);
            await client.query('CLOSE ai_capped');
            await client.query('COMMIT');
            const truncated = result.rows.length > cap;
            return {
                rows: truncated ? result.rows.slice(0, cap) : result.rows,
                fields: result.fields,
                truncated,
            };
        }
        catch (error) {
            try {
                await client.query('ROLLBACK');
            }
            catch {
                broken = true;
            }
            throw error;
        }
        finally {
            client.release(broken);
        }
    }
    async connectAi() {
        if (!this.aiPool) {
            throw new AiPoolError('NOT_CONFIGURED', 'DATABASE_AI_URL is not set');
        }
        try {
            return await this.aiPool.connect();
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const busy = message === POOL_WAIT_TIMEOUT_MESSAGE;
            throw new AiPoolError(busy ? 'BUSY' : 'CONNECT', busy
                ? `no free AI query connection within ${AI_POOL_WAIT_MS} ms (${AI_POOL_MAX} in use)`
                : `the AI database login failed: ${message}`, { cause: error });
        }
    }
    async onModuleDestroy() {
        await Promise.all([this.pool.end(), this.readOnlyPool.end(), this.aiPool?.end()]);
    }
};
exports.PgService = PgService;
exports.PgService = PgService = PgService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], PgService);
//# sourceMappingURL=pg.service.js.map