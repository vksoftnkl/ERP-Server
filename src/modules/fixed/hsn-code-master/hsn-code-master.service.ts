import { Injectable } from '@nestjs/common';
import { HsnMaster, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { GetHsnCodeMasterQueryDto } from './dto/get-hsn-code-master-query.dto';
import { HsnCodeMasterGetMeta, HsnCodeMasterPayload } from './types/hsn-code-master-api.types';
import { HsnCodeMasterErrorCode } from './types/hsn-code-master-error-codes';
import {
  DEFAULT_ACTOR,
  throwBadRequest,
  throwConflict,
  throwNotFound,
} from 'src/common/utils/module-shared.utils';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { SaveHsnCodeMasterDto } from './dto/save-hsn-code-master.dto';

type HsnCodeRecord = Pick<
  HsnMaster,
  | 'hsnId'
  | 'hsnCode'
  | 'hsnName'
  | 'hsnDescription'
  | 'hsnIsService'
  | 'hsnUqc'
  | 'hsnIsActive'
  | 'hsnRateOfTax'
>;

/**
 * The id of a code added here: its length, then the code (9971 -> 400009971). Two branches that add the
 * same code offline make the same row, and the shipped list (ids from 1 up) is never met.
 */
export function hsnIdOfCode(code: string): number {
  return code.length * 100_000_000 + Number(code);
}

@Injectable()
export class HsnCodeMasterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly ctx: RequestContextService,
  ) {}

  /**
   * A new code, or the description / switch of an existing one. The list is shared by every
   * company and nothing is deleted. The table has no created / modified columns: the audit log says who.
   */
  async save(dto: SaveHsnCodeMasterDto): Promise<HsnCodeMasterPayload> {
    const code = dto.hsnCode.trim();
    const name = dto.hsnName.replace(/\s+/g, ' ').trim();
    if (!name)
      throwBadRequest('Give the code a description.', [
        {
          field: 'hsnName',
          message: 'Give the code a description.',
          code: HsnCodeMasterErrorCode.NAME_REQUIRED,
        },
      ]);
    const actor = this.ctx.getUserId() ?? DEFAULT_ACTOR;

    return this.prisma.$transaction(async (tx) => {
      let before: HsnMaster | null = null;
      let after: HsnMaster;
      if (dto.hsnId) {
        before = await tx.hsnMaster.findUnique({ where: { hsnId: dto.hsnId } });
        if (!before) {
          const message = `HSN code not found for hsnId ${dto.hsnId}`;
          throwNotFound(message, 'hsnId', message, HsnCodeMasterErrorCode.NOT_FOUND);
        }
        if (before.hsnCode !== code) {
          const message = `The code ${before.hsnCode} cannot be changed. Add ${code} as a new code.`;
          throwBadRequest(message, [
            { field: 'hsnCode', message, code: HsnCodeMasterErrorCode.CODE_LOCKED },
          ]);
        }
        after = await tx.hsnMaster.update({
          where: { hsnId: dto.hsnId },
          data: {
            hsnName: name,
            ...(dto.hsnDescription !== undefined ? { hsnDescription: dto.hsnDescription } : {}),
            ...(dto.hsnIsActive !== undefined ? { hsnIsActive: dto.hsnIsActive } : {}),
          },
        });
      } else {
        if (!/^(\d{4}|\d{6}|\d{8})$/.test(code)) {
          const message = 'An HSN / SAC code is 4, 6 or 8 digits.';
          throwBadRequest(message, [
            { field: 'hsnCode', message, code: HsnCodeMasterErrorCode.CODE_INVALID },
          ]);
        }
        const hsnId = hsnIdOfCode(code);
        const taken = await tx.hsnMaster.findFirst({
          where: { OR: [{ hsnCode: code }, { hsnId }] },
        });
        if (taken) {
          const message = `HSN ${code} is in the list already${taken.hsnIsActive ? '' : ', switched off'}.`;
          throwConflict(message, [
            { field: 'hsnCode', message, code: HsnCodeMasterErrorCode.CODE_EXISTS },
          ]);
        }
        after = await tx.hsnMaster.create({
          data: {
            hsnId,
            hsnCode: code,
            hsnName: name,
            hsnDescription: dto.hsnDescription ?? null,
            hsnIsService: code.startsWith('99'),
            hsnIsActive: dto.hsnIsActive ?? true,
          },
        });
      }
      const payload = this.toPayload(after);
      await this.audit.logEntityChange(
        {
          action: before ? 'update' : 'New',
          tableName: 'hsn master',
          screenName: 'HSN Codes',
          screenType: 'master',
          pk: String(after.hsnId),
          displayName: `${after.hsnCode} ${after.hsnName}`,
          originalRecord: before ? this.toPayload(before) : null,
          modifiedRecord: payload,
          userId: actor,
          notes: before ? 'HSN code updated' : 'HSN code added',
        },
        tx,
      );
      return payload;
    });
  }

  async get(
    queryDto: GetHsnCodeMasterQueryDto,
  ): Promise<{ items: HsnCodeMasterPayload[]; meta: HsnCodeMasterGetMeta }> {
    const activeOnly = queryDto.activeOnly ?? true;
    const normalizedHsnCode = queryDto.hsnCode?.trim();

    const where: Prisma.HsnMasterWhereInput = {};
    if (queryDto.hsnId !== undefined) {
      where.hsnId = queryDto.hsnId;
    }
    if (normalizedHsnCode) {
      where.hsnCode = {
        equals: normalizedHsnCode,
        mode: 'insensitive',
      };
    }
    if (activeOnly) {
      where.hsnIsActive = true;
    }

    const records = await this.prisma.hsnMaster.findMany({
      where,
      orderBy: [{ hsnCode: 'asc' }, { hsnId: 'asc' }],
      select: {
        hsnId: true,
        hsnCode: true,
        hsnName: true,
        hsnDescription: true,
        hsnIsService: true,
        hsnUqc: true,
        hsnIsActive: true,
        hsnRateOfTax: true,
      },
    });

    if ((queryDto.hsnId !== undefined || normalizedHsnCode) && records.length === 0) {
      const message = `HSN code not found for filters hsnId=${queryDto.hsnId ?? 'NA'}, hsnCode=${normalizedHsnCode ?? 'NA'}`;
      throwNotFound(
        message,
        queryDto.hsnId !== undefined ? 'hsnId' : 'hsnCode',
        message,
        HsnCodeMasterErrorCode.NOT_FOUND,
      );
    }

    const items = records.map((record) => this.toPayload(record));

    return {
      items,
      meta: {
        hsnId: queryDto.hsnId,
        hsnCode: normalizedHsnCode,
        activeOnly,
        count: items.length,
      },
    };
  }

  private toPayload(record: HsnCodeRecord): HsnCodeMasterPayload {
    return {
      hsnId: record.hsnId,
      hsnCode: record.hsnCode,
      hsnName: record.hsnName,
      hsnDescription: record.hsnDescription,
      hsnIsService: record.hsnIsService,
      hsnUqc: record.hsnUqc,
      hsnIsActive: record.hsnIsActive,
      hsnRateOfTax: Number(record.hsnRateOfTax),
    };
  }
}
