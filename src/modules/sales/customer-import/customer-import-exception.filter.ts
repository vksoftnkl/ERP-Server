import {
  ArgumentsHost,
  Catch,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { buildErrorResponse } from 'src/common/utils/module-shared.utils';
import { SalesExceptionFilter } from 'src/common/utils/module-exception-filter.utils';
import type { ModuleErrorDetail, ModuleErrorResponse } from 'src/common/utils/module-shared.utils';
import { CustomerImportErrorCode } from './types/customer-import-error-codes';

/**
 * The house filter for /customer-import. Multer cuts a body over 6 MB with a 413 before the
 * service sees it; that goes out as the same 422 CUSTOMER_IMPORT_FILE_TOO_BIG the service gives
 * a 5–6 MB file, so the screen has one box for "too big".
 */
@Catch()
export class CustomerImportExceptionFilter extends SalesExceptionFilter<ModuleErrorDetail, ModuleErrorResponse<ModuleErrorDetail>> {
  constructor() {
    super(/\b(cus[A-Za-z0-9]+|companyId|branchId|fileHash|rows|yesRows|sheet|nameTaken|problems)\b/);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof PayloadTooLargeException) {
      const message = 'The file is over 6 MB; the limit is 5 MB';
      super.catch(
        new UnprocessableEntityException(
          buildErrorResponse('Import file refused', [
            {
              field: 'file',
              code: CustomerImportErrorCode.FILE_TOO_BIG,
              message,
              params: { sizeMb: 'over 6' },
            } as ModuleErrorDetail,
          ]),
        ),
        host,
      );
      return;
    }
    super.catch(exception, host);
  }
}
