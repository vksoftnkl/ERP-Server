import { ArgumentsHost } from '@nestjs/common';
import { ModuleExceptionFilter, type ModuleErrorDetail, type ModuleErrorResponse } from '../utils/module-shared.utils';
export declare abstract class MasterImportExceptionFilter extends ModuleExceptionFilter<ModuleErrorDetail, ModuleErrorResponse<ModuleErrorDetail>> {
    private readonly codePrefix;
    protected constructor(codePrefix: string, fieldNamePattern: RegExp);
    catch(exception: unknown, host: ArgumentsHost): void;
}
