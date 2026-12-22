"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IGNORED_HEADERS = void 0;
exports.headerKey = headerKey;
exports.headerFullKey = headerFullKey;
exports.matchHeaders = matchHeaders;
exports.gridColumnsOf = gridColumnsOf;
exports.takenHeaderKeys = takenHeaderKeys;
exports.regionalHeader = regionalHeader;
exports.IGNORED_HEADERS = ['problem', 'row'];
function headerKey(text) {
    return (text ?? '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\*/g, ' ')
        .replace(/[_\s]+/g, ' ')
        .trim()
        .toLowerCase();
}
function headerFullKey(text) {
    return (text ?? '')
        .replace(/\*/g, ' ')
        .replace(/[_\s]+/g, ' ')
        .replace(/\s*\(\s*/g, ' (')
        .replace(/\s*\)/g, ')')
        .trim()
        .toLowerCase();
}
function matchHeaders(fileHeaders, specs) {
    const full = new Map();
    const stripped = new Map();
    for (const spec of specs) {
        for (const name of [spec.header, spec.key, ...spec.aliases]) {
            const fullKey = headerFullKey(name);
            if (fullKey && !full.has(fullKey)) {
                full.set(fullKey, spec);
            }
            const key = headerKey(name);
            if (key) {
                const had = stripped.get(key);
                stripped.set(key, had === undefined || had === spec ? spec : null);
            }
        }
    }
    const lookup = {
        get: (header) => full.get(headerFullKey(header)) ?? stripped.get(headerKey(header)) ?? undefined,
    };
    const byIndex = new Map();
    const found = new Set();
    const unknown = [];
    const hidden = [];
    let twice = null;
    fileHeaders.forEach((header, index) => {
        const key = headerKey(header);
        if (!key || exports.IGNORED_HEADERS.includes(key)) {
            return;
        }
        const spec = lookup.get(header);
        if (!spec) {
            unknown.push(header.trim());
            return;
        }
        if (found.has(spec.key)) {
            twice ??= header.trim();
            return;
        }
        found.add(spec.key);
        if (spec.hidden) {
            hidden.push(header.trim());
            return;
        }
        byIndex.set(index, spec);
    });
    return { byIndex, found, twice, unknown, hidden };
}
function gridColumnsOf(specs, inFile, lead, nameKey) {
    const visible = specs.filter((spec) => !spec.hidden);
    const first = lead
        .map((key) => visible.find((spec) => spec.key === key))
        .filter((spec) => spec !== undefined);
    const rest = visible.filter((spec) => !lead.includes(spec.key));
    return [...first, ...rest].map((spec) => ({
        key: spec.key,
        header: spec.header,
        required: spec.required,
        inFile: inFile.has(spec.key),
        frozen: spec.key === nameKey,
        kind: spec.kind,
    }));
}
function takenHeaderKeys(specs) {
    const taken = new Set();
    for (const spec of specs) {
        for (const name of [spec.header, spec.key, ...spec.aliases]) {
            taken.add(`F:${headerFullKey(name)}`);
            taken.add(`S:${headerKey(name)}`);
        }
    }
    return taken;
}
function regionalHeader(label, taken) {
    const clashes = taken.has(`F:${headerFullKey(label)}`) || taken.has(`S:${headerKey(label)}`);
    return clashes && !/^regional\b/i.test(label) ? `Regional ${label}` : label;
}
//# sourceMappingURL=import-columns.js.map