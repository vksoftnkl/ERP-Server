"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PARTY_GST_ADDRESS_KEYS = void 0;
exports.gstAddressGaps = gstAddressGaps;
const party_gst_type_1 = require("./party-gst-type");
exports.PARTY_GST_ADDRESS_KEYS = ['addr1', 'city', 'district', 'pin'];
const NEEDS_ADDRESS = new Set(['REGULAR', 'COMPOSITION', 'SEZ']);
function gstAddressGaps(gstType, address) {
    const type = (0, party_gst_type_1.normalizePartyGstType)(gstType);
    if (type === null || type === 'INVALID' || !NEEDS_ADDRESS.has(type)) {
        return [];
    }
    return exports.PARTY_GST_ADDRESS_KEYS.filter((key) => (address[key] ?? '').trim() === '');
}
//# sourceMappingURL=party-gst-address.js.map