import { Catch } from '@nestjs/common';
import { ModuleExceptionFilter, type ModuleErrorDetail, type ModuleErrorResponse } from 'src/common/utils/module-shared.utils';

/** /bug-log/*: every refusal goes out coded, with its plain words (notes 119 / 120). */
@Catch()
export class BugLogExceptionFilter extends ModuleExceptionFilter<ModuleErrorDetail, ModuleErrorResponse> {
  constructor() {
    super(/\b(companyId|branchId|fromDate|toDate|kind|status|search|page|limit|note|id)\b/);
  }
}
