"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiFakeClient = void 0;
exports.useFakeFor = useFakeFor;
exports.fakeKey = fakeKey;
const common_1 = require("@nestjs/common");
const sdk_1 = require("@anthropic-ai/sdk");
const fs_1 = require("fs");
const path = require("path");
const ai_claude_client_1 = require("./ai-claude.client");
const ai_cost_1 = require("./ai-cost");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_errors_1 = require("./ai-report.errors");
const RETRY_GOOD_SQL = 'SELECT count(*) AS bills FROM sales_bill';
function useFakeFor(question, nodeEnv, allowFake) {
    return allowFake && nodeEnv !== 'production' && question.trimStart().startsWith(ai_report_constants_1.AI_FAKE_PREFIX);
}
function fakeKey(question) {
    return question
        .trimStart()
        .slice(ai_report_constants_1.AI_FAKE_PREFIX.length)
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
}
function answerFor(sql) {
    return {
        kind: 'ANSWER',
        title: 'Fake answer',
        counts: 'fake answer for tests',
        sql,
        columns: [],
        chart: { type: 'none', labelField: '', valueField: '' },
        reply: '',
    };
}
function apiError(status, type, errorCode) {
    const body = {
        type: 'error',
        error: {
            type,
            message: `fake ${status}`,
            ...(errorCode ? { details: { error_code: errorCode } } : {}),
        },
    };
    return sdk_1.APIError.generate(status, body, undefined, new Headers());
}
function fakeMessage(stop, text) {
    return {
        id: 'msg_fake',
        container: null,
        content: text
            ? [{ type: 'text', text, citations: null }]
            : [],
        context_management: null,
        diagnostics: null,
        model: ai_report_constants_1.AI_FAKE_MODEL,
        role: 'assistant',
        stop_details: stop === 'refusal'
            ? { category: 'general_harms', explanation: null }
            : null,
        stop_reason: stop,
        stop_sequence: null,
        type: 'message',
        usage: null,
    };
}
function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted)
            return reject(new sdk_1.APIUserAbortError());
        const t = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(new sdk_1.APIUserAbortError());
        }, { once: true });
    });
}
let AiFakeClient = class AiFakeClient {
    kind = 'FAKE';
    isConfigured() {
        return true;
    }
    async probe() {
    }
    async ask(req) {
        const started = Date.now();
        const spend = () => ({
            cost: ai_cost_1.ZERO_COST,
            servedBy: ai_report_constants_1.AI_FAKE_MODEL,
            aiMs: Date.now() - started,
        });
        try {
            const answer = await this.answer(req, spend);
            return {
                answer,
                servedBy: ai_report_constants_1.AI_FAKE_MODEL,
                cost: ai_cost_1.ZERO_COST,
                aiMs: Date.now() - started,
                requestId: null,
                stopReason: 'end_turn',
            };
        }
        catch (e) {
            throw (0, ai_claude_client_1.mapAiError)(e, req.signal);
        }
    }
    async answer(req, spend) {
        const key = fakeKey(req.question);
        const command = /^(sql|sql-always):\s*(.+)$/s.exec(req.question.trimStart().slice(ai_report_constants_1.AI_FAKE_PREFIX.length).trim());
        if (command) {
            const sql = command[2].trim();
            return answerFor(command[1].toLowerCase() === 'sql' && req.attempt === 2 ? RETRY_GOOD_SQL : sql);
        }
        const entry = (await this.load()).answers[key];
        if (!entry) {
            return {
                kind: 'CANNOT_ANSWER',
                title: 'No fake answer',
                counts: '',
                sql: '',
                columns: [],
                chart: { type: 'none', labelField: '', valueField: '' },
                reply: `The fake has no answer for "${key}".`,
            };
        }
        if (entry.delayMs && entry.delayMs > 0)
            await sleep(Math.min(entry.delayMs, 120_000), req.signal);
        if (entry.fail)
            this.fail(entry.fail, spend());
        const picked = entry.attempts?.length
            ? entry.attempts[Math.min(req.attempt, entry.attempts.length) - 1]
            : entry.answer;
        if (!picked)
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, `The fake entry "${key}" has no answer.`);
        return (0, ai_claude_client_1.parseAnswerText)(JSON.stringify(this.fill(picked, req)), spend());
    }
    fill(a, req) {
        const steps = req.followUps.slice(-3);
        const prev = steps.length ? steps[steps.length - 1].sql : '';
        const sub = (s) => s.split('{{previousSql}}').join(prev).split('{{steps}}').join(String(steps.length));
        return { ...a, title: sub(a.title), counts: sub(a.counts), reply: sub(a.reply) };
    }
    fail(kind, spend) {
        switch (kind) {
            case 'REFUSAL':
                (0, ai_claude_client_1.readAnswer)(fakeMessage('refusal', ''), spend);
                break;
            case 'MAX_TOKENS':
                (0, ai_claude_client_1.readAnswer)(fakeMessage('max_tokens', '{"kind":"ANSWER","title":"cut'), spend);
                break;
            case 'BAD_JSON':
                (0, ai_claude_client_1.readAnswer)(fakeMessage('end_turn', 'this is not JSON'), spend);
                break;
            case 'BAD_SHAPE':
                (0, ai_claude_client_1.readAnswer)(fakeMessage('end_turn', '{"kind":"ANSWER"}'), spend);
                break;
            case 'CONNECTION':
                throw new sdk_1.APIConnectionError({ message: 'fake: connection refused' });
            case 'TIMEOUT':
                throw new sdk_1.APIConnectionTimeoutError();
            case 'AUTH':
                throw apiError(401, 'authentication_error');
            case 'PERMISSION':
                throw apiError(403, 'permission_error');
            case 'RATE_LIMIT':
                throw apiError(429, 'rate_limit_error');
            case 'OVERLOADED':
                throw apiError(529, 'overloaded_error');
            case 'SERVER_ERROR':
                throw apiError(500, 'api_error');
            case 'SPEND_LIMIT':
                throw apiError(429, 'rate_limit_error', 'enforced_spend_limit_reached');
            case 'BILLING':
                throw apiError(402, 'billing_error');
            case 'BAD_REQUEST':
                throw apiError(400, 'invalid_request_error');
            case 'NOT_FOUND':
                throw apiError(404, 'not_found_error');
            case 'TOO_LARGE':
                throw apiError(413, 'request_too_large');
            case 'UNPROCESSABLE':
                throw apiError(422, 'invalid_request_error');
        }
        throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, `The fake failure ${String(kind)} is unknown.`);
    }
    async load() {
        const file = path.resolve(process.cwd(), ai_report_constants_1.AI_FAKE_FILE);
        let text;
        try {
            text = await fs_1.promises.readFile(file, 'utf8');
        }
        catch {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, `The fake answers file ${ai_report_constants_1.AI_FAKE_FILE} was not found.`);
        }
        try {
            const parsed = JSON.parse(text);
            if (!parsed || typeof parsed.answers !== 'object')
                throw new Error('no answers');
            return parsed;
        }
        catch {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, `The fake answers file ${ai_report_constants_1.AI_FAKE_FILE} is not valid.`);
        }
    }
};
exports.AiFakeClient = AiFakeClient;
exports.AiFakeClient = AiFakeClient = __decorate([
    (0, common_1.Injectable)()
], AiFakeClient);
//# sourceMappingURL=ai-fake.client.js.map