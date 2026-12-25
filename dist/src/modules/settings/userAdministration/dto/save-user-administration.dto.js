"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ResetUserPasswordDto = exports.SaveUserAdministrationDto = exports.SaveUserMenuDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const user_administration_enum_1 = require("../types/user-administration.enum");
class SaveUserMenuDto {
    umMenuId;
    umCanView;
    umCanCreate;
    umCanEdit;
    umCanDelete;
    umCanPrint;
    umCanExport;
    umCanPost;
    umCanCancel;
    umCanAmend;
    umCanOverride;
    umCanRetender;
    umCanReadBill;
    umVisibility;
    umIsFavourite;
    umIsPinned;
    umSortOrder;
}
exports.SaveUserMenuDto = SaveUserMenuDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Menu ID (integer PK from menu_master)' }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SaveUserMenuDto.prototype, "umMenuId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanView", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanCreate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanEdit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanDelete", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanPrint", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanExport", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'May put the document into the books (/post). Transaction screens only.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanPost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'May take a POSTED document back out by reversal (/cancel).',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanCancel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'May restate a POSTED document in place (/amend) — unwind, re-apply, re-post.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanAmend", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'May pass a WARN-level guard: discount cap, credit limit, back-date, rate below minimum. ' +
            'The server re-checks this flag as well as the overrides[] the request names.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanOverride", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'May change how a POSTED bill was paid (/bills/retender). Separate from umCanAmend: the ' +
            'sale is not edited, only the tender — but it moves money between ledgers. Sales Entry only.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanRetender", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'May use Read bill (fill a Purchase Entry from a PDF or a picture). Purchase Entry only ' +
            '(menu_verbs READ_BILL). Unlike the other flags, OMITTED = keep the stored value: a desktop ' +
            'older than this right does not send it and must not clear it. Send false to revoke.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umCanReadBill", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umVisibility", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umIsFavourite", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserMenuDto.prototype, "umIsPinned", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0 }),
    (0, dtoDecorators_1.OptionalInteger)(0),
    __metadata("design:type", Number)
], SaveUserMenuDto.prototype, "umSortOrder", void 0);
class SaveUserAdministrationDto {
    usrId;
    usrCompanyId;
    usrBranchId;
    usrEmployeeId;
    usrLoginName;
    usrDisplayName;
    usrFullName;
    usrMobileNo;
    usrEmail;
    usrAvatarUrl;
    usrTimezone;
    usrLanguage;
    usrPassword;
    usrPin;
    usrMustChangePassword;
    usrType;
    usrEditDate;
    usrEditEntry;
    usrEditRate;
    usrMaxDiscPerc;
    usrBackDateDays;
    usrDesktopLogin;
    usrWebLogin;
    usrMobileLogin;
    usrIsActive;
    usrNotes;
    menus;
}
exports.SaveUserAdministrationDto = SaveUserAdministrationDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'When provided, request updates the existing user',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)('all'),
    __metadata("design:type", String)
], SaveUserAdministrationDto.prototype, "usrId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrCompanyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrBranchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'The employee this user is. Must be a live employee of the user’s company (or of none), and ' +
            'not linked to another active user (409).',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrEmployeeId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 50 }),
    (0, dtoDecorators_1.TrimmedString)(50),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], SaveUserAdministrationDto.prototype, "usrLoginName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 100, nullable: true }),
    (0, dtoDecorators_1.NullableString)(100),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrDisplayName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 150, nullable: true }),
    (0, dtoDecorators_1.NullableString)(150),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrFullName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 20, nullable: true }),
    (0, dtoDecorators_1.NullableString)(20),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrMobileNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 150, nullable: true }),
    (0, dtoDecorators_1.NullableEmail)(150),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrEmail", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 500, nullable: true }),
    (0, dtoDecorators_1.NullableString)(500),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrAvatarUrl", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 60, default: 'UTC' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], SaveUserAdministrationDto.prototype, "usrTimezone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 10, default: 'en' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(10),
    __metadata("design:type", String)
], SaveUserAdministrationDto.prototype, "usrLanguage", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Plain-text password, at least 4 characters (spaces at either end not counted; ' +
            '400 USER_PASSWORD_TOO_SHORT). Required on create; optional on update (omit to keep ' +
            'the existing one). On an update it is an administrator reset (review step 6, U8): the ' +
            'user must change it at the next login unless usrMustChangePassword: false is sent.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], SaveUserAdministrationDto.prototype, "usrPassword", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        example: '4321',
        description: 'Till PIN, 4 to 6 digits. "" (or null) clears it; omit the key to leave the stored PIN alone.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^(\d{4,6})?$/, { message: 'usrPin must be 4 to 6 digits, or "" to clear it' }),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrPin", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrMustChangePassword", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: user_administration_enum_1.UserType,
        enumName: 'UserType',
        nullable: true,
        description: 'User Role. A label only: it grants nothing by itself (menus come from user_menus, till ' +
            'approvals from till_approval_authority).',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => value === '' || value === undefined ? undefined : value === null ? null : value),
    (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined),
    (0, class_validator_1.IsEnum)(user_administration_enum_1.UserType),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrEditDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrEditEntry", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Screen label "Allow rate / discount change" (review step 6). Off: on a Sale Bill this ' +
            'user may not change a line rate from the one the item gives, nor give any discount. ' +
            'On: may, up to usrMaxDiscPerc.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrEditRate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        example: '12.50',
        description: 'Max discount % on a Sale Bill (each line, and the bill discount): 0 to 100, at most 2 ' +
            'decimals kept. null or "" = no limit. Omit the key to keep the stored value. ' +
            'A string or a number. 400 USER_MAX_DISC_INVALID otherwise.',
    }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrMaxDiscPerc", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 3,
        description: '"Back date days", read only with usrEditDate ("Change date"): at most this many days before ' +
            'today. A whole number 0 to 999 (a number or a digit string); null or "" = no day limit. Omit ' +
            'the key to keep the stored value. Saved as null whenever the tick is off. ' +
            '400 USER_BACK_DATE_DAYS_INVALID otherwise.',
    }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrBackDateDays", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrDesktopLogin", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrWebLogin", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrMobileLogin", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveUserAdministrationDto.prototype, "usrIsActive", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    (0, dtoDecorators_1.NullableString)(),
    __metadata("design:type", Object)
], SaveUserAdministrationDto.prototype, "usrNotes", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: SaveUserMenuDto,
        isArray: true,
        description: 'Full replacement set of menu permissions. Existing menus not in this list are soft-deleted.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => SaveUserMenuDto),
    __metadata("design:type", Array)
], SaveUserAdministrationDto.prototype, "menus", void 0);
class ResetUserPasswordDto {
    usrId;
    newPassword;
    generate;
}
exports.ResetUserPasswordDto = ResetUserPasswordDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The user whose password is reset' }),
    (0, class_validator_1.IsUUID)('all'),
    __metadata("design:type", String)
], ResetUserPasswordDto.prototype, "usrId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        description: 'The password the administrator typed: at least 4 characters, spaces at either end not ' +
            'counted (400 USER_PASSWORD_TOO_SHORT). Leave it out (or null / "") with generate: true.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", Object)
], ResetUserPasswordDto.prototype, "newPassword", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'true = the server makes a random 8-character password and answers it ONCE, in ' +
            'generatedPassword. Sent together with a newPassword: 400 USER_RESET_PASSWORD_CHOICE.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], ResetUserPasswordDto.prototype, "generate", void 0);
//# sourceMappingURL=save-user-administration.dto.js.map