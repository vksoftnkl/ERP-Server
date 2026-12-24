import { Body, Controller, Get, Post, Query, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { PurchaseInvoiceService } from './purchase-invoice.service';
import { CancelPurchaseInvoiceDto, GetPurchaseInvoiceQueryDto, GrnLinesQueryDto, PostPurchaseInvoiceDto, PurchaseInvoiceHoldDto, PurchaseItemPriceRowsQueryDto, PurchaseSettingsQueryDto, SavePurchaseInvoiceDto } from './dto/save-purchase-invoice.dto';

/** Menu 24 — Purchase Entry. One right per route (code prefix PUR). plan-purchase-backend.md B6. */
export const PURCHASE_INVOICE_MENU_ID = 24;

@ApiTags('Purchase — Invoice')
@ApiBearerAuth()
@Controller('purchase/invoices')
export class PurchaseInvoiceController {
  constructor(
    private readonly service: PurchaseInvoiceService,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Save a purchase invoice draft; header.post = true saves and posts in one transaction (stock in, books, bill-wise, shortage).',
    description: 'Txn date rule (P2-2): 422 with every date refusal in errors[] { field, code, message, params, rule? } on EVERY save, the draft included (owner PE-A12), before anything else — field header.docDate: TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR (rule BOOKS_BEGIN), TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT, TXN_DATE_BEYOND_USER_DAYS, TXN_CLOCK_BEHIND_LAST_ENTRY, TXN_DATE_BEFORE_SOURCE (params date, sourceLabel GRN, sourceRef, sourceDate: dated before the latest GRN its lines bill; a bill from a PO only is not judged); TXN_PARTY_DATE_AFTER_DOC on header.supplierInvDate / header.goodsReceivedOn / header.ewbDate / header.transport.lrDate / lines.{i}.allocs.{k}.mfgDate (direct lines; header.transport omitted on a re-save = the stored LR date). A party date may be the IST calendar day between midnight and the cut-off on a bill dated the business day. A re-saved draft is locked and judged under its stored company / branch. Batch B (22-12): header.receivedById (an employee, else 422 PUR_RECEIVED_BY_NOT_FOUND; omitted on a re-save = kept, null = cleared); a post of a bill of 0.00 = 422 PUR_BILL_NO_VALUE on lines (a draft lists it in refusals[]); every save writes ONE revision, the whole bill before and after, in its own transaction (audit screen header.auditScreenId, record = piId).' })
  async save(@Body() dto: SavePurchaseInvoiceDto) {
    await this.right(dto.header.piId ? 'edit' : 'create', 'save a purchase invoice');
    if (dto.header.post) await this.right('post', 'post a purchase invoice');
    if (dto.header.post && dto.header.overrideWarnings) await this.right('override', 'post a purchase invoice past its warnings');
    const data = await this.service.save(dto);
    const base = dto.header.post ? `Purchase ${data.header.piRefno} posted` : `Purchase ${data.header.piRefno} saved as draft`;
    return { success: true, message: data.warnings.length ? `${base} — ${data.warnings.map((w) => w.message).join(' ')}` : base, data };
  }

  @Post('validate')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The server calculation of a bill (lines, charges, ITC, short, landed cost, net payable) — nothing is written. Also the WARN / REFUSE strip (warnings[], refusals[]: code, level, lineNo, field, message, needsRight), the per-line check{} and the derived header (bill from, place of supply, reverse charge, agent, due dates).',
    description: 'Txn date rule (P2-2): the date refusals of a save are listed in refusals[] (level REFUSE, field, params, rule?), never thrown — the codes and fields of /save; first, after PUR_DOC_OTHER_BRANCH (owner 16-12 A: header.piId naming a bill stored in another company / branch; field request, lineNo null, params doc, branch — the save refuses it 409). Batch B: header.approxProfit { saleValue, cost, amount, pct (null at cost 0), linesWithoutSellA }; per line cessPct / cessPerUnit (what the calculation used) and srcQty / srcRate (the GRN / PO line\'s qty and rate in the line\'s unit, null on a direct line).' })
  async validate(@Body() dto: SavePurchaseInvoiceDto) {
    await this.right('view', 'calculate a purchase invoice');
    return { success: true, message: 'Purchase invoice calculated', data: await this.service.preview(dto) };
  }

  @Post('post')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Post a saved draft. overrideWarnings (Override right on menu 24) posts past the WARN items that need it — PUR_RATE_ABOVE_PO: no payment hold — and logs it (WARN_OVERRIDE).',
    description: 'Txn date rule (P2-2): the STORED draft is locked (FOR UPDATE) and judged as a new document — its doc date (header.docDate codes of /save), its GRNs (TXN_DATE_BEFORE_SOURCE) and its stored supplier invoice / goods received / e-way bill / LR / mfg dates (TXN_PARTY_DATE_AFTER_DOC) — one 422 before anything.' })
  async post(@Body() dto: PostPurchaseInvoiceDto) {
    await this.right('post', 'post a purchase invoice');
    if (dto.overrideWarnings) await this.right('override', 'post a purchase invoice past its warnings');
    const data = await this.service.post(dto.piId, dto.accYear, { override: !!dto.overrideWarnings, reason: dto.overrideReason ?? null, billRead: dto.billRead });
    return { success: true, message: `Purchase ${data.header.piRefno} posted`, data };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'A purchase invoice: header (receivedById / receivedByName, auditScreenId = where its revisions are, approxProfit), printed lines with their allocation rows, charges.' })
  async get(@Query() q: GetPurchaseInvoiceQueryDto) {
    await this.right('view', 'open a purchase invoice');
    return { success: true, message: 'Purchase invoice fetched', data: await this.service.get(q.piId, q.accYear) };
  }

  @Post('hold')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Put a posted bill on payment hold (Edit right), or release it (Override right — "Release payment hold"). Payment refuses a held bill unless the payer has that right.' })
  async hold(@Body() dto: PurchaseInvoiceHoldDto) {
    if (dto.hold) await this.right('edit', 'put a bill on payment hold');
    else await this.right('override', 'release a payment hold');
    const data = await this.service.setHold(dto);
    return { success: true, message: `Purchase ${data.header.piRefno} ${dto.hold ? 'put on payment hold' : 'released for payment'}`, data };
  }

  @Get('settings')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The purchase.* settings in force for a branch (App Settings, module PURCHASE): invoice amount / duplicate checks, price update, …' })
  async settings(@Query() q: PurchaseSettingsQueryDto) {
    await this.right('view', 'read the purchase settings');
    return { success: true, message: 'Purchase settings', data: await this.service.settings(q.companyId, q.branchId) };
  }

  @Get('item-price-rows')
  @Version(API_VERSION)
  @ApiOperation({ summary: "PI item card prices (plan 2026-12-21 §5.1): the item card rows a bill line starts from — the bought unit's row (this branch / all branches / → this branch, as the post would write) and one row for each unit that follows it — with Rule, R.Off, cost, prices, MRP / MIN as they stand, the item's sales tax, the price levels and the step's settings.",
    description: 'Query: companyId, branchId, itemId, uomId (iuc_id), mrp? / salePrice? (the line\'s stock key), piId? + accYear? (a draft), docDate? (the bill\'s date for the later-bill test). Refusals: 404 PUR_ITEM_NOT_FOUND (field itemId), 400 PUR_UNIT_NOT_FOUND (field uomId), 403 PUR_RIGHT_VIEW. Reads only.' })
  async itemPriceRows(@Query() q: PurchaseItemPriceRowsQueryDto) {
    await this.right('view', 'read the item card prices of a purchase line');
    return { success: true, message: 'Item card prices', data: await this.service.itemPriceRows(q) };
  }

  @Get('grn-lines')
  @Version(API_VERSION)
  @ApiOperation({ summary: "A supplier's posted GRN lines at the branch not yet billed (R4) — what a bill from GRN picks. `blocked` says why a line cannot be billed yet. godownId / godownName and supervisorId / supervisorName are the GRN's." })
  async grnLines(@Query() q: GrnLinesQueryDto) {
    await this.right('view', 'list GRN lines to bill');
    return { success: true, message: 'GRN lines to bill', data: await this.service.grnLines(q) };
  }

  @Post('grn-lines')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The same answer as GET grn-lines, the query in a JSON body — for a long grnItemIds list (Pending GRNs Make bill → openFromGrnLines).',
                  description: 'Body: { companyId, branchId, supplierId, piId?, grnItemIds?: [gri_id, …] } (grnItemIds may also be a comma string). Rows as GET grn-lines.' })
  async grnLinesPost(@Body() q: GrnLinesQueryDto) {
    await this.right('view', 'list GRN lines to bill');
    return { success: true, message: 'GRN lines to bill', data: await this.service.grnLines(q) };
  }

  @Post('cancel')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Cancel a posted bill nothing has paid or adjusted: stock out, voucher reversed, bill-wise and shortage rows withdrawn.',
    description: 'Txn date rule (P2-2): reversed on its own date — 422 field header.docDate TXN_DATE_BOOKS_LOCKED rule CHANGE when that day is in locked books, VCH_YEAR_CLOSED when its year is not OPEN. No Change date right needed.' })
  async cancel(@Body() dto: CancelPurchaseInvoiceDto) {
    await this.right('cancel', 'cancel a purchase invoice');
    const data = await this.service.cancel(dto);
    return { success: true, message: `Purchase ${data.header.piRefno} cancelled`, data };
  }

  private async right(right: MenuRight, action: string) {
    await assertMenuRight(this.prisma, { userId: this.requestContext.getUserId(), menuId: PURCHASE_INVOICE_MENU_ID, right, codePrefix: 'PUR', action });
  }
}
