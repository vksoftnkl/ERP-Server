import { ArgumentsHost, BadRequestException, Catch, HttpException, PayloadTooLargeException } from '@nestjs/common';
import type { MulterModuleOptions } from '@nestjs/platform-express';
import { AllExceptionsFilter } from 'src/common/filters/all-exceptions.filter';
import { BR_PASTED_BYTES, BR_SHEET_LIMITS, PBS } from './bill-read.sheet-file';

/**
 * One file and the 8 texts of the form (2 more, so that an unknown one is refused by its name). A text has at most the 1 MB of the
 * copied rows. The file limit is one byte above ours, so that the service says "too big"; names are UTF-8 (a Tamil file name).
 */
export const BILL_SHEET_UPLOAD: MulterModuleOptions = { limits: { fileSize: BR_SHEET_LIMITS.bytes + 1, files: 1, fields: 10, parts: 11, fieldNameSize: 100, fieldSize: BR_PASTED_BYTES + 1 }, defParamCharset: 'utf8' };

/** What the upload cuts off before the route sees it goes out with our own code: a file or a pasted text that is too big. */
@Catch(PayloadTooLargeException, BadRequestException)
export class BillSheetUploadFilter extends AllExceptionsFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    const text = exception instanceof BadRequestException && /^Field value too long/.test(exception.message);
    if (!text && !(exception instanceof PayloadTooLargeException)) return super.catch(exception, host);
    const message = text ? 'The copied rows are more than 1 MB' : 'The file is larger than 5 MB';
    super.catch(new HttpException({ success: false, message, errors: [{ field: text ? 'pasted' : 'file', code: PBS.FILE_TOO_BIG, message }] }, 413), host);
  }
}
