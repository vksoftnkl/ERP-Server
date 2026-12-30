import { Catch } from '@nestjs/common';
import { MasterImportExceptionFilter } from 'src/common/master-import/import-exception.filter';
import { ITEM_IMPORT_RIGHT_PREFIX } from './types/item-import-error-codes';

/**
 * The house filter for /item-import (the engine's, as Supplier Import's). Multer cuts a body over
 * 6 MB with a 413 before the service sees it; that goes out as the same 422
 * ITEM_IMPORT_FILE_TOO_BIG the service gives a 5–6 MB file.
 */
@Catch()
export class ItemImportExceptionFilter extends MasterImportExceptionFilter {
  constructor() {
    super(
      ITEM_IMPORT_RIGHT_PREFIX,
      /\b(item_[a-z_]+|u[123]_[a-z_]+|ro_[a-z]+|default_unit|big_unit|companyId|branchId|accYear|fileHash|rows|yesRows|approvedGroups|approvedBrands|sheet|problems)\b/,
    );
  }
}
