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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AiClaudeClient_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiClaudeClient = exports.ASK_ANSWER_FORMAT = exports.AI_SDK_FACTORY = void 0;
exports.buildAskParams = buildAskParams;
exports.ourFaultReport = ourFaultReport;
exports.mapAiError = mapAiError;
exports.readAnswer = readAnswer;
exports.answerText = answerText;
exports.parseAnswerText = parseAnswerText;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const sdk_1 = require("@anthropic-ai/sdk");
const zod_1 = require("@anthropic-ai/sdk/helpers/beta/zod");
const ai_answer_schema_1 = require("./ai-answer.schema");
const ai_cost_1 = require("./ai-cost");
const ai_prompt_1 = require("./ai-prompt");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_errors_1 = require("./ai-report.errors");
exports.AI_SDK_FACTORY = Symbol('AI_SDK_FACTORY');
const defaultSdkFactory = ({ apiKey, timeoutMs }) => new sdk_1.default({ apiKey, timeout: timeoutMs, maxRetries: ai_report_constants_1.AI_SDK_MAX_RETRIES });
exports.ASK_ANSWER_FORMAT = {
    type: 'json_schema',
    schema: (0, zod_1.betaZodOutputFormat)(ai_answer_schema_1.AskAnswerSchema).schema,
};
function buildAskParams(req) {
    return {
        model: req.model,
        max_tokens: ai_report_constants_1.AI_MAX_TOKENS,
        thinking: { type: 'adaptive' },
        output_config: { effort: req.effort, format: exports.ASK_ANSWER_FORMAT },
        betas: [ai_report_constants_1.AI_FALLBACK_BETA],
        fallbacks: 'default',
        system: [{ type: 'text', text: ai_prompt_1.FIXED_PREFIX, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: req.turn }],
    };
}
const ACCOUNT_LIMIT_CODES = new Set([
    'enforced_spend_limit_reached',
    'contract_spend_limit_reached',
    'ramp_limit_exceeded',
    'linked_organization_spend_limit_reached',
    'linked_organization_billing_unavailable',
    'linked_billing_required',
    'organization_on_hold',
]);
const OUR_FAULT_STATUSES = new Set([400, 404, 413, 422]);
function ourFaultReport(e) {
    const err = e;
    const tag = [
        err.constructor?.name,
        typeof err.status === 'number' ? `HTTP ${err.status}` : null,
        typeof err.type === 'string' ? err.type : null,
        typeof err.errorCode === 'string' ? err.errorCode : null,
    ]
        .filter(Boolean)
        .join(', ');
    const said = typeof err.apiMessage === 'string'
        ? err.apiMessage
            .replace(/sk-ant-[A-Za-z0-9_-]+/g, 'sk-ant-***')
            .replace(/(["'`])[^"'`\n]{40,}\1/g, '$1…$1')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 300)
        : '';
    return `Ask NexERP: the AI service refused this server's request (${tag})${said ? `: ${said}` : ''}`;
}
function mapAiError(e, signal) {
    if (e instanceof ai_report_errors_1.AiReportError)
        return e;
    if (e instanceof sdk_1.APIUserAbortError || signal?.aborted) {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.STOPPED, 'The question was stopped.', { cause: e });
    }
    const tag = describe(e);
    if (e instanceof sdk_1.APIConnectionTimeoutError) {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.OFFLINE, `The AI service did not answer in time (${tag}).`, {
            cause: e,
        });
    }
    if (e instanceof sdk_1.APIConnectionError) {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.OFFLINE, `Cannot reach the AI service (${tag}).`, {
            cause: e,
        });
    }
    if (e instanceof sdk_1.APIError) {
        const code = e.errorCode ?? '';
        if (e instanceof sdk_1.PaymentRequiredError ||
            e.type === 'billing_error' ||
            ACCOUNT_LIMIT_CODES.has(code)) {
            return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.ACCOUNT_LIMIT, `The AI account refused on billing or a spend limit (${tag}).`, {
                cause: e,
            });
        }
        if (e instanceof sdk_1.AuthenticationError || e instanceof sdk_1.PermissionDeniedError) {
            return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.KEY_INVALID, `The AI service did not accept the key (${tag}).`, { cause: e });
        }
        if (typeof e.status === 'number' && OUR_FAULT_STATUSES.has(e.status)) {
            return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_SET_UP, `The AI service refused this server's request (${tag}).`, { cause: e, extra: { setup: 'AI_REQUEST' }, bugReport: ourFaultReport(e) });
        }
        if (e instanceof sdk_1.RateLimitError ||
            e instanceof sdk_1.OverloadedError ||
            e instanceof sdk_1.InternalServerError) {
            return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, `The AI service is busy (${tag}).`, { cause: e });
        }
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, `The AI service refused the request (${tag}).`, {
            cause: e,
        });
    }
    if (e instanceof sdk_1.CredentialsError) {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_SET_UP, 'This server has no AI key.', {
            cause: e,
            extra: { setup: 'AI_KEY' },
        });
    }
    if (e instanceof sdk_1.AnthropicError) {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, `The AI client failed (${tag}).`, { cause: e });
    }
    return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, `The AI call failed (${tag}).`, { cause: e });
}
function describe(e) {
    if (e instanceof sdk_1.APIError) {
        return [
            e.constructor.name,
            e.status !== undefined ? `HTTP ${e.status}` : null,
            e.type,
            e.errorCode,
            e.requestID ? `request ${e.requestID}` : null,
        ]
            .filter(Boolean)
            .join(', ');
    }
    return e instanceof Error ? e.constructor.name : typeof e;
}
function readAnswer(msg, spend) {
    switch (msg.stop_reason) {
        case 'end_turn':
            break;
        case 'refusal': {
            const category = msg.stop_details?.category ?? 'none';
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_DECLINED, `The AI declined this question (category ${category}).`, {
                params: { category },
                spend,
            });
        }
        case 'max_tokens':
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, 'The answer was cut off at the token limit.', {
                spend,
            });
        default:
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, `The answer ended with stop_reason ${String(msg.stop_reason)}.`, {
                spend,
            });
    }
    return parseAnswerText(answerText(msg.content), spend);
}
function answerText(content) {
    let start = 0;
    content.forEach((b, i) => {
        if (b.type === 'fallback')
            start = i + 1;
    });
    return content
        .slice(start)
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
}
function parseAnswerText(text, spend) {
    let json;
    try {
        json = JSON.parse(text);
    }
    catch {
        throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, 'The answer is not JSON.', { spend });
    }
    const parsed = ai_answer_schema_1.AskAnswerSchema.safeParse(json);
    if (!parsed.success) {
        const where = parsed.error.issues
            .slice(0, 3)
            .map((i) => `${i.path.join('.') || '(root)'}: ${i.code}`)
            .join('; ');
        throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_ANSWER_BAD, `The answer does not match the answer shape (${where}).`, { spend });
    }
    return parsed.data;
}
let AiClaudeClient = AiClaudeClient_1 = class AiClaudeClient {
    config;
    kind = 'CLAUDE';
    logger = new common_1.Logger(AiClaudeClient_1.name);
    sdk = null;
    sdkFactory;
    constructor(config, sdkFactory) {
        this.config = config;
        this.sdkFactory = sdkFactory ?? defaultSdkFactory;
    }
    get model() {
        return this.config.get('ai.model') || ai_report_constants_1.AI_DEFAULT_MODEL;
    }
    get timeoutMs() {
        return this.config.get('ai.timeoutMs') || ai_report_constants_1.AI_DEFAULT_TIMEOUT_MS;
    }
    isConfigured() {
        return this.apiKey() !== '';
    }
    async ask(req) {
        const sdk = this.client();
        const started = Date.now();
        let msg;
        try {
            msg = await sdk.beta.messages.create(buildAskParams(req), {
                timeout: req.timeoutMs,
                maxRetries: ai_report_constants_1.AI_SDK_MAX_RETRIES,
                signal: req.signal,
            });
        }
        catch (e) {
            const err = mapAiError(e, req.signal);
            this.logger.warn(`Ask NexERP call failed: ${err.code} — ${err.message}`);
            throw err;
        }
        const aiMs = Date.now() - started;
        const cost = this.costOf(msg, req.model);
        const servedBy = msg.model ?? req.model;
        const answer = readAnswer(msg, { cost, servedBy, aiMs });
        return {
            answer,
            servedBy,
            cost,
            aiMs,
            requestId: msg._request_id ?? null,
            stopReason: String(msg.stop_reason),
        };
    }
    async probe(model, signal) {
        try {
            await this.client().models.retrieve(model, undefined, {
                timeout: ai_report_constants_1.AI_PROBE_TIMEOUT_MS,
                maxRetries: 0,
                signal,
            });
        }
        catch (e) {
            throw mapAiError(e, signal);
        }
    }
    costOf(msg, requestModel) {
        const u = msg.usage;
        if (!u)
            return ai_cost_1.ZERO_COST;
        const top = { ...u, model: msg.model ?? requestModel };
        return (0, ai_cost_1.costOf)(top, u.iterations ?? null, requestModel);
    }
    apiKey() {
        return (this.config.get('ai.apiKey') ?? '').trim();
    }
    client() {
        if (this.sdk)
            return this.sdk;
        const apiKey = this.apiKey();
        if (!apiKey)
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_SET_UP, 'This server has no AI key (ANTHROPIC_API_KEY).');
        this.sdk = this.sdkFactory({ apiKey, timeoutMs: this.timeoutMs });
        return this.sdk;
    }
};
exports.AiClaudeClient = AiClaudeClient;
exports.AiClaudeClient = AiClaudeClient = AiClaudeClient_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Optional)()),
    __param(1, (0, common_1.Inject)(exports.AI_SDK_FACTORY)),
    __metadata("design:paramtypes", [config_1.ConfigService, Function])
], AiClaudeClient);
//# sourceMappingURL=ai-claude.client.js.map