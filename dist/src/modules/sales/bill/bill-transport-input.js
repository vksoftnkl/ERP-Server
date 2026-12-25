"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.flatTransportOf = flatTransportOf;
function flatTransportOf(dto) {
    return {
        direction: 'OUTWARD',
        from: {
            godownId: dto.sbDispatchGodownId ?? null,
            branchId: dto.sbDispatchBranchId ?? null,
        },
        to: {
            addrId: dto.sbShipAddrId ?? null,
            name: dto.sbShipName ?? null,
            addr: dto.sbShipAddr ?? null,
            place: dto.sbShipPlace ?? null,
            pin: dto.sbShipPin ?? null,
            phone: dto.sbShipPhone ?? null,
            stcd: dto.sbShipStcd ?? null,
            gstin: dto.sbShipGstin ?? null,
        },
        mode: dto.sbTransportMode ?? null,
        transporterId: dto.sbTransporterId ?? null,
        transporterName: dto.sbTransporterName ?? null,
        transporterGstin: dto.sbTransporterGstin ?? null,
        lrNo: dto.sbLrNo ?? null,
        lrDate: dto.sbLrDate ?? null,
        distanceKm: dto.sbDistanceKm ?? null,
    };
}
//# sourceMappingURL=bill-transport-input.js.map