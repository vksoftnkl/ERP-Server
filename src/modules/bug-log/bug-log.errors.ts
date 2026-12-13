import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { buildErrorResponse, type ModuleErrorDetail } from 'src/common/utils/module-shared.utils';

/**
 * Bug capture — the Bug Log's codes. Every one is a catalogue row (prisma/seed/Error_Messages.json
 * 2026-12-13.5). BUG_RIGHT_VIEW / _CREATE / _EDIT / _EXPORT come from assertMenuRight (prefix BUG).
 */
export const BUG_ERR = {
  /** 409: a run is already going on (params.runId / params.startedOn name it, so the screen can follow it). */
  RUN_BUSY: 'BUG_RUN_BUSY',
  /** 422: Mark fixed on a CHECK / CHECK_BROKEN row (those close by themselves on the next run). */
  CLOSE_NOT_ERROR: 'BUG_CLOSE_NOT_ERROR',
  /** 404: no such row / run (or another company's row). */
  NOT_FOUND: 'BUG_NOT_FOUND',
  /**
   * 422: Run checks now / Mark fixed where bug capture is off — a LIVE server, or one with no
   * SERVER_ROLE=SITE (owner 13-12). `role` LIVE / NONE picks the wording row (variant role=NONE).
   */
  LIVE_READ_ONLY: 'BUG_LIVE_READ_ONLY',
} as const;

export interface BugErrorDetail extends ModuleErrorDetail {
  params?: Record<string, string>;
  /** BUG_LIVE_READ_ONLY: LIVE or NONE (the wording variant). */
  role?: string;
}

export function throwBugRunBusy(runId: string, startedOn: Date): never {
  const message = `A check run is already going on (run ${runId}, started ${startedOn.toISOString()})`;
  throw new ConflictException(
    buildErrorResponse<BugErrorDetail>(message, [
      {
        field: 'run',
        code: BUG_ERR.RUN_BUSY,
        message,
        params: { runId, startedOn: startedOn.toISOString() },
      },
    ]),
  );
}

export function throwBugNotFound(field: string, what: string): never {
  const message = `${what} not found`;
  throw new NotFoundException(
    buildErrorResponse<BugErrorDetail>(message, [{ field, code: BUG_ERR.NOT_FOUND, message }]),
  );
}

export function throwBugCloseNotError(id: string, kind: string): never {
  const message =
    `Bug Log row ${id} is a ${kind} row: check rows close by themselves when the next run no longer ` +
    'finds them. Only ERROR rows are marked fixed by hand.';
  throw new UnprocessableEntityException(
    buildErrorResponse<BugErrorDetail>(message, [
      { field: 'id', code: BUG_ERR.CLOSE_NOT_ERROR, message, params: { kind } },
    ]),
  );
}

export function throwBugLiveReadOnly(action: string, role: 'LIVE' | 'NONE' = 'LIVE'): never {
  const message =
    role === 'LIVE'
      ? `This server is the LIVE copy (SERVER_ROLE=LIVE): the Bug Log is written on the shop's own ` +
        `server only, so ${action} is not done here.`
      : `Bug capture is off on this server: SERVER_ROLE=SITE is not set (the shop's own server sets it), ` +
        `so ${action} is not done here.`;
  throw new UnprocessableEntityException(
    buildErrorResponse<BugErrorDetail>(message, [
      { field: 'request', code: BUG_ERR.LIVE_READ_ONLY, message, role, params: { role } },
    ]),
  );
}
