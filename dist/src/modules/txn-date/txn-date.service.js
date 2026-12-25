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
exports.TxnDateService = exports.MOBILE_DOC_MAX_DAYS_DEFAULT = exports.MOBILE_DOC_MAX_DAYS_KEY = void 0;
exports.checkSourceDate = checkSourceDate;
const common_1 = require("@nestjs/common");
const statutory_service_1 = require("../../common/posting/statutory.service");
const statutory_types_1 = require("../../common/posting/statutory.types");
const clock_service_1 = require("../clock/clock.service");
const sales_guards_1 = require("../sales/posting/sales.guards");
const business_day_1 = require("./business-day");
const txn_date_errors_1 = require("./txn-date.errors");
exports.MOBILE_DOC_MAX_DAYS_KEY = 'system.mobile_doc_max_days';
exports.MOBILE_DOC_MAX_DAYS_DEFAULT = 7;
let TxnDateService = class TxnDateService {
    clock;
    constructor(clock) {
        this.clock = clock;
    }
    async businessToday(client, s) {
        return (0, business_day_1.businessDateNowFromCutoff)(client, await (0, business_day_1.readDayCutoff)(client, s));
    }
    async yearHolding(client, companyId, onDate) {
        return (await (0, business_day_1.yearHoldingDate)(client, companyId, onDate))?.fyYearName ?? null;
    }
    async window(client, s) {
        const frame = await this.frame(client, {
            companyId: s.companyId,
            branchId: s.branchId ?? null,
            accYear: s.accYear,
            userId: s.userId,
        });
        if (!frame.year || !frame.booksBegin) {
            (0, txn_date_errors_1.throwYearNotSetUp)(s.accYear);
        }
        const year = frame.year;
        const booksBegin = frame.booksBegin;
        const today = frame.today;
        const clockSettings = await this.clock.settings();
        const [nowRow] = await client.$queryRaw `SELECT now() AS now`;
        const backDateDays = frame.tick ? frame.days : null;
        const maxIsToday = today <= year.fyEndDate;
        let maxDate = maxIsToday ? today : year.fyEndDate;
        let maxReason = maxIsToday ? 'TODAY' : 'YEAR_END';
        const floors = [];
        if (!frame.tick) {
            floors.push({ date: today, reason: 'TODAY_ONLY' });
        }
        else if (frame.days !== null) {
            floors.push({ date: (0, business_day_1.addDaysIso)(today, -frame.days), reason: 'USER_DAYS' });
        }
        if (frame.lock) {
            floors.push({ date: (0, business_day_1.addDaysIso)(frame.lock, 1), reason: 'BOOKS_LOCK' });
        }
        floors.push({ date: booksBegin, reason: 'BOOKS_BEGIN' });
        let min = null;
        for (const f of floors) {
            if (!min || f.date > min.date) {
                min = f;
            }
        }
        let minDate = min?.date ?? null;
        let minReason = min?.reason ?? null;
        if (year.fyStatus !== 'OPEN' || minDate === null || maxDate === null || minDate > maxDate) {
            minDate = null;
            maxDate = null;
            minReason = null;
            maxReason = null;
        }
        return {
            serverTime: (0, business_day_1.istIso)(nowRow?.now ?? new Date()),
            businessToday: today,
            dayCutoff: frame.cutoff,
            accYear: year.fyYearName,
            yearBegin: year.fyBeginDate,
            yearEnd: year.fyEndDate,
            booksBegin,
            yearStatus: toYearStatus(year.fyStatus),
            booksLockDate: frame.lock,
            canChangeDate: frame.tick && minDate !== null && maxDate !== null && minDate < maxDate,
            backDateDays,
            minDate,
            maxDate,
            minReason,
            maxReason,
            clock: { check: clockSettings.check, limitMinutes: clockSettings.limitMinutes },
        };
    }
    async checkDocDate(client, c) {
        const kind = c.kind ?? 'OTHER';
        const mode = c.mode ?? 'NEW';
        const frame = await this.frame(client, c);
        const out = [];
        await this.ruleClock(client, c.field, out);
        if (!frame.year || !frame.booksBegin) {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.YEAR_NOT_SET_UP,
                field: c.field,
                message: `${c.accYear} is not started for this company`,
                params: { accYear: c.accYear },
            });
            return out;
        }
        if (frame.year.fyStatus !== 'OPEN') {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.YEAR_CLOSED,
                field: c.field,
                message: `Accounting year ${frame.year.fyYearName} is ${frame.year.fyStatus}`,
                params: { accYear: frame.year.fyYearName },
            });
        }
        if (mode === 'CANCEL' || (mode === 'AMEND' && (c.storedDate ?? c.docDate) === c.docDate)) {
            const stored = c.storedDate ?? c.docDate;
            this.ruleLock(frame, stored, c.field, out, true);
            await this.ruleDayClosed(client, c, kind, stored, out, true);
            return out;
        }
        if (mode === 'AMEND') {
            const stored = c.storedDate;
            if (!frame.tick) {
                out.push({
                    code: txn_date_errors_1.TXN_DATE_ERR.NO_RIGHT,
                    field: c.field,
                    rule: txn_date_errors_1.TXN_DATE_RULE.CHANGE,
                    message: `Only a user with the Change date right may change the date from ${stored}`,
                    params: { date: (0, business_day_1.ddmmyyyy)(stored) },
                });
            }
            this.ruleLock(frame, stored, c.field, out, true);
            await this.ruleDayClosed(client, c, kind, stored, out, true);
            await this.newDateRules(client, c, kind, frame, c.docDate, out);
            return out;
        }
        const judged = kind === 'MOBILE' && c.docTime ? await this.mobileDay(client, c, frame.cutoff) : c.docDate;
        await this.newDateRules(client, c, kind, frame, judged, out);
        return out;
    }
    async assertDocDate(client, c) {
        const all = await this.checkDocDate(client, c);
        const refusals = all.filter((r) => !r.warning);
        if (refusals.length > 0) {
            (0, txn_date_errors_1.throwTxnDate)(refusals);
        }
        return all.filter((r) => r.warning);
    }
    async partyDateDays(client, s) {
        const today = await this.businessToday(client, s);
        const calendarToday = await (0, business_day_1.istCalendarToday)(client);
        return { today, calendarToday };
    }
    checkPartyDate(p) {
        if (!p.partyDate) {
            return [];
        }
        const later = (a, b) => (b && b > a ? b : a);
        if (p.mayFollowDoc) {
            const today = p.today ? later(p.today, p.calendarToday) : null;
            if (today && p.partyDate > today) {
                return [
                    {
                        code: txn_date_errors_1.TXN_DATE_ERR.PARTY_DATE_FUTURE,
                        field: p.field,
                        message: `The ${p.label} ${p.partyDate} is after today (${today})`,
                        params: { label: p.label, partyDate: (0, business_day_1.ddmmyyyy)(p.partyDate), today: (0, business_day_1.ddmmyyyy)(today) },
                    },
                ];
            }
            return [];
        }
        const max = p.today && p.docDate === p.today ? later(p.docDate, p.calendarToday) : p.docDate;
        if (p.partyDate > max) {
            return [
                {
                    code: txn_date_errors_1.TXN_DATE_ERR.PARTY_DATE_AFTER_DOC,
                    field: p.field,
                    message: max === p.docDate
                        ? `The ${p.label} ${p.partyDate} is after the document date ${p.docDate}`
                        : `The ${p.label} ${p.partyDate} is after the document date ${p.docDate} and today's date ${max}`,
                    params: {
                        label: p.label,
                        partyDate: (0, business_day_1.ddmmyyyy)(p.partyDate),
                        docDate: (0, business_day_1.ddmmyyyy)(p.docDate),
                        ...(max === p.docDate ? {} : { maxDate: (0, business_day_1.ddmmyyyy)(max) }),
                    },
                },
            ];
        }
        return [];
    }
    checkSourceDate(p) {
        return checkSourceDate(p);
    }
    checkPlanDate(p) {
        if (!p.planDate || p.planDate >= p.docDate) {
            return [];
        }
        return [
            {
                code: txn_date_errors_1.TXN_DATE_ERR.PLAN_DATE_BEFORE_DOC,
                field: p.field,
                message: `The ${p.label} ${p.planDate} is before the document date ${p.docDate}`,
                params: { label: p.label, planDate: (0, business_day_1.ddmmyyyy)(p.planDate), docDate: (0, business_day_1.ddmmyyyy)(p.docDate) },
            },
        ];
    }
    async checkBankEventDate(client, p) {
        const out = [];
        if (p.eventDate > p.today) {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.PARTY_DATE_FUTURE,
                field: p.field,
                message: `The ${p.label} ${p.eventDate} is after today (${p.today})`,
                params: { label: p.label, partyDate: (0, business_day_1.ddmmyyyy)(p.eventDate), today: (0, business_day_1.ddmmyyyy)(p.today) },
            });
        }
        const lock = await this.loadLock(client, p.companyId);
        if (lock.lock && p.eventDate <= lock.lock) {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.BOOKS_LOCKED,
                field: p.field,
                message: `The books are locked up to ${lock.lock}`,
                params: { lockDate: (0, business_day_1.ddmmyyyy)(lock.lock), firstDate: (0, business_day_1.ddmmyyyy)((0, business_day_1.addDaysIso)(lock.lock, 1)) },
            });
        }
        const year = await (0, business_day_1.loadFiscalYear)(client, p.companyId, p.accYear);
        if (year && year.fyStatus !== 'OPEN') {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.YEAR_CLOSED,
                field: p.field,
                message: `Accounting year ${year.fyYearName} is ${year.fyStatus}`,
                params: { accYear: year.fyYearName },
            });
        }
        return out;
    }
    async newDateRules(client, c, kind, frame, date, out) {
        const year = frame.year;
        const booksBegin = frame.booksBegin;
        const today = frame.today;
        if (date < year.fyBeginDate || date > year.fyEndDate) {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.OUTSIDE_YEAR,
                field: c.field,
                message: `${date} is not in ${year.fyYearName} (${year.fyBeginDate} – ${year.fyEndDate})`,
                params: {
                    date: (0, business_day_1.ddmmyyyy)(date),
                    accYear: year.fyYearName,
                    yearBegin: (0, business_day_1.ddmmyyyy)(year.fyBeginDate),
                    yearEnd: (0, business_day_1.ddmmyyyy)(year.fyEndDate),
                },
            });
        }
        else if (date < booksBegin) {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.OUTSIDE_YEAR,
                field: c.field,
                rule: txn_date_errors_1.TXN_DATE_RULE.BOOKS_BEGIN,
                message: `The books of this company begin on ${booksBegin}; ${date} is before them`,
                params: { date: (0, business_day_1.ddmmyyyy)(date), booksBegin: (0, business_day_1.ddmmyyyy)(booksBegin) },
            });
        }
        if (date > today && !(kind === 'SETUP' && date === booksBegin)) {
            out.push({
                code: txn_date_errors_1.TXN_DATE_ERR.FUTURE,
                field: c.field,
                message: `${date} is after today (${today})`,
                params: { date: (0, business_day_1.ddmmyyyy)(date), today: (0, business_day_1.ddmmyyyy)(today) },
            });
        }
        this.ruleLock(frame, date, c.field, out, false);
        if (kind === 'MOBILE') {
            const maxDays = await this.mobileMaxDays(client, c);
            if (date < (0, business_day_1.addDaysIso)(today, -maxDays)) {
                out.push({
                    code: txn_date_errors_1.TXN_DATE_ERR.MOBILE_DATE_TOO_OLD,
                    field: c.field,
                    message: `${date} is more than ${maxDays} days old`,
                    params: { date: (0, business_day_1.ddmmyyyy)(date), days: String(maxDays) },
                });
            }
        }
        else {
            const changeRefused = out.some((r) => r.code === txn_date_errors_1.TXN_DATE_ERR.NO_RIGHT && r.rule === txn_date_errors_1.TXN_DATE_RULE.CHANGE);
            if (date < today && !frame.tick && !changeRefused) {
                out.push({
                    code: txn_date_errors_1.TXN_DATE_ERR.NO_RIGHT,
                    field: c.field,
                    message: `Only today (${today}) without the Change date right; ${date} is before it`,
                    params: { today: (0, business_day_1.ddmmyyyy)(today), date: (0, business_day_1.ddmmyyyy)(date) },
                });
            }
            if (kind !== 'SETUP' && frame.tick && frame.days !== null) {
                const first = (0, business_day_1.addDaysIso)(today, -frame.days);
                if (date < first) {
                    out.push({
                        code: txn_date_errors_1.TXN_DATE_ERR.BEYOND_USER_DAYS,
                        field: c.field,
                        message: `${date} is more than ${frame.days} days back; ${first} is the first day allowed`,
                        params: { days: String(frame.days), firstDate: (0, business_day_1.ddmmyyyy)(first), date: (0, business_day_1.ddmmyyyy)(date) },
                    });
                }
            }
        }
        if (kind !== 'SETUP') {
            await this.ruleDayClosed(client, c, kind, date, out, false);
        }
        if (c.einv && (kind === 'OTHER' || kind === 'TILL' || kind === 'MOBILE')) {
            await this.ruleEinvoice(client, c, frame, date, out);
        }
    }
    async ruleClock(client, field, out) {
        const s = await this.clock.settings();
        if (s.check === 'OFF') {
            return;
        }
        const reading = await this.clock.readServerClock(client, s.limitMinutes);
        if (!reading.behind || !reading.markAt) {
            return;
        }
        out.push({
            code: txn_date_errors_1.TXN_DATE_ERR.CLOCK_BEHIND,
            field,
            message: `The server's clock (${reading.serverTime}) is behind work saved at ${reading.markAt}`,
            params: {
                serverTime: istClockText(reading.serverTime),
                markAt: istClockText(reading.markAt),
            },
            ...(s.check === 'WARN' ? { warning: true } : {}),
        });
    }
    ruleLock(frame, date, field, out, change) {
        if (!frame.lock || date > frame.lock) {
            return;
        }
        out.push({
            code: txn_date_errors_1.TXN_DATE_ERR.BOOKS_LOCKED,
            field,
            ...(change ? { rule: txn_date_errors_1.TXN_DATE_RULE.CHANGE } : {}),
            message: change
                ? `This document is dated ${date}, inside the books locked up to ${frame.lock}`
                : `The books are locked up to ${frame.lock}; ${date} is inside them`,
            params: {
                date: (0, business_day_1.ddmmyyyy)(date),
                lockDate: (0, business_day_1.ddmmyyyy)(frame.lock),
                firstDate: (0, business_day_1.ddmmyyyy)((0, business_day_1.addDaysIso)(frame.lock, 1)),
            },
        });
    }
    async ruleDayClosed(client, c, kind, date, out, change) {
        if ((kind !== 'TILL' && kind !== 'MOBILE') || c.noTill || !c.branchId) {
            return;
        }
        if (!(await (0, sales_guards_1.loadDayClosed)(client, c.companyId, c.branchId, date))) {
            return;
        }
        out.push({
            code: txn_date_errors_1.TXN_DATE_ERR.DAY_CLOSED,
            field: c.field,
            ...(change ? { rule: txn_date_errors_1.TXN_DATE_RULE.CHANGE } : {}),
            message: `The till day ${date} is closed at this branch`,
            params: { date: (0, business_day_1.ddmmyyyy)(date) },
        });
    }
    async ruleEinvoice(client, c, frame, date, out) {
        if (!c.einv?.b2b || !c.einv.applicable) {
            return;
        }
        const cap = await (0, statutory_service_1.resolveStatutoryLimit)(client, c.companyId, statutory_types_1.STATUTORY_CODES.EINV_REPORT_DAYS, date, 'ALL', frame.aatoClass);
        if (!cap || cap.value === null) {
            return;
        }
        const days = Math.trunc(cap.value);
        const first = (0, business_day_1.addDaysIso)(frame.today, -days);
        if (date >= first) {
            return;
        }
        const age = Math.round((Date.parse(`${frame.today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
        out.push({
            code: txn_date_errors_1.TXN_DATE_ERR.EINV_DATE_TOO_OLD,
            field: c.field,
            message: `An e-invoice must be reported within ${days} days; ${date} is ${age} days back`,
            params: {
                days: String(days),
                date: (0, business_day_1.ddmmyyyy)(date),
                age: String(age),
                firstDate: (0, business_day_1.ddmmyyyy)(first),
            },
            ...(cap.enforce === 'REFUSE' ? {} : { warning: true }),
        });
    }
    async frame(client, s) {
        const cutoff = await (0, business_day_1.readDayCutoff)(client, {
            companyId: s.companyId,
            branchId: s.branchId ?? null,
        });
        const today = await (0, business_day_1.businessDateNowFromCutoff)(client, cutoff);
        const year = await (0, business_day_1.loadFiscalYear)(client, s.companyId, s.accYear);
        const company = await this.loadLock(client, s.companyId);
        const user = await this.loadUser(client, s.userId);
        const booksBegin = year ? (0, business_day_1.booksBeginOfYear)(year) : null;
        return {
            year,
            booksBegin,
            today,
            cutoff,
            lock: company.lock,
            aatoClass: company.aatoClass,
            tick: user.tick,
            days: user.days,
        };
    }
    async loadLock(client, companyId) {
        const rows = await client.$queryRaw `
      SELECT to_char(comp_books_lock_date, 'YYYY-MM-DD') AS lock, comp_aato_class AS aato
        FROM public.companys WHERE comp_id = ${companyId}::uuid`;
        const aato = rows[0]?.aato?.trim() || null;
        return { lock: rows[0]?.lock ?? null, aatoClass: aato ?? null };
    }
    async loadUser(client, userId) {
        if (!userId || !UUID.test(userId)) {
            return { tick: false, days: null };
        }
        const rows = await client.$queryRaw `
      SELECT usr_edit_date AS tick, usr_back_date_days AS days
        FROM public.user_master WHERE usr_id = ${userId}::uuid`;
        const tick = rows[0]?.tick === true;
        const days = rows[0]?.days;
        return { tick, days: tick && days !== null && days !== undefined ? Number(days) : null };
    }
    async mobileDay(client, c, cutoff) {
        const at = new Date(c.docTime);
        if (Number.isNaN(at.getTime())) {
            return c.docDate;
        }
        return (0, business_day_1.businessDateAtFromCutoff)(client, at, cutoff);
    }
    async mobileMaxDays(client, c) {
        const rows = await client.$queryRaw `
      SELECT out_effective_value AS v
        FROM public.fn_app_settings_effective(${c.companyId}::uuid, ${c.branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${exports.MOBILE_DOC_MAX_DAYS_KEY}`;
        const n = Number.parseInt((rows[0]?.v ?? '').trim(), 10);
        return Number.isInteger(n) && n >= 0 ? n : exports.MOBILE_DOC_MAX_DAYS_DEFAULT;
    }
};
exports.TxnDateService = TxnDateService;
exports.TxnDateService = TxnDateService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [clock_service_1.ClockService])
], TxnDateService);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function checkSourceDate(p) {
    if (!p.sourceDate || !p.docDate || p.docDate >= p.sourceDate) {
        return [];
    }
    return [
        {
            code: txn_date_errors_1.TXN_DATE_ERR.BEFORE_SOURCE,
            field: p.field,
            message: `${p.docDate} is before the ${p.sourceLabel} ${p.sourceRef} it comes from (dated ${p.sourceDate})`,
            params: {
                date: (0, business_day_1.ddmmyyyy)(p.docDate),
                sourceLabel: p.sourceLabel,
                sourceRef: p.sourceRef,
                sourceDate: (0, business_day_1.ddmmyyyy)(p.sourceDate),
            },
        },
    ];
}
function toYearStatus(status) {
    return status === 'CLOSED' || status === 'LOCKED' ? status : 'OPEN';
}
function istClockText(iso) {
    return (0, business_day_1.istClockSlash)(iso);
}
//# sourceMappingURL=txn-date.service.js.map