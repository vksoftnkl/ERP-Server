"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.breather = breather;
exports.runSteps = runSteps;
exports.runStepsAsync = runStepsAsync;
function breather(ms = 20) {
    let since = performance.now();
    return async () => {
        if (performance.now() - since < ms)
            return;
        await new Promise((resolve) => setImmediate(resolve));
        since = performance.now();
    };
}
function runSteps(steps) {
    for (;;) {
        const s = steps.next();
        if (s.done)
            return s.value;
    }
}
async function runStepsAsync(steps, breathe = breather()) {
    for (;;) {
        const s = steps.next();
        if (s.done)
            return s.value;
        await breathe();
    }
}
//# sourceMappingURL=bill-read.yield.js.map