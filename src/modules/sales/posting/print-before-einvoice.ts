import type { Prisma } from '@prisma/client';
import type { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import type { GstDocStatus, PostingBlock, PrintNow } from './types/posting.types';

/** COMPANY, TEXT ASK | ALLOW | STOP: a bill that waits for its e-invoice. Not installed = ASK. */
const PRINT_BEFORE_EINVOICE_KEY = 'sales.print_before_einvoice';

const WAITING: readonly GstDocStatus[] = ['PENDING', 'FAILED', 'REJECTED', 'IN_FILE', 'GENERATED'];

const GST_STATUSES: readonly GstDocStatus[] = [
  'NA',
  'PENDING',
  'GENERATED',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
  'REJECTED',
  'IN_FILE',
  'LEFT_OUT',
];

/** The database spells it CANCELED (GdeStatus / GdwStatus); this API says CANCELLED, as for every document. */
export function gstStatus(v: string | null): GstDocStatus {
  const stored = (v ?? 'NA').toUpperCase();
  const u = stored === 'CANCELED' ? 'CANCELLED' : stored;
  return (GST_STATUSES as readonly string[]).includes(u) ? (u as GstDocStatus) : 'NA';
}

export interface EinvoiceRow {
  gde_status: string | null;
  gde_environment: string | null;
  gde_irn: string | null;
}

/** LIVE = made on the real portal, with its number. */
export function einvoiceState(row: EinvoiceRow): Pick<PostingBlock['irn'], 'status' | 'live'> {
  const status = gstStatus(row.gde_status);
  return {
    status,
    live: status === 'GENERATED' && row.gde_environment === 'PRODUCTION' && !!row.gde_irn?.trim(),
  };
}

/**
 * A posted bill that needs an e-invoice and has no LIVE number yet: what the shop's setting says, for the
 * print and for WhatsApp. One that will never get a number (left out, or cancelled on the portal) prints
 * as it is.
 */
export async function printBeforeEinvoice(
  settings: Pick<AppSettingValueService, 'resolveEffective'>,
  scope: { companyId: string; branchId: string },
  irn: Pick<PostingBlock['irn'], 'status' | 'live'>,
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
): Promise<PrintNow> {
  if (irn.live || !WAITING.includes(irn.status)) {
    return 'PRINT';
  }
  const effective = await settings.resolveEffective(
    { companyId: scope.companyId, branchId: scope.branchId },
    client,
  );
  const choice = effective.find((i) => i.asdKey === PRINT_BEFORE_EINVOICE_KEY)?.value;
  return choice === 'ALLOW' ? 'PRINT' : choice === 'STOP' ? 'STOP' : 'ASK';
}
