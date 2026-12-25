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
var AiOllamaClient_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiOllamaClient = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const ai_cost_1 = require("./ai-cost");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_errors_1 = require("./ai-report.errors");
const ready_ask_1 = require("./ready/ready-ask");
let AiOllamaClient = AiOllamaClient_1 = class AiOllamaClient {
    config;
    kind = 'OLLAMA';
    logger = new common_1.Logger(AiOllamaClient_1.name);
    constructor(config) {
        this.config = config;
    }
    get model() {
        return this.config.get('ai.ollamaModel') || ai_report_constants_1.OLLAMA_DEFAULT_MODEL;
    }
    get timeoutMs() {
        return this.config.get('ai.timeoutMs') || ai_report_constants_1.AI_DEFAULT_TIMEOUT_MS;
    }
    get url() {
        return (this.config.get('ai.ollamaUrl') || ai_report_constants_1.OLLAMA_DEFAULT_URL).replace(/\/+$/, '');
    }
    isConfigured() {
        return true;
    }
    async ask(req) {
        const started = Date.now();
        const answer = await (0, ready_ask_1.askReady)({
            question: req.question,
            earlier: req.followUps.map((f) => f.question),
            todayIso: req.todayIso,
            branchNames: req.branchNames,
        }, (question, previous) => this.choose(req, question, previous));
        return {
            answer,
            servedBy: req.model,
            cost: ai_cost_1.ZERO_COST,
            aiMs: Date.now() - started,
            requestId: null,
            stopReason: 'end_turn',
        };
    }
    async probe(model, signal) {
        const body = (await this.call('/api/tags', null, ai_report_constants_1.AI_PROBE_TIMEOUT_MS, signal));
        const names = (body.models ?? []).map((m) => m.name);
        if (!names.includes(model) && !names.includes(`${model}:latest`))
            throw this.noModel(model);
    }
    async choose(req, question, previous) {
        const body = (await this.call('/api/chat', {
            model: req.model,
            stream: false,
            think: false,
            format: ready_ask_1.CHOICE_FORMAT,
            keep_alive: ai_report_constants_1.OLLAMA_KEEP_ALIVE,
            options: { temperature: 0, num_ctx: 4096, num_predict: 60 },
            messages: [
                { role: 'system', content: ready_ask_1.CHOICE_PROMPT },
                { role: 'user', content: (0, ready_ask_1.choiceTurn)(question, previous) },
            ],
        }, req.timeoutMs, req.signal));
        let report;
        try {
            report = JSON.parse(String(body.message?.content))?.report;
        }
        catch {
            report = undefined;
        }
        if (!ready_ask_1.CHOICE_FORMAT.properties.report.enum.includes(report)) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, 'The local AI did not name a report.');
        }
        return report;
    }
    async call(path, body, timeoutMs, stop) {
        const timeout = AbortSignal.timeout(timeoutMs);
        try {
            const res = await fetch(`${this.url}${path}`, {
                ...(body === null
                    ? {}
                    : {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(body),
                    }),
                signal: stop ? AbortSignal.any([stop, timeout]) : timeout,
            });
            if (res.status === 404 && body !== null)
                throw this.noModel(this.model);
            if (!res.ok) {
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, `The local AI answered HTTP ${res.status}.`);
            }
            return await res.json();
        }
        catch (e) {
            const err = this.map(e, stop);
            this.logger.warn(`Ask NexERP on Ollama failed: ${err.code} — ${err.message}`);
            throw err;
        }
    }
    map(e, stop) {
        if (e instanceof ai_report_errors_1.AiReportError)
            return e;
        if (stop?.aborted) {
            return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.STOPPED, 'The question was stopped.', { cause: e });
        }
        if (e instanceof SyntaxError) {
            return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, 'The local AI did not answer in JSON.', {
                cause: e,
            });
        }
        const slow = e instanceof Error && e.name === 'TimeoutError';
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.OFFLINE, slow ? 'The local AI did not answer in time.' : `Cannot reach the local AI at ${this.url}.`, { cause: e });
    }
    noModel(model) {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_SET_UP, `The local AI does not have the model ${model} (ollama pull ${model}).`, { extra: { setup: 'AI_MODEL' } });
    }
};
exports.AiOllamaClient = AiOllamaClient;
exports.AiOllamaClient = AiOllamaClient = AiOllamaClient_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], AiOllamaClient);
//# sourceMappingURL=ai-ollama.client.js.map