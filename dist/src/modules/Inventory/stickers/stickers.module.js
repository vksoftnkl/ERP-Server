"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StickersModule = void 0;
const common_1 = require("@nestjs/common");
const print_render_module_1 = require("../../settings/print-render/print-render.module");
const print_template_assignment_module_1 = require("../../settings/print-template-assignment/print-template-assignment.module");
const sticker_doc_source_service_1 = require("./sticker-doc-source.service");
const sticker_exception_filter_1 = require("./sticker-exception.filter");
const sticker_jobs_service_1 = require("./sticker-jobs.service");
const sticker_lines_service_1 = require("./sticker-lines.service");
const stickers_controller_1 = require("./stickers.controller");
let StickersModule = class StickersModule {
};
exports.StickersModule = StickersModule;
exports.StickersModule = StickersModule = __decorate([
    (0, common_1.Module)({
        imports: [print_render_module_1.PrintRenderModule, print_template_assignment_module_1.PrintTemplateAssignmentModule],
        controllers: [stickers_controller_1.StickersController],
        providers: [
            sticker_lines_service_1.StickerLinesService,
            sticker_doc_source_service_1.StickerDocSourceService,
            sticker_jobs_service_1.StickerJobsService,
            sticker_exception_filter_1.StickerExceptionFilter,
        ],
        exports: [sticker_lines_service_1.StickerLinesService, sticker_doc_source_service_1.StickerDocSourceService, sticker_jobs_service_1.StickerJobsService],
    })
], StickersModule);
//# sourceMappingURL=stickers.module.js.map