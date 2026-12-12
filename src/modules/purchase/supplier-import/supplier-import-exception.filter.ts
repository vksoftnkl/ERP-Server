import { Catch } from '@nestjs/common';
import { MasterImportExceptionFilter } from 'src/common/master-import/import-exception.filter';
import { SUPPLIER_IMPORT_RIGHT_PREFIX } from './types/supplier-import-error-codes';

/**
 * The house filter for /supplier-import (the engine's, plan rev 1 §5.1). Multer cuts a body over
 * 6 MB with a 413 before the service sees it; that goes out as the same 422
 * SUPPLIER_IMPORT_FILE_TOO_BIG the service gives a 5–6 MB file.
 */
@Catch()
export class SupplierImportExceptionFilter extends MasterImportExceptionFilter {
  constructor() {
    super(
      SUPPLIER_IMPORT_RIGHT_PREFIX,
      /\b(sup[A-Za-z0-9]+|lba[A-Za-z]+|companyId|branchId|fileHash|rows|yesRows|sheet|nameTaken|problems)\b/,
    );
  }
}
