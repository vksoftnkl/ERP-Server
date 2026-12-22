"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GRIDS_HIDING_USERS_BY_ROLE = void 0;
exports.hiddenUsersScope = hiddenUsersScope;
exports.GRIDS_HIDING_USERS_BY_ROLE = new Map([[62n, 'usr_id']]);
function hiddenUsersScope(idColumn, hiddenTypes) {
    const column = `"${idColumn.replace(/"/g, '""')}"`;
    const types = hiddenTypes.map((type) => `'${type.replace(/'/g, "''")}'`).join(', ');
    return (`${column}::text NOT IN (SELECT su.usr_id::text FROM public.user_master su ` +
        `WHERE su.usr_type IN (${types}))`);
}
//# sourceMappingURL=grid-row-scopes.js.map