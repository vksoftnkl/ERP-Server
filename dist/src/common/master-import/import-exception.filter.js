"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MasterImportExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../utils/module-shared.utils");
class MasterImportExceptionFilter extends module_shared_utils_1.ModuleExceptionFilter {
    codePrefix;
    constructor(codePrefix, fieldNamePattern) {
        super(fieldNamePattern);
        this.codePrefix = codePrefix;
    }
    catch(exception, host) {
        if (exception instanceof common_1.PayloadTooLargeException) {
            const message = 'The file is over 6 MB; the limit is 5 MB';
            super.catch(new common_1.UnprocessableEntityException((0, module_shared_utils_1.buildErrorResponse)('Import file refused', [
                {
                    field: 'file',
                    code: `${this.codePrefix}_FILE_TOO_BIG`,
                    message,
                    params: { sizeMb: 'over 6' },
                },
            ])), host);
            return;
        }
        super.catch(exception, host);
    }
}
exports.MasterImportExceptionFilter = MasterImportExceptionFilter;
//# sourceMappingURL=import-exception.filter.js.map