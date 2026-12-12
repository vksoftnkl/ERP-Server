import { Catch } from '@nestjs/common';
import { MasterImportExceptionFilter } from 'src/common/master-import/import-exception.filter';
import { CUSTOMER_IMPORT_RIGHT_PREFIX } from './types/customer-import-error-codes';

/**
 * The house filter for /customer-import (the engine's, Supplier Import plan rev 1 §5.0). Multer
 * cuts a body over 6 MB with a 413 before the service sees it; that goes out as the same 422
 * CUSTOMER_IMPORT_FILE_TOO_BIG the service gives a 5–6 MB file, so the screen has one box for
 * "too big".
 */
@Catch()
export class CustomerImportExceptionFilter extends MasterImportExceptionFilter {
  constructor() {
    super(
      CUSTOMER_IMPORT_RIGHT_PREFIX,
      /\b(cus[A-Za-z0-9]+|companyId|branchId|fileHash|rows|yesRows|sheet|nameTaken|problems)\b/,
    );
  }
}
