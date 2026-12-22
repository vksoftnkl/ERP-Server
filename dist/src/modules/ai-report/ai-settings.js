"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readAiSettings = readAiSettings;
exports.costWithReserve = costWithReserve;
exports.limitReached = limitReached;
exports.istDay = istDay;
const client_1 = require("@prisma/client");
const ai_report_constants_1 = require("./ai-report.constants");
function bool(v, fallback) {
    if (v === null)
        return fallback;
    const t = v.trim().toLowerCase();
    if (['true', '1', 'yes', 'y', 'on'].includes(t))
        return true;
    if (['false', '0', 'no', 'n', 'off'].includes(t))
        return false;
    return fallback;
}
function int(v, fallback, min, max) {
    const n = v === null || v.trim() === '' ? Number.NaN : Number(v.trim());
    if (!Number.isFinite(n))
        return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}
function decimal(v, fallback, min, max) {
    try {
        const d = new client_1.Prisma.Decimal((v ?? '').trim() || fallback);
        if (d.lessThan(min))
            return new client_1.Prisma.Decimal(min);
        if (d.greaterThan(max))
            return new client_1.Prisma.Decimal(max);
        return d;
    }
    catch {
        return new client_1.Prisma.Decimal(fallback);
    }
}
function readAiSettings(get) {
    const scope = (get(ai_report_constants_1.AI_SETTING.BRANCH_SCOPE) ?? '').trim().toUpperCase();
    const effort = (get(ai_report_constants_1.AI_SETTING.EFFORT) ?? '').trim().toLowerCase();
    return {
        askEnabled: bool(get(ai_report_constants_1.AI_SETTING.ASK_ENABLED), false),
        dailyQuestionsCompany: int(get(ai_report_constants_1.AI_SETTING.DAILY_QUESTIONS_COMPANY), 100, 0, 5000),
        dailyQuestionsUser: int(get(ai_report_constants_1.AI_SETTING.DAILY_QUESTIONS_USER), 30, 0, 1000),
        dailyCostLimitUsd: decimal(get(ai_report_constants_1.AI_SETTING.DAILY_COST_LIMIT_USD), '5', '0', '500'),
        showQuery: bool(get(ai_report_constants_1.AI_SETTING.SHOW_QUERY), true),
        branchScope: scope === 'LOGIN_BRANCH' ? 'LOGIN_BRANCH' : 'COMPANY',
        rowCap: int(get(ai_report_constants_1.AI_SETTING.ROW_CAP), ai_report_constants_1.AI_DEFAULT_ROW_CAP, 100, 10_000),
        queryTimeoutMs: int(get(ai_report_constants_1.AI_SETTING.QUERY_TIMEOUT_SECONDS), ai_report_constants_1.AI_DEFAULT_QUERY_TIMEOUT_MS / 1000, 2, 60) * 1000,
        effort: ai_report_constants_1.AI_EFFORTS.includes(effort) ? effort : ai_report_constants_1.AI_DEFAULT_EFFORT,
    };
}
function costWithReserve(u) {
    return u.costTodayUsd.plus(new client_1.Prisma.Decimal(ai_report_constants_1.AI_RUNNING_COST_RESERVE_USD).times(Math.max(0, u.runningToday ?? 0)));
}
function limitReached(s, u) {
    if (u.companyToday >= s.dailyQuestionsCompany)
        return 'COMPANY';
    if (u.userToday >= s.dailyQuestionsUser)
        return 'USER';
    if (costWithReserve(u).greaterThanOrEqualTo(s.dailyCostLimitUsd))
        return 'COST';
    return null;
}
function istDay(now = new Date()) {
    return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
//# sourceMappingURL=ai-settings.js.map