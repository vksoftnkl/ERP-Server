import { ArgumentsHost, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import {
  buildErrorResponse,
  ModuleExceptionFilter,
  type ModuleErrorDetail,
  type ModuleErrorResponse,
} from '../utils/module-shared.utils';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — the house filter of a master import's routes, moved
 * out of customer-import-exception.filter.ts unchanged. Multer cuts a body over 6 MB with a 413
 * before the service sees it; that goes out as the same 422 `<prefix>_FILE_TOO_BIG` the service
 * gives a 5–6 MB file, so the screen has one box for "too big". A subclass is `@Catch()` with
 * its code prefix and the field pattern of its DTO keys.
 */
export abstract class MasterImportExceptionFilter extends ModuleExceptionFilter<
  ModuleErrorDetail,
  ModuleErrorResponse<ModuleErrorDetail>
> {
  protected constructor(
    private readonly codePrefix: string,
    fieldNamePattern: RegExp,
  ) {
    super(fieldNamePattern);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof PayloadTooLargeException) {
      const message = 'The file is over 6 MB; the limit is 5 MB';
      super.catch(
        new UnprocessableEntityException(
          buildErrorResponse('Import file refused', [
            {
              field: 'file',
              code: `${this.codePrefix}_FILE_TOO_BIG`,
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
