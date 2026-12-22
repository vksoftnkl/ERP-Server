import { ArgumentsHost } from '@nestjs/common';
import { ModuleExceptionFilter, type ModuleErrorDetail, type ModuleErrorResponse } from "../../common/utils/module-shared.utils";
export declare class AiReportExceptionFilter extends ModuleExceptionFilter<ModuleErrorDetail, ModuleErrorResponse> {
    constructor();
    catch(exception: unknown, host: ArgumentsHost): void;
}
