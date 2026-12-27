import { Injectable } from '@nestjs/common';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { throwConflict, throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { SaveStockConversionDto } from '../../modules/stocks/stock-conversion/dto/save-stock-conversion.dto';
import { againstAverage, StockCleaningService } from '../../modules/stocks/stock-conversion/stock-cleaning.service';
import { ScvErrorCode, SHOP_OUTWARD_LINE } from '../../modules/stocks/stock-conversion/stock-conversion.constants';
import type { ScvDocument } from '../../modules/stocks/stock-conversion/stock-conversion.present';
import { D } from '../../modules/stocks/stock-conversion/stock-conversion.rules';
import { StockConversionService } from '../../modules/stocks/stock-conversion/stock-conversion.service';
import { mobileMakeScope } from '../cleaning/mobile-make-scope';
import { MobileErrorCode } from '../common/mobile-error-codes';
import { mobileEntryTime, requireMobileLogin } from '../common/mobile-scope';
import type { MobileShopInwardSaveDto } from './dto/mobile-shop-inward.dto';

export interface MobileShopInwardSaved {
  clientUuid: string;
  refno: string;
  status: string;
  birds: number;
  kg: number;
  kgPerBird: number;
  /** Birds x the kg a bird of the item they leave; diffKg = kg - averageKg. Shown only, never posted. Null without a receipt. */
  averageKg: number | null;
  diffKg: number | null;
}

type InwardError = ModuleErrorDetail & { params?: Record<string, string> };

const TAKER_MISSING = { title: 'Employee not found', message: "Who took the birds is not in this shop's staff list. Pick who took them." };

/** What an inward needs of a request; the Test average sends the same. from / to = the pair, store and cutting, for an OUTWARD too. */
export interface InwardEntry {
  type?: 'INWARD' | 'OUTWARD';
  clientUuid: string;
  fromItemId: string;
  toItemId: string;
  godownId: string;
  empId: string;
  birds: number;
  kg: number;
  notes?: string | null;
  confirmKgPerCount: boolean;
}

/**
 * The shop app's Shop inward (meat shop step 8b): birds from the store item (LIVE BROILER) into the cutting item (BROILER
 * CUTTING), another name for the same birds; as an OUTWARD, back again. It IS a Stock Conversion (Make, menu 43) with birds and
 * the kg on the scale; the rules of such a Make are the conversion's (StockConversionWorker.inward), the phone's scope is the
 * cleaning's.
 */
@Injectable()
export class MobileShopInwardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly cleaning: StockCleaningService,
    private readonly conversion: StockConversionService,
  ) {}

  async save(dto: MobileShopInwardSaveDto): Promise<MobileShopInwardSaved> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    // before every other check, as a cleaning: a resend after a lost answer is never refused
    const posted = await this.conversion.postedMake(dto.clientUuid, dto.companyId, dto.branchId);
    if (posted) return answer(dto, posted);
    const { device, branchId, accYear } = await mobileMakeScope(this.prisma, this.conversion, userId, dto, TAKER_MISSING);
    const missing: ModuleErrorDetail[] = [
      ...(dto.birds ? [] : [{ field: 'birds', code: ScvErrorCode.COUNT_REQUIRED, message: 'Enter the number of birds.' }]),
      ...(dto.kg ? [] : [{ field: 'kg', code: ScvErrorCode.INWARD_KG_REQUIRED, message: 'Enter the weight on the scale.' }]),
    ];
    if (missing.length) throwUnprocessable<ModuleErrorDetail>('This shop inward cannot be saved', missing);
    const entry: InwardEntry = { ...dto, empId: dto.empId!, birds: dto.birds!, kg: dto.kg!, confirmKgPerCount: dto.confirmKgPerCount === true };
    const body = await this.body(entry, { accYear, companyId: dto.companyId, branchId, deviceId: device.devId, docDate: dto.docDate });
    const { document } = await this.conversion.save(body, { phone: true, docTime: mobileEntryTime(dto) });
    return answer(dto, document);
  }

  /** The Make of an inward or outward. Both items must be live birds now, the cutting one made from the store one. */
  async body(
    e: InwardEntry,
    scope: { accYear: string; companyId: string; branchId: string; deviceId: string; docDate: string },
    field = 'toItemId',
  ): Promise<SaveStockConversionDto & { header: { newScvId: string } }> {
    const made = await this.cleaning.madeFrom(e.toItemId, e.fromItemId);
    if (!made?.madeIsLive || !made.counted || made.recipeLineNo === null) {
      const params = { item: made?.itemName ?? 'This item', input: made?.inputName ?? 'this bird' };
      throwUnprocessable<InwardError>('Not a shop inward', [
        {
          field,
          code: ScvErrorCode.INWARD_NOT_LIVE_ITEMS,
          message: `Both items must be live birds, and the second made from the first: ${params.item} from ${params.input}. Ask the office to check the item cards.`,
          params,
        },
      ]);
    }
    const outward = e.type === 'OUTWARD';
    const [madeItemId, inputItemId] = outward ? [e.fromItemId, e.toItemId] : [e.toItemId, e.fromItemId];
    return {
      header: {
        ...scope,
        newScvId: e.clientUuid,
        mode: 'MAKE',
        toGodownId: e.godownId,
        packedByEmpId: e.empId,
        remarks: e.notes ?? null,
        post: true,
        confirmKgPerCount: e.confirmKgPerCount,
      },
      items: [{ lineNo: 1, itemId: madeItemId, qty: e.kg, choices: [{ recipeLineNo: outward ? SHOP_OUTWARD_LINE : made.recipeLineNo, inputItemId }] }],
      inputs: [{ inputItemId, fromGodownId: e.godownId, count: e.birds, actualUsed: e.kg }],
    };
  }
}

/** The same answer for the save that posted it and for every resend. */
function answer(dto: MobileShopInwardSaveDto, document: ScvDocument): MobileShopInwardSaved {
  const [madeItemId, inputItemId] = dto.type === 'OUTWARD' ? [dto.fromItemId, dto.toItemId] : [dto.toItemId, dto.fromItemId];
  const made = document.items.find((i) => i.itemId === madeItemId);
  const input = document.inputs.find((i) => i.inputItemId === inputItemId);
  if (!made || !input?.count) {
    throwConflict<ModuleErrorDetail>('Id used twice', [
      { field: 'clientUuid', code: MobileErrorCode.CLIENT_UUID_REUSED, message: `The id ${dto.clientUuid} is already used, not by this shop inward (${document.header.refno}).` },
    ]);
  }
  const kg = D(made.qty);
  return {
    clientUuid: dto.clientUuid,
    refno: document.header.refno ?? '',
    status: document.header.status ?? 'DRAFT',
    birds: input.count,
    kg: made.qty,
    kgPerBird: kg.dividedBy(input.count).toDecimalPlaces(3).toNumber(),
    ...againstAverage(input.count, kg, input.perCount === null ? null : D(input.perCount)),
  };
}
