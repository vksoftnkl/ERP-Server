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
import { RequestTimeout } from 'src/common/decorators/request-timeout.decorator';
import { DataChangeService } from 'src/common/data-changes/data-change.service';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { IMPORT_MULTER_MAX_BYTES } from 'src/common/master-import/import-file.reader';
import type { ImportUpload } from 'src/common/master-import/import-types';
import { ItemImportExceptionFilter } from './item-import-exception.filter';
import { IMPORT_TX_MS } from './item-import.saver';
import { ItemImportService, XLSX_CONTENT_TYPE, type ImportFileBytes } from './item-import.service';
import {
  ItemImportCheckDto,
  ItemImportProblemFileDto,
  ItemImportRunDto,
  ItemImportTemplateDto,
} from './dto/item-import.dto';
import type { ItemImportCheckPayload, ItemImportRunPayload } from './types/item-import-api.types';

/** One file part; a Tamil file name stays UTF-8 (Supplier Import review S2). */
const IMPORT_UPLOAD: MulterModuleOptions = {
  limits: { fileSize: IMPORT_MULTER_MAX_BYTES, files: 1 },
  defParamCharset: 'utf8',
};
/** The problems (or approvals) JSON of 5,000 rows can pass multer's 1 MiB text-field default. */
const LONG_TEXT_UPLOAD: MulterModuleOptions = {
  ...IMPORT_UPLOAD,
  limits: { ...IMPORT_UPLOAD.limits, fieldSize: 8 * 1024 * 1024 },
};

interface Envelope<T> {
  success: true;
  message: string;
  data: T;
}

const FILE_REFUSALS =
  'Refusals: 400 ITEM_IMPORT_FILE_MISSING; 422 ITEM_IMPORT_FILE_TOO_BIG / _FILE_TYPE / _FILE_UNREADABLE / ' +
  '_CSV_NOT_UTF8 / _SHEET_NOT_FOUND / _NO_NAME_COLUMN / _HEADER_TWICE / _TOO_MANY_ROWS (5,000) / ' +
  '_OLD_TEMPLATE (rev 3: a file of the 14-12 template; params column, sheet; no sheets list: another sheet cannot mend it); ' +
  '403 AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.';

/**
 * Item Import (menu 316), plan rev 2 Phase A. Stateless: every call sends the file again.
 * Template / check / problem-file need View on menu 316; import needs Create (menu 29's rights are
 * not read). Each imported row is the Item card's own composite save,
 * all of them (and the approved new groups / brands) in one transaction.
 */
@ApiTags('Item Import')
@ApiBearerAuth('access-token')
@UseFilters(ItemImportExceptionFilter)
@Controller('item-import')
export class ItemImportController {
  constructor(
    private readonly itemImportService: ItemImportService,
    private readonly dataChangeService: DataChangeService,
  ) {}

  @Post('template')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'The .xlsx template for this company / branch. Menu 316 VIEW',
    description:
      'Sheets "Items" (rev 3: row 1 a band naming each block — ITEM, UNIT 1, UNIT 2, UNIT 3, MORE (optional); ' +
      'row 2 the column names; rows 1-2 and Item name frozen; units biggest first, the last filled = the base; ' +
      'MORE grouped and collapsed behind Excel\'s [+]; no data rows), "How to fill" (8 steps, then one line per ' +
      'column) and "Lists" (units, groups, brands, categories, sections, taxes, Tracked as, suppliers, this ' +
      'branch\'s godowns, label designs, Yes / No, reorder types, food types, ITC). ' +
      '403 ITEM_IMPORT_RIGHT_VIEW / AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.',
  })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: 'The workbook bytes (attachment item-import-template.xlsx).' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  async template(@Body() dto: ItemImportTemplateDto, @Res({ passthrough: true }) response: Response): Promise<void> {
    this.send(response, await this.itemImportService.template(dto));
  }

  @Post('check')
  @Version(API_VERSION)
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', IMPORT_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ItemImportCheckDto })
  @ApiOperation({
    summary: 'Check every row of the file; nothing is saved. Menu 316 VIEW',
    description:
      'data: { fileName, fileHash, sheet, sheets[], columns[{key, header, required, inFile, frozen, kind}], ' +
      'notes[problem], defaults[{key, header, value, display, source}], priceLevels[{slot, id, name, short}], ' +
      'counts{all, ready, warning, duplicate, error, renamed, looksSame}, rows[{rowNo, status, ticked, values{}, ' +
      'filled{}, marks{}, tips{}, problems[], needsYes}], newMasters[{kind GROUP|BRAND, key, name, itemCount, ' +
      'rowNos[], canApprove}] }. newMasters = the groups / brands of the importable rows that do not exist: a ' +
      'WARNING (ITEM_IMPORT_NEW_GROUP / _NEW_BRAND) on each row, created by the import when approved. needsYes = ' +
      'the row has another warning, to be sent in yesRows. Keys (rev 3): the item save\'s own (item_name_en …) and ' +
      'price_with_tax, cost_with_tax, u1_unit, u1_weight, u1_barcode, u2_unit, u2_count, u2_barcode, u2_weight, ' +
      'u3_unit, u3_count, u3_barcode, u3_weight, default_unit, big_unit, uN_cost, uN_price_<slot>, uN_mrp, uN_min, ' +
      'ro_godown, ro_min, ro_max, ro_level, ro_qty, ro_type (uN_barcode = a comma list). tips = column key → ' +
      'tooltip line(s) (a worked-out cost, a figure\'s other figure at the tax). filled = DEFAULT | GROUP | CATEGORY | CARD | ' +
      'RULE. A problem is {severity, code, field, column, params?, title, line, todo}. ' +
      `${FILE_REFUSALS} 422 ITEM_IMPORT_NO_ROWS; 403 ITEM_IMPORT_RIGHT_VIEW.`,
  })
  @ApiOkResponse({ description: 'The check answer (plan rev 1 §4.2).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async check(
    @Body() dto: ItemImportCheckDto,
    @UploadedFile() file?: ImportUpload,
  ): Promise<Envelope<ItemImportCheckPayload>> {
    const data = await this.itemImportService.check(dto, file);
    return {
      success: true,
      message: `${data.counts.all} row(s) checked: ${data.counts.ready} ready, ${data.counts.warning} warning, ${data.counts.duplicate} duplicate, ${data.counts.error} error`,
      data,
    };
  }

  @Post('import')
  @Version(API_VERSION)
  // The whole transaction, and the time to read the file and start it: a 408 would not stop the save.
  @RequestTimeout(IMPORT_TX_MS + 2 * 60_000)
  @UseInterceptors(FileInterceptor('file', LONG_TEXT_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ItemImportRunDto })
  @ApiOperation({
    summary: 'Import the checked rows and the approved new groups / brands, all or nothing. Menu 316 CREATE',
    description:
      'data: { fileName, counts{sent, added, notAdded}, created{groups[], brands[]}, results[{rowNo, status ' +
      'ADDED|NOT_ADDED, itemId?, itemName?, problems?[]}] }. Each row is checked again. Left out before saving: a ' +
      'row in error, a needsYes row not in yesRows (ITEM_IMPORT_NOT_CONFIRMED), a row whose new group / brand is ' +
      'not in approvedGroups / approvedBrands (ITEM_IMPORT_NOT_APPROVED). The rest is ONE transaction: the new ' +
      'masters they use, then each item as the card saves it (History "Imported from <file>, row N"). If one ' +
      'fails nothing is saved: that row has its own reason, the others ITEM_IMPORT_ROLLED_BACK. Runs for minutes ' +
      'on a large file (up to 17). ' +
      `${FILE_REFUSALS} 400 ITEM_IMPORT_ROWS_MISSING / _BATCH_TOO_BIG (5,000) / _APPROVALS_INVALID; ` +
      '409 ITEM_IMPORT_FILE_CHANGED / _BUSY; 422 ITEM_IMPORT_TOOK_TOO_LONG; 403 ITEM_IMPORT_RIGHT_CREATE / ' +
      '_GROUP_RIGHT_CREATE (menu 35) / _BRAND_RIGHT_CREATE (menu 36).',
  })
  @ApiCreatedResponse({ description: 'The import answer (plan rev 1 §4.3).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async run(
    @Body() dto: ItemImportRunDto,
    @Req() request: { user?: { sid?: string | null } },
    @UploadedFile() file?: ImportUpload,
  ): Promise<Envelope<ItemImportRunPayload>> {
    const data = await this.itemImportService.run(dto, file);
    // Open item lists re-read (the interceptor announces only `item-import`).
    const changed = [
      ...(data.counts.added > 0 ? ['items'] : []),
      ...(data.created.groups.length > 0 ? ['item-groups'] : []),
      ...(data.created.brands.length > 0 ? ['item-brands'] : []),
    ];
    for (const resource of changed) {
      this.dataChangeService.publish({
        resource,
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
  @UseInterceptors(FileInterceptor('file', LONG_TEXT_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ItemImportProblemFileDto })
  @ApiOperation({
    summary: 'The rows not imported as an .xlsx, with "Problem" and "Row" in front. Menu 316 VIEW',
    description:
      `${FILE_REFUSALS} 400 ITEM_IMPORT_PROBLEMS_INVALID; 409 ITEM_IMPORT_FILE_CHANGED; ` +
      '403 ITEM_IMPORT_RIGHT_VIEW.',
  })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: 'The workbook bytes (attachment <file>-problems.xlsx).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async problemFile(
    @Body() dto: ItemImportProblemFileDto,
    @Res({ passthrough: true }) response: Response,
    @UploadedFile() file?: ImportUpload,
  ): Promise<void> {
    this.send(response, await this.itemImportService.problemFile(dto, file));
  }

  private send(response: Response, file: ImportFileBytes): void {
    const safe = file.fileName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 120) || 'items.xlsx';
    response.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    response.setHeader('Content-Length', String(file.bytes.length));
    response.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
    // Built from today's masters and this client's settings: never cached.
    response.setHeader('Cache-Control', 'no-store');
    response.end(file.bytes);
  }
}
