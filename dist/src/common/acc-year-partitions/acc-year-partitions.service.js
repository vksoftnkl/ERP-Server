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
exports.AccYearPartitionsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const MISSING_YEARS_SQL = client_1.Prisma.sql `
  SELECT y.name
    FROM (SELECT DISTINCT btrim(fy_year_name) AS name
            FROM public.fiscal_years
           WHERE btrim(fy_year_name) ~ '^[0-9]{4}-[0-9]{4}$') y
   WHERE EXISTS (
           SELECT 1
             FROM pg_partitioned_table p
             JOIN pg_class pc ON pc.oid = p.partrelid
             JOIN pg_attribute a ON a.attrelid = p.partrelid AND a.attnum = p.partattrs[0]
            WHERE p.partstrat = 'l'
              AND NOT pc.relispartition
              AND a.attname LIKE '%acc\\_year'
              AND NOT EXISTS (
                    SELECT 1
                      FROM pg_inherits i
                      JOIN pg_class c ON c.oid = i.inhrelid
                     WHERE i.inhparent = p.partrelid
                       AND (pg_get_expr(c.relpartbound, c.oid) = 'DEFAULT'
                            OR pg_get_expr(c.relpartbound, c.oid) LIKE '%''' || y.name || '''%')))
   ORDER BY 1`;
const PARTITION_COUNT_SQL = client_1.Prisma.sql `
  SELECT count(*)::int AS n
    FROM pg_inherits i
    JOIN pg_partitioned_table p ON p.partrelid = i.inhparent`;
const messageOf = (error) => (error instanceof Error ? error.message : String(error));
let AccYearPartitionsService = class AccYearPartitionsService {
    prisma;
    logger = new common_1.Logger('AccYearPartitions');
    constructor(prisma) {
        this.prisma = prisma;
    }
    async onApplicationBootstrap() {
        if (process.env.NODE_ENV === 'test' || process.env.ACC_YEAR_PARTITIONS_AT_START === 'false') {
            return;
        }
        await this.ensureMissingYears();
    }
    async ensureMissingYears() {
        let years;
        let before;
        try {
            years = (await this.prisma.$queryRaw(MISSING_YEARS_SQL)).map((row) => row.name);
            if (!years.length) {
                return [];
            }
            before = await this.partitionCount();
        }
        catch (error) {
            this.logger.warn(`Could not check the accounting-year partitions: ${messageOf(error)}`);
            return [];
        }
        const done = [];
        for (const name of years) {
            if (await this.ensure(name, 'when the server started')) {
                done.push(name);
            }
        }
        if (done.length) {
            const made = await this.partitionCount().then((after) => `${after - before}`, () => 'the missing');
            this.logger.log(`Accounting-year partitions: made ${made} partition(s) for ${done.join(', ')}`);
        }
        return done;
    }
    async ensure(name, when) {
        try {
            await this.prisma.$queryRaw `SELECT public.ensure_acc_year_partitions(${name}::char(9))::text AS done`;
            return true;
        }
        catch (error) {
            this.logger.warn(`ensure_acc_year_partitions('${name}') failed ${when}: ${messageOf(error)}` +
                ` — saving bills in ${name} fails until it runs: restart the server, or run` +
                ` SELECT public.ensure_acc_year_partitions('${name}'); in the database`);
            return false;
        }
    }
    async partitionCount() {
        const rows = await this.prisma.$queryRaw(PARTITION_COUNT_SQL);
        return Number(rows[0]?.n ?? 0);
    }
};
exports.AccYearPartitionsService = AccYearPartitionsService;
exports.AccYearPartitionsService = AccYearPartitionsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], AccYearPartitionsService);
//# sourceMappingURL=acc-year-partitions.service.js.map