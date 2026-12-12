import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UploadedFile,
  UseFilters,
  UseInterceptors,
  Version,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MulterModuleOptions } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { API_VERSION } from 'src/common/constants/api-version';
import { DataChangeService } from 'src/common/data-changes/data-change.service';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { IMPORT_MULTER_MAX_BYTES } from 'src/common/master-import/import-file.reader';
import type { ImportUpload } from 'src/common/master-import/import-types';
import { SupplierImportExceptionFilter } from './supplier-import-exception.filter';
import {
  SupplierImportService,
  XLSX_CONTENT_TYPE,
  type ImportFileBytes,
} from './supplier-import.service';
import {
  SupplierImportCheckDto,
  SupplierImportProblemFileDto,
  SupplierImportRunDto,
  SupplierImportTemplateDto,
} from './dto/supplier-import.dto';
import type { SupplierImportCheckPayload, SupplierImportRunPayload } from './types/supplier-import-api.types';

/**
 * One file part. Review S2: multer reads a part's file name as latin1 unless told otherwise, so
 * a Tamil file name reached History, the loyalty reference and fileName garbled.
 */
const IMPORT_UPLOAD: MulterModuleOptions = {
  limits: { fileSize: IMPORT_MULTER_MAX_BYTES, files: 1 },
  defParamCharset: 'utf8',
};
/** Review N2: the problems JSON of 2,000 rows can pass multer's 1 MiB text-field default. */
const PROBLEM_FILE_UPLOAD: MulterModuleOptions = {
  ...IMPORT_UPLOAD,
  limits: { ...IMPORT_UPLOAD.limits, fieldSize: 4 * 1024 * 1024 },
};

interface Envelope<T> {
  success: true;
  message: string;
  data: T;
}

const FILE_REFUSALS =
  'Refusals: 400 SUPPLIER_IMPORT_FILE_MISSING; 422 SUPPLIER_IMPORT_FILE_TOO_BIG / _FILE_TYPE / ' +
  '_FILE_UNREADABLE / _CSV_NOT_UTF8 / _SHEET_NOT_FOUND / _NO_NAME_COLUMN / _HEADER_TWICE / _TOO_MANY_ROWS; ' +
  '403 AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.';

/**
 * Supplier Import (menu 314), plan rev 1 §4. Stateless: every call sends the file again.
 * Template / check / problem-file need View on menu 314; import needs Create (menu 22's rights
 * are not read).
 */
@ApiTags('Supplier Import')
@ApiBearerAuth('access-token')
@UseFilters(SupplierImportExceptionFilter)
@Controller('supplier-import')
export class SupplierImportController {
  constructor(
    private readonly supplierImportService: SupplierImportService,
    private readonly dataChangeService: DataChangeService,
  ) {}

  @Post('template')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'The .xlsx template for this company / branch. Menu 314 VIEW',
    description:
      'Sheets "Suppliers" (header only, the Supplier card\'s visible fields in card order, the bank account, ' +
      'the Regional block last), "How to fill" and "Lists" (supplier groups, states, GST types, purchase types, ' +
      'MSME categories / activities, Yes / No). ' +
      '403 SUPPLIER_IMPORT_RIGHT_VIEW / AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.',
  })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: 'The workbook bytes (attachment supplier-import-template.xlsx).' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  async template(
    @Body() dto: SupplierImportTemplateDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.send(response, await this.supplierImportService.template(dto));
  }

  @Post('check')
  @Version(API_VERSION)
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', IMPORT_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SupplierImportCheckDto })
  @ApiOperation({
    summary: 'Check every row of the file; nothing is saved. Menu 314 VIEW',
    description:
      'data: { fileName, fileHash, sheet, sheets[], nameTaken, columns[{key, header, required, inFile, frozen, kind}], ' +
      'notes[problem], defaults[{key, header, value, display, source}], counts{all, ready, warning, duplicate, ' +
      'error, renamed, looksSame}, rows[{rowNo, status, ticked, values{}, filled{}, marks{}, problems[], ' +
      'nameInFile?}] }. nameTaken = SKIP | CITY | MOBILE (else 400 VALIDATION_IS_IN). Bank columns are keyed ' +
      'lbaBankName, lbaAccountNo, lbaIfscCode, lbaAccountHolder, lbaBranchName, lbaUpiId. ' +
      'A problem is {severity, code, field, column, params?, title, line, todo}. ' +
      `${FILE_REFUSALS} 422 SUPPLIER_IMPORT_NO_ROWS; 403 SUPPLIER_IMPORT_RIGHT_VIEW.`,
  })
  @ApiOkResponse({ description: 'The check answer (plan §4.2).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async check(
    @Body() dto: SupplierImportCheckDto,
    @UploadedFile() file?: ImportUpload,
  ): Promise<Envelope<SupplierImportCheckPayload>> {
    const data = await this.supplierImportService.check(dto, file);
    return {
      success: true,
      message: `${data.counts.all} row(s) checked: ${data.counts.ready} ready, ${data.counts.warning} warning, ${data.counts.duplicate} duplicate, ${data.counts.error} error`,
      data,
    };
  }

  @Post('import')
  @Version(API_VERSION)
  @UseInterceptors(FileInterceptor('file', IMPORT_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SupplierImportRunDto })
  @ApiOperation({
    summary: 'Import one batch of checked rows, each through the Supplier save. Menu 314 CREATE',
    description:
      'data: { fileName, counts{sent, added, notAdded}, results[{rowNo, status ADDED|NOT_ADDED, supId?, supName?, ' +
      'nameInFile?, problems?[]}] }. Each row is its own save (a new ledger every time, never a link); History ' +
      'reads "Imported from <file>, row N". A name taken since the check is PURCHASE_SUPPLIER_NAME_EXISTS ' +
      '(offer=no words). ' +
      `${FILE_REFUSALS} 400 SUPPLIER_IMPORT_ROWS_MISSING / _BATCH_TOO_BIG; 409 SUPPLIER_IMPORT_FILE_CHANGED; ` +
      '403 SUPPLIER_IMPORT_RIGHT_CREATE.',
  })
  @ApiCreatedResponse({ description: 'The import answer (plan §4.3).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async run(
    @Body() dto: SupplierImportRunDto,
    @Req() request: { user?: { sid?: string | null } },
    @UploadedFile() file?: ImportUpload,
  ): Promise<Envelope<SupplierImportRunPayload>> {
    const data = await this.supplierImportService.run(dto, file);
    // Open supplier lists re-read (the interceptor announces only `supplier-import`).
    if (data.counts.added > 0) {
      this.dataChangeService.publish({
        resource: 'suppliers',
        method: 'POST',
        at: Date.now(),
        originSessionId: request.user?.sid ?? null,
      });
    }
    return {
      success: true,
      message: `${data.counts.added} of ${data.counts.sent} row(s) added`,
      data,
    };
  }

  @Post('problem-file')
  @Version(API_VERSION)
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', PROBLEM_FILE_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SupplierImportProblemFileDto })
  @ApiOperation({
    summary: 'The rows not imported as an .xlsx, with "Problem" and "Row" in front. Menu 314 VIEW',
    description:
      `${FILE_REFUSALS} 400 SUPPLIER_IMPORT_PROBLEMS_INVALID; 409 SUPPLIER_IMPORT_FILE_CHANGED; ` +
      '403 SUPPLIER_IMPORT_RIGHT_VIEW.',
  })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: 'The workbook bytes (attachment <file>-problems.xlsx).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async problemFile(
    @Body() dto: SupplierImportProblemFileDto,
    @Res({ passthrough: true }) response: Response,
    @UploadedFile() file?: ImportUpload,
  ): Promise<void> {
    this.send(response, await this.supplierImportService.problemFile(dto, file));
  }

  private send(response: Response, file: ImportFileBytes): void {
    const safe = file.fileName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 120) || 'suppliers.xlsx';
    response.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    response.setHeader('Content-Length', String(file.bytes.length));
    response.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
    // Built from today's masters and this client's settings: never cached.
    response.setHeader('Cache-Control', 'no-store');
    response.end(file.bytes);
  }
}
