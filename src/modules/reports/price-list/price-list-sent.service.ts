import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { istIso } from '../../txn-date/business-day';
import { isStopped, stoppedNumbers } from '../../whatsapp/wa-consent';
import { normalisePhone, normalisedOrNull } from '../../whatsapp/wa-phone';
import type {
  PriceListSendCustomersQueryDto,
  PriceListSentGetDto,
  PriceListSentQueryDto,
  PriceListSentRecordDto,
} from './dto/price-list-sent.dto';
import {
  PRICE_LIST_ERROR,
  assertPriceListRight,
  assertPriceListView,
  refuse400,
  refuse404,
  refuse422,
} from './price-list.errors';
import { PRICE_LIST_GRID, assertGridScope, runPriceListGrid, type GridPage } from './price-list-grids';
import { GREETING_MAX, MESSAGE_MAX, istText } from './price-list.rules';
import { PriceListService, levelsTextOf } from './price-list.service';

/**
 * Price List — the Sent log (decision 13) and the Send popup's customers
 * (grid 240). Append only: one row per customer (or typed number) per send,
 * the choices / levels / units / paper / Tamil / row count copied from the
 * caller's own run on the server; the client sends the number, language,
 * pages, file name and the texts as sent.
 */
@Injectable()
export class PriceListSentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly grids: ConfiguredGridSqlService,
    private readonly priceList: PriceListService,
  ) {}

  /**
   * Grid 240 — the company's active customers with their WhatsApp number,
   * language and STOP. The numbers are for senders only (review 15-12 S2):
   * VIEW, then POST ("Send").
   */
  async customers(q: PriceListSendCustomersQueryDto): Promise<GridPage> {
    const rights = await this.assertView();
    assertPriceListRight(rights, 'post', 'send the price list on WhatsApp');
    const companyId = q.companyId.toLowerCase();
    await assertGridScope(this.prisma, companyId, q.branchId?.toLowerCase() ?? null);
    const page = await runPriceListGrid(
      this.grids,
      PRICE_LIST_GRID.SEND_CUSTOMERS,
      {
        icompany_id: companyId,
        icustomer_id: q.customerId?.toLowerCase() ?? '',
        igroup_id: q.groupId?.toLowerCase() ?? '',
        iarea_id: q.areaId?.toLowerCase() ?? '',
      },
      { page: q.page, limit: q.limit, search: q.search, sortBy: 'name', sortDir: 'asc', defaultLimit: 200 },
    );
    // The grid knows the date on the ledger only; the number itself may have typed STOP too.
    const phoneOf = (item: Record<string, unknown>) => normalisedOrNull(item.number as string | null);
    const stopped = await stoppedNumbers(this.prisma, companyId, page.items.map(phoneOf));
    const items = page.items.map((item) => {
      const since = stopped.get(phoneOf(item) ?? '');
      return since && !item.stopped_on_text ? { ...item, stopped_on_text: istText(istIso(since)) } : item;
    });
    return { ...page, items };
  }

  /** Grid 238 — the Sent tab, newest first. */
  async list(q: PriceListSentQueryDto): Promise<GridPage> {
    await this.assertView();
    const companyId = q.companyId.toLowerCase();
    await assertGridScope(this.prisma, companyId, q.branchId?.toLowerCase() ?? null);
    return runPriceListGrid(
      this.grids,
      PRICE_LIST_GRID.SENT,
      {
        icompany_id: companyId,
        ibranch_id: q.branchId?.toLowerCase() ?? '',
        ifrom_date: q.from ?? '',
        ito_date: q.to ?? '',
        icustomer_id: q.customerId?.toLowerCase() ?? '',
        iway: q.way ?? '',
      },
      { page: q.page, limit: q.limit, sortBy: 'sent_on', sortDir: 'desc', defaultLimit: 200 },
    );
  }

  async get(q: PriceListSentGetDto) {
    await this.assertView();
    const row = await this.prisma.priceListSent.findUnique({ where: { plsId: q.sentId.toLowerCase() } });
    if (!row) refuse404(PRICE_LIST_ERROR.SENT_NOT_FOUND, 'sentId', 'This sent list is not in the log.');
    return {
      sentId: row.plsId,
      customerId: row.plsCustomerId,
      asOn: row.plsAsOn.toISOString().slice(0, 10),
      choices: row.plsChoices as Record<string, unknown>,
    };
  }

  /**
   * One Sent row: POST on 317, the caller's own live run (410 otherwise). A
   * live, active customer of the company; a run made FOR a customer (their own
   * rates, "For <name>") records only for that customer (422
   * SENT_OTHER_CUSTOMER) — the others get the general list (review 15-12 S1).
   */
  async record(dto: PriceListSentRecordDto): Promise<{ sentId: string; sentOnText: string }> {
    const rights = await this.assertView();
    assertPriceListRight(rights, 'post', 'send the price list on WhatsApp');
    const run = this.priceList.liveRun(dto.runId);
    const phone = normalisePhone(dto.number);
    if (!phone.ok) {
      refuse400(PRICE_LIST_ERROR.SENT_NUMBER_INVALID, 'number', 'This is not a mobile number WhatsApp can open.');
    }
    const greeting = dto.greeting === undefined ? run.choices.greeting : (dto.greeting?.trim() || null);
    const message = dto.message === undefined ? run.choices.message : (dto.message?.trim() || null);
    if ((greeting?.length ?? 0) > GREETING_MAX || (message?.length ?? 0) > MESSAGE_MAX) {
      refuse422(
        PRICE_LIST_ERROR.TEXT_TOO_LONG,
        (greeting?.length ?? 0) > GREETING_MAX ? 'greeting' : 'message',
        'The greeting can have 200 letters and the message 400.',
      );
    }
    const customerId = dto.customerId ? dto.customerId.toLowerCase() : null;
    if (customerId) {
      const [cus] = await this.prisma.$queryRaw<{ ok: boolean }[]>`
        SELECT (c.cus_is_deleted = false AND c.cus_is_active = true
                AND (c.cus_company_id IS NULL OR c.cus_company_id = ${run.companyId}::uuid)) AS ok
          FROM sales.customers c
         WHERE c.cus_id = ${customerId}::uuid`;
      if (!cus?.ok) {
        refuse422(PRICE_LIST_ERROR.CUSTOMER_NOT_FOUND, 'customerId', 'This customer is not in this company\'s list.');
      }
    }
    if (await isStopped(this.prisma, run.companyId, phone.phone, customerId)) {
      refuse422(PRICE_LIST_ERROR.SENT_STOPPED, 'number', 'This customer or number asked for no WhatsApp messages.');
    }
    const runCustomer = run.head.customer;
    if (runCustomer && runCustomer.id.toLowerCase() !== customerId) {
      refuse422(
        PRICE_LIST_ERROR.SENT_OTHER_CUSTOMER,
        'customerId',
        `This list carries ${runCustomer.name}'s own rates. Send the general list to others.`,
        { params: { customer: runCustomer.name } },
      );
    }
    const c = run.choices;
    const sentOn = new Date();
    const lang = dto.lang ?? (customerId && run.head.customer?.id === customerId ? run.head.customer.lang : 'en');
    const saved = await this.prisma.priceListSent.create({
      data: {
        plsCompanyId: c.companyId,
        plsBranchId: c.branchId,
        plsDeviceId: this.requestContext.getDeviceId() ?? dto.deviceId?.toLowerCase() ?? null,
        plsUserId: this.requestContext.getUserId() ?? '',
        plsCustomerId: customerId,
        plsNumber: phone.phone,
        plsWay: 'CHAT',
        plsLang: lang,
        plsAsOn: new Date(`${c.asOn}T00:00:00Z`),
        plsLevels: levelsTextOf(run).slice(0, 120),
        plsUnits: c.units,
        plsPaper: c.paper,
        plsTamil: run.head.tamil,
        plsSameList: dto.sameList ?? false,
        plsTemplateId: dto.templateId?.toLowerCase() ?? c.templateId,
        plsTemplateName: dto.templateName?.trim() || null,
        plsGreeting: greeting,
        plsMessage: message,
        plsText: dto.text ?? null,
        plsChoices: c as unknown as Prisma.InputJsonValue,
        plsRowCount: run.rows.length,
        plsPageCount: dto.pageCount ?? null,
        plsFileName: dto.fileName?.trim() || null,
        plsSentOn: sentOn,
      },
    });
    const ist = new Date(saved.plsSentOn.getTime() + 330 * 60_000).toISOString();
    return { sentId: saved.plsId, sentOnText: istText(ist.slice(0, 19)) };
  }

  private assertView() {
    return assertPriceListView(this.prisma, this.requestContext.getUserId());
  }
}
