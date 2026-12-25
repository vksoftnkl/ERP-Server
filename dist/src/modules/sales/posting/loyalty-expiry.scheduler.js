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
exports.LoyaltyExpiryScheduler = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const offline_site_1 = require("../../../config/offline-site");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const loyalty_ledger_service_1 = require("./loyalty-ledger.service");
const sales_doc_utils_1 = require("./sales-doc.utils");
const sales_context_service_1 = require("./sales-context.service");
const STARTUP_DELAY_MS = 3 * 60_000;
const TICK_MS = 60 * 60_000;
let LoyaltyExpiryScheduler = class LoyaltyExpiryScheduler {
    prisma;
    loyalty;
    context;
    config;
    logger = new common_1.Logger('LoyaltyExpiry');
    timers = [];
    running = false;
    constructor(prisma, loyalty, context, config) {
        this.prisma = prisma;
        this.loyalty = loyalty;
        this.context = context;
        this.config = config;
    }
    onApplicationBootstrap() {
        if (process.env.NODE_ENV === 'test' || (0, offline_site_1.isOfflineSite)(this.config)) {
            return;
        }
        this.timers = [
            setTimeout(() => void this.tick(), STARTUP_DELAY_MS),
            setInterval(() => void this.tick(), TICK_MS),
        ];
        this.timers.forEach((t) => t.unref());
    }
    onModuleDestroy() {
        this.timers.forEach((t) => clearTimeout(t));
        this.timers = [];
    }
    async tick() {
        if (this.running) {
            return 0;
        }
        this.running = true;
        let swept = 0;
        try {
            const due = await this.prisma.$queryRaw `
        SELECT DISTINCT ON (l.lld_comp_id)
               l.lld_comp_id AS company, l.lld_branch_id AS branch,
               to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS today
          FROM sales.loyalty_ledger l
         WHERE l.lld_is_deleted = false
           AND l.lld_lot_balance > 0
           AND l.lld_expires_on < (now() AT TIME ZONE 'Asia/Kolkata')::date
         ORDER BY l.lld_comp_id, l.lld_branch_id`;
            for (const { company, branch, today } of due) {
                try {
                    if (!(await this.context.settings(company, branch)).loyaltyEnabled) {
                        continue;
                    }
                    const n = await this.loyalty.expiryRun(company, (0, sales_doc_utils_1.accYearOf)(today), today);
                    swept += n;
                    this.logger.log(`Company ${company}: ${n} lot(s) of points lapsed`);
                }
                catch (error) {
                    this.logger.warn(`Company ${company}: points not swept: ${String(error)}`);
                }
            }
        }
        catch (error) {
            this.logger.warn(`Points not swept: ${String(error)}`);
        }
        finally {
            this.running = false;
        }
        return swept;
    }
};
exports.LoyaltyExpiryScheduler = LoyaltyExpiryScheduler;
exports.LoyaltyExpiryScheduler = LoyaltyExpiryScheduler = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        loyalty_ledger_service_1.LoyaltyLedgerService,
        sales_context_service_1.SalesContextService,
        config_1.ConfigService])
], LoyaltyExpiryScheduler);
//# sourceMappingURL=loyalty-expiry.scheduler.js.map