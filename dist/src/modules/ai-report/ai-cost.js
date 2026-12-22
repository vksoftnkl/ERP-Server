"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZERO_COST = exports.AI_PRICES = void 0;
exports.priceFor = priceFor;
exports.costOf = costOf;
const client_1 = require("@prisma/client");
const row = (input, output, cacheRead) => ({
    input: String(input),
    output: String(output),
    cacheRead: String(cacheRead ?? input / 10),
    cacheWrite: String(input * 1.25),
    cacheWrite1h: String(input * 2),
});
exports.AI_PRICES = [
    ['claude-fable-5-2', row(8, 40, 0.2)],
    ['claude-mythos-5-2', row(8, 40, 0.2)],
    ['claude-fable-5-1', row(10, 50)],
    ['claude-mythos-5-1', row(10, 50)],
    ['claude-fable-5', row(10, 50)],
    ['claude-opus-5-5', row(4, 20, 0.2)],
    ['claude-opus-5', row(5, 25)],
    ['claude-opus-4-8', row(5, 25)],
    ['claude-opus-4-7', row(5, 25)],
    ['claude-opus-4-6', row(5, 25)],
    ['claude-sonnet-5-5', row(2, 10, 0.1)],
    ['claude-sonnet-5', row(2, 10)],
    ['claude-sonnet-4-6', row(3, 15)],
    ['claude-haiku-5-5', row(0.1, 0.5)],
    ['claude-haiku-4-5', row(1, 5)],
];
const DEAREST = row(10, 50);
function priceFor(model) {
    const m = (model ?? '').toLowerCase();
    const hit = [...exports.AI_PRICES]
        .sort((a, b) => b[0].length - a[0].length)
        .find(([prefix]) => m === prefix || m.startsWith(`${prefix}-`) || m.startsWith(`${prefix}@`));
    return hit ? { price: hit[1], known: true } : { price: DEAREST, known: false };
}
const MILLION = new client_1.Prisma.Decimal(1_000_000);
const n = (v) => typeof v === 'number' && Number.isFinite(v) ? v : 0;
function attemptCost(u, fallbackModel) {
    const { price, known } = priceFor(u.model ?? fallbackModel);
    const write = n(u.cache_creation_input_tokens);
    const split5m = n(u.cache_creation?.ephemeral_5m_input_tokens);
    const split1h = n(u.cache_creation?.ephemeral_1h_input_tokens);
    const hasSplit = split5m + split1h > 0;
    const w5m = hasSplit ? split5m : write;
    const w1h = hasSplit ? split1h : 0;
    const cost = new client_1.Prisma.Decimal(n(u.input_tokens))
        .mul(price.input)
        .plus(new client_1.Prisma.Decimal(n(u.output_tokens)).mul(price.output))
        .plus(new client_1.Prisma.Decimal(n(u.cache_read_input_tokens)).mul(price.cacheRead))
        .plus(new client_1.Prisma.Decimal(w5m).mul(price.cacheWrite))
        .plus(new client_1.Prisma.Decimal(w1h).mul(price.cacheWrite1h))
        .div(MILLION);
    return { cost, known };
}
function costOf(top, iterations, requestModel) {
    const attempts = iterations && iterations.length > 0 ? iterations : [top];
    let costUsd = new client_1.Prisma.Decimal(0);
    let priceKnown = true;
    const t = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    for (const a of attempts) {
        const { cost, known } = attemptCost(a, requestModel);
        costUsd = costUsd.plus(cost);
        priceKnown &&= known;
        t.inputTokens += n(a.input_tokens);
        t.outputTokens += n(a.output_tokens);
        t.cacheReadTokens += n(a.cache_read_input_tokens);
        t.cacheWriteTokens += n(a.cache_creation_input_tokens);
    }
    return {
        costUsd: costUsd.toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_UP),
        ...t,
        fallbackUsed: attempts.some((a) => a.type === 'fallback_message'),
        priceKnown,
    };
}
exports.ZERO_COST = {
    costUsd: new client_1.Prisma.Decimal(0),
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    fallbackUsed: false,
    priceKnown: true,
};
//# sourceMappingURL=ai-cost.js.map