"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FY_ID_NAMESPACE = void 0;
exports.uuidV5 = uuidV5;
exports.fiscalYearId = fiscalYearId;
const node_crypto_1 = require("node:crypto");
exports.FY_ID_NAMESPACE = '15ab83ad-87e6-43f5-81bb-c0958c808fa5';
function uuidV5(name, namespace = exports.FY_ID_NAMESPACE) {
    const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
    if (ns.length !== 16) {
        throw new Error(`Not a UUID namespace: ${namespace}`);
    }
    const bytes = (0, node_crypto_1.createHash)('sha1').update(ns).update(Buffer.from(name, 'utf8')).digest().subarray(0, 16);
    bytes[6] = (bytes[6] & 0x0f) | 0x50;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function fiscalYearId(companyId, yearName) {
    return uuidV5(`${companyId.toLowerCase()}:${yearName}`);
}
//# sourceMappingURL=fy-id.js.map