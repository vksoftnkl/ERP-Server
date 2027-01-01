import { Injectable, Logger } from '@nestjs/common';
import { SALES_ERROR_CODES } from './types/posting.types';
import { throwSalesLocked } from './sales.errors';

/**
 * The seam to the GST module (`../gst/HANDOVER_endpoints.md`).
 *
 * Everything a sales verb needs from it goes through HERE, and every call is
 * HONEST about what it did: a cancel that needs a number cancelled first is
 * refused with `GST_CANCEL_FIRST`, never faked by flipping `gde_status` on a
 * portal that was never told. Sending comes with phase 3 of the e-invoice plan.
 */
export interface IrnCancelRequest {
  gdrId: string;
  accYear: string;
  companyId: string;
  reason: string;
}

@Injectable()
export class GstGatewayService {
  private readonly logger = new Logger(GstGatewayService.name);

  /** True once a real gateway is wired; the sales verbs branch on it. */
  readonly configured = false;

  /**
   * A document's own cancel never cancels a number: the portal takes the e-way
   * bill before the e-invoice, and a portal call inside our transaction could not
   * be undone (plan-einvoice-ewaybill-2026-12-31 E6). So the document refuses
   * while a number is alive, and the numbers are cancelled first.
   */
  cancelIrn(req: IrnCancelRequest): Promise<{ cancelledOn: string }> {
    this.refuse(req, 'e-invoice', 'posting.irn');
  }

  cancelEwb(req: IrnCancelRequest): Promise<{ cancelledOn: string }> {
    this.refuse(req, 'e-way bill', 'posting.ewb');
  }

  private refuse(req: IrnCancelRequest, what: string, field: string): never {
    this.logger.warn(`Cancel refused: the ${what} of register ${req.gdrId} is alive`);
    throwSalesLocked(
      `This document has a live ${what} — cancel the e-way bill and the e-invoice first, then the document`,
      SALES_ERROR_CODES.GST_CANCEL_FIRST,
      field,
    );
  }

  /**
   * After a commit. A no-op that logs until the sending worker exists (phase 3,
   * which wakes here): DocRegisterService already wrote the PENDING rows, so the
   * document is in the list E-invoice and E-way Bills and nothing is lost.
   */
  enqueueAfterPost(doc: { gdrId: string | null; einvoice: boolean; ewaybill: boolean }): void {
    if (!doc.gdrId || (!doc.einvoice && !doc.ewaybill)) {
      return;
    }
    this.logger.log(
      `GST generation pending for register ${doc.gdrId} (e-invoice ${doc.einvoice}, e-way bill ${doc.ewaybill}); no gateway configured`,
    );
  }
}
