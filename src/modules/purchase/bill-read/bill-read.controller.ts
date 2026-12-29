import { Body, Controller, HttpCode, Post, Res, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { API_VERSION } from 'src/common/constants/api-version';
import { assertMenuFeatureRight, assertMenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { PURCHASE_INVOICE_MENU_ID } from '../invoice/purchase-invoice.controller';
import { purRefuse } from '../common/purchase.errors';
import { assertWorkCompany } from './bill-read.company';
import { ParseBillDto } from './bill-read.dto';
import { writeBillExcel, XLSX_CONTENT_TYPE } from './bill-read.excel';
import { BillExcelDto } from './bill-read.excel.dto';
import { BillReadLearnRepository } from './bill-read.repository';
import { PurchaseBillReadService } from './bill-read.service';

/**
 * OCR "Read bill" of Purchase Entry (menu 24): parse reads a bill, excel makes a file of what was read. Both write nothing.
 * Asked in this order: the company is the one the login works in (403 AUTH_COMPANY_NOT_ALLOWED); Create on menu 24
 * (a read bill becomes a new entry); the "Read bill" right on menu 24 (um_can_read_bill, menu_verbs READ_BILL: ticked by
 * the admin, never implied); the company switch purchase.read_bill is ON (422 PUR_READ_BILL_OFF).
 */
export const PUR_READ_BILL_OFF = 'PUR_READ_BILL_OFF';
@ApiTags('Purchase — Read bill (OCR)')
@ApiBearerAuth()
@Controller('purchase/bill-read')
export class PurchaseBillReadController {
  constructor(private readonly service: PurchaseBillReadService, private readonly prisma: PrismaService, private readonly ctx: RequestContextService,
              private readonly learned: BillReadLearnRepository) {}

  @Post('parse') @Version(API_VERSION) @HttpCode(200)
  @ApiOperation({ summary: 'Read bill: the words of a supplier bill (PDF text or OCR, with their boxes) → supplier, header, item lines with our items, and checks. Writes nothing. Needs Create and Read bill on menu 24 and the setting purchase.read_bill ON.',
    description: 'data: { supplier { id, name, how GIVEN | GSTIN | NONE, gstinRead }, duplicate { piId, accYear, refno } | null, waitingGrns, '
      + 'header { billNo, billDate (yyyy-mm-dd), total, taxable, tax, roundOff, irn : Cell }, '
      + 'lines [ { lineNo, page, cells { name, code, barcode, hsn, qty, free, unit, mrp, rate, disc, gst, batch, expiry, amount : Cell }, match { itemId, itemName, uomId, taxId, how BARCODE | CODE | LEARNED | SIMILAR | NONE, candidates [ { itemId, itemName, score } ] } } ], '
      + 'charges [ { lineNo, page, name : Cell, amount : Cell, chargeId, chargeName, how TAUGHT | NAME | NONE, marked, pickName, drawn } ] (lines printed as charges, and lines a taught pick made charges: marked true; TAUGHT = the pick of layout.charges, else of the supplier\'s newest saved layout of either kind, names a purchase charge the bill can take; '
      + 'pickName = the name, exactly as stored in the picks, of the pick that names the row: the first pick of exactly its normalised name, its charge usable or not, else the pick whose name starts alike that won TAUGHT, else null; '
      + 'drawn true = the charge of a pick with a spot (a box drawn on the Teach round a charge printed outside the table): found by the pick\'s words on a row that is not a table line (below the table first), amount = the right-most figure after them, else in the box on the table\'s last page; never a table line\'s charge again, never a word of the Taxable / tax / Round off / Total rows; lineNo after the last table line, pickName = that pick\'s name, marked false; it counts in the checks\' arithmetic as a charge line does), '
      + 'chargePicks [ { name, chargeId, spot? { x, y, w, h }, item? true } ] (the picks in force for this reading: layout.charges when given, else those of the supplier\'s newest saved layout of either kind; [] = none or no supplier; there also when detectedLayout is null; item true = a row taught as an item: a table line of exactly its name stays among lines, never a charge), '
      + 'checks [ { code, level ERROR | LOOK, lineNo | null, cells [key], message, suggest? { cell, value } } ], layoutUsed { id, kind, version } | "GENERAL" | "GIVEN", detectedLayout Layout (its charges = the picks in force for this reading) | null, einvoice | null }. '
      + 'Cell = { value, raw, page, box { x, y, w, h } | null, conf, state OK | LOOK | ERROR }; money and quantities are plain numbers; expiry is yyyy-mm-dd, or yyyy-mm when the bill prints month and year only. '
      + 'A suggestion is never applied: a figure read without its decimal point ("434 97") keeps value null and the check offers 434.97 when qty x rate = amount proves it. A SIMILAR match is always LOOK; NONE keeps the printed name and no item. '
      + 'einvoice is the e-invoice QR as decoded (signatureVerified is always false: the signature is not checked). '
      + 'Refusals: 400 VALIDATION_* (VALIDATION_BILL_READ_PAGES / _LAYOUT name what is out of bounds), 403 AUTH_COMPANY_NOT_ALLOWED / PUR_RIGHT_CREATE / PUR_RIGHT_READ_BILL, 422 PUR_READ_BILL_OFF, 404 PUR_NOT_FOUND (branchId is not of companyId), 404 PUR_SUPPLIER_NOT_FOUND, 422 PUR_SUPPLIER_OTHER_COMPANY, 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE.' })
  async parse(@Body() dto: ParseBillDto) {
    await this.assertMayReadBill(dto.companyId);
    const data = await this.service.parse(dto);
    const look = data.checks.filter((c) => c.level === 'LOOK').length, errors = data.checks.filter((c) => c.level === 'ERROR').length;
    return { success: true, message: `Bill read: ${data.lines.length} line${data.lines.length === 1 ? '' : 's'}${errors ? `, ${errors} to correct` : ''}${look ? `, ${look} to look at` : ''}`, data };
  }

  @Post('excel') @Version(API_VERSION) @HttpCode(200)
  @ApiOperation({ summary: 'Save as Excel: a read bill as the screen shows it → an .xlsx of the bill (top part, lines, charges, sums as formulas, a check against the bill total). Writes nothing. Needs what parse needs.',
    description: 'A cell is coloured by its state: LOOK amber, ERROR red. Texts are cut at 300 characters, notes at 500. '
      + 'Refusals: 400 VALIDATION_* (VALIDATION_BILL_EXCEL names what is wrong with supplier, header, lines or charges, also no lines or more than 1,000), 403 AUTH_COMPANY_NOT_ALLOWED / PUR_RIGHT_CREATE / PUR_RIGHT_READ_BILL, 422 PUR_READ_BILL_OFF.' })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: 'The workbook bytes (attachment <supplier>-<bill no>.xlsx).' })
  async excel(@Body() dto: BillExcelDto, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.assertMayReadBill(dto.companyId);
    const file = await writeBillExcel(dto);
    response.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    response.setHeader('Content-Length', String(file.bytes.length));
    response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    response.setHeader('Cache-Control', 'no-store');
    response.end(file.bytes);
  }

  /** The four checks of the class comment, in that order. */
  private async assertMayReadBill(companyId: string): Promise<void> {
    assertWorkCompany(this.ctx, companyId);
    const userId = this.ctx.getUserId();
    await assertMenuRight(this.prisma, { userId, menuId: PURCHASE_INVOICE_MENU_ID, right: 'create', codePrefix: 'PUR', action: "read a supplier's bill into Purchase Entry" });
    await assertMenuFeatureRight(this.prisma, { userId, menuId: PURCHASE_INVOICE_MENU_ID, right: 'readBill', codePrefix: 'PUR', action: 'use Read bill' });
    // not defined (a database without the Read bill migration) = off, as the catalog default is
    if ((await this.learned.readBillEnabled(companyId)) !== true)
      purRefuse('Read bill is switched off for this company (Settings: Purchase, Entry, Read bill).', PUR_READ_BILL_OFF, 'companyId');
  }
}
