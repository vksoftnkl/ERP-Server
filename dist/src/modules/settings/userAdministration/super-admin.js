"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.callerIsSuperAdmin = callerIsSuperAdmin;
exports.callerUserType = callerUserType;
exports.userTypesHiddenFrom = userTypesHiddenFrom;
const user_administration_enum_1 = require("./types/user-administration.enum");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function callerIsSuperAdmin(client, userId) {
    return (await callerUserType(client, userId)) === user_administration_enum_1.UserType.SUPER_ADMIN;
}
async function callerUserType(client, userId) {
    if (!userId || !UUID.test(userId)) {
        return null;
    }
    const user = await client.userMaster.findFirst({
        where: { usrId: userId, usrIsActive: true, usrIsDeleted: false },
        select: { usrType: true },
    });
    return user?.usrType ?? null;
}
function userTypesHiddenFrom(callerType) {
    if (callerType === user_administration_enum_1.UserType.SUPER_ADMIN) {
        return [];
    }
    if (callerType === user_administration_enum_1.UserType.ADMIN) {
        return [user_administration_enum_1.UserType.SUPER_ADMIN];
    }
    return [user_administration_enum_1.UserType.SUPER_ADMIN, user_administration_enum_1.UserType.ADMIN];
}
//# sourceMappingURL=super-admin.js.map