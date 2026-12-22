"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.godownNotInBranchRefusals = godownNotInBranchRefusals;
exports.billLineGodownRefusals = billLineGodownRefusals;
const sale_bill_error_codes_1 = require("./types/sale-bill-error-codes");
function godownNotInBranchRefusals(branchId, branchName, lines, godowns) {
    const refusals = [];
    const seen = new Set();
    for (const line of lines) {
        const godown = line.godownId ? godowns.get(line.godownId) : undefined;
        if (!godown || godown.gdlBranchId === branchId) {
            continue;
        }
        const key = `${line.lineNo}|${godown.gdlId}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        refusals.push({
            code: sale_bill_error_codes_1.SaleBillErrorCode.GODOWN_NOT_IN_BRANCH,
            message: `Line ${line.lineNo}: ${godown.gdlName} is not a godown of ${branchName}.`,
            field: 'sbiGodownId',
            line: line.lineNo,
            params: { godown: godown.gdlName, branch: branchName },
        });
    }
    return refusals;
}
async function billLineGodownRefusals(client, branchId, lines) {
    const ids = [...new Set(lines.map((l) => l.godownId).filter((g) => !!g))];
    if (ids.length === 0) {
        return [];
    }
    const rows = await client.godownLocation.findMany({
        where: { gdlId: { in: ids } },
        select: { gdlId: true, gdlName: true, gdlBranchId: true },
    });
    if (rows.every((r) => r.gdlBranchId === branchId)) {
        return [];
    }
    const branch = await client.branchMaster.findFirst({
        where: { brId: branchId },
        select: { brName: true },
    });
    return godownNotInBranchRefusals(branchId, branch?.brName ?? 'this branch', lines, new Map(rows.map((r) => [r.gdlId, r])));
}
//# sourceMappingURL=bill-line-godown.rule.js.map