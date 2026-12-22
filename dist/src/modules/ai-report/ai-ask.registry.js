"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiAskRegistry = void 0;
exports.answerChars = answerChars;
const common_1 = require("@nestjs/common");
const ai_report_constants_1 = require("./ai-report.constants");
const MAX_CACHED_ANSWERS = 100;
function answerChars(run) {
    let n = 0;
    for (const row of run.rows) {
        for (const [field, v] of Object.entries(row))
            n += field.length + (v === null ? 4 : v.length);
    }
    return n;
}
let AiAskRegistry = class AiAskRegistry {
    running = new Map();
    answers = new Map();
    keptChars = 0;
    offlineUntil = 0;
    probeResult = null;
    probePending = null;
    start(askId) {
        const controller = new AbortController();
        this.running.set(askId, controller);
        return controller.signal;
    }
    holds(askId) {
        return this.running.has(askId);
    }
    abort(askId) {
        const controller = this.running.get(askId);
        if (!controller)
            return false;
        controller.abort();
        return true;
    }
    finish(askId) {
        this.running.delete(askId);
    }
    keep(askId, run, now = Date.now(), maxChars = ai_report_constants_1.AI_ANSWER_CACHE_MAX_CHARS) {
        this.prune(now);
        this.drop(askId);
        const chars = answerChars(run);
        if (chars > maxChars)
            return;
        while (this.answers.size > 0 &&
            (this.answers.size >= MAX_CACHED_ANSWERS || this.keptChars + chars > maxChars)) {
            const oldest = this.answers.keys().next().value;
            if (oldest === undefined)
                break;
            this.drop(oldest);
        }
        this.answers.set(askId, { expiresAt: now + ai_report_constants_1.AI_ANSWER_CACHE_MS, run, chars });
        this.keptChars += chars;
    }
    kept(askId, now = Date.now()) {
        const hit = this.answers.get(askId);
        if (!hit)
            return null;
        if (hit.expiresAt <= now) {
            this.drop(askId);
            return null;
        }
        return hit.run;
    }
    keptSize() {
        return { answers: this.answers.size, chars: this.keptChars };
    }
    drop(askId) {
        const hit = this.answers.get(askId);
        if (!hit)
            return;
        this.answers.delete(askId);
        this.keptChars -= hit.chars;
    }
    prune(now) {
        for (const [id, v] of this.answers)
            if (v.expiresAt <= now)
                this.drop(id);
    }
    markOffline(now = Date.now()) {
        this.offlineUntil = now + ai_report_constants_1.AI_OFFLINE_TTL_MS;
    }
    isMarkedOffline(now = Date.now()) {
        return now < this.offlineUntil;
    }
    async probe(run, now = Date.now()) {
        if (this.probeResult && now - this.probeResult.at < ai_report_constants_1.AI_STATUS_PROBE_TTL_MS) {
            return this.probeResult.code;
        }
        if (!this.probePending) {
            this.probePending = run()
                .then((code) => {
                this.probeResult = { at: Date.now(), code };
                return code;
            })
                .finally(() => {
                this.probePending = null;
            });
        }
        return this.probePending;
    }
    onModuleDestroy() {
        for (const controller of this.running.values())
            controller.abort();
        this.running.clear();
        this.answers.clear();
        this.keptChars = 0;
    }
};
exports.AiAskRegistry = AiAskRegistry;
exports.AiAskRegistry = AiAskRegistry = __decorate([
    (0, common_1.Injectable)()
], AiAskRegistry);
//# sourceMappingURL=ai-ask.registry.js.map