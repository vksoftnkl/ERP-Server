import { HttpException, Injectable, Logger, type Type } from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import type { GstDocumentKind } from './gst-doc-locks';

/**
 * "Can this document be cancelled, apart from its living e-invoice or e-way bill number?"
 *
 * A number is cancelled on the portal first and the document here after it. When the document then
 * cannot be cancelled (a cheque at the bank, a closed year, goods sold again), the number is dead for
 * good and the document stays. So it is asked before.
 *
 * The question IS the document's real cancel, in its own transaction, which always ends in a roll-back:
 * every rule is the cancel's own, also those deep in the reversal of stock, accounts, coupons and
 * points, nothing is written and no lock outlives the answer. It costs as much as a cancel, so it is asked
 * when somebody wants to cancel, never on an ordinary read.
 */
export interface CancelRefusal {
  code: string | null;
  message: string;
  field?: string;
  [detail: string]: unknown;
}

export interface CancelAnswer {
  /** Nothing but a living number stands in the way. */
  possible: boolean;
  /** Why not: the refusal the cancel itself gives. */
  refusals: CancelRefusal[];
  /** What the cancel then says about the living number: GST_CANCEL_FIRST, or the portal's time is over. Empty: none alive. */
  warnings: CancelRefusal[];
  /** VOID: a bill of an open till session, cancelled through /bills/void. */
  by: 'CANCEL' | 'VOID';
}

export interface CancelQuestionKeys {
  id: string;
  companyId: string;
  branchId: string;
  accYear: string;
}

const logger = new Logger('CancelQuestion');

/** A cancel that was only asked has passed every rule. Thrown to roll it back. */
export class CancelWouldPass extends Error {
  constructor(readonly number: CancelRefusal | null) {
    super('The cancel was only asked: rolled back');
  }
}

/** The details of a refusal (4xx). Null for a fault: that is no answer to the question. */
export function refusalsIn(error: unknown): CancelRefusal[] | null {
  if (!(error instanceof HttpException) || error.getStatus() >= 500) {
    return null;
  }
  const body = error.getResponse() as string | { errors?: CancelRefusal[] };
  const details = typeof body === 'string' ? [] : (body.errors ?? []);
  return details.length > 0
    ? details.map((d) => ({ ...d, code: d.code ?? null }))
    : [{ code: null, message: error.message }];
}

/**
 * The LAST step of a cancel, after everything else has passed: a living number refuses it. Last, so that
 * nobody is sent to the portal for a document that cannot be cancelled anyway; what was done before is
 * rolled back with the refusal. Only asked = rolled back as well, with what the number says.
 */
export async function endCancel(
  numbersGone: () => Promise<void>,
  asked: boolean,
  docId: string,
): Promise<void> {
  if (!asked) {
    try {
      return await numbersGone();
    } catch (error) {
      // Only a real cancel is worth a line: a question is asked again and again.
      const refusal = refusalsIn(error)?.[0];
      if (refusal) logger.warn(`Cancel of ${docId} refused: ${refusal.message}`);
      throw error;
    }
  }
  let number: CancelRefusal | null = null;
  try {
    await numbersGone();
  } catch (error) {
    number = refusalsIn(error)?.[0] ?? null;
    if (!number) throw error;
  }
  throw new CancelWouldPass(number);
}

/** Run a cancel that ends in `endCancel(…, true)` and tell how it went. */
export async function askCancel(
  cancel: () => Promise<unknown>,
  by: CancelAnswer['by'] = 'CANCEL',
): Promise<CancelAnswer> {
  try {
    await cancel();
  } catch (error) {
    if (error instanceof CancelWouldPass) {
      return { possible: true, refusals: [], warnings: error.number ? [error.number] : [], by };
    }
    const refusals = refusalsIn(error);
    if (!refusals) throw error;
    return { possible: false, refusals, warnings: [], by };
  }
  // Cancelled already: the cancel answers without doing anything.
  return { possible: true, refusals: [], warnings: [], by };
}

export interface AnswersCancel {
  askCancel(keys: CancelQuestionKeys): Promise<CancelAnswer>;
}

/**
 * Who answers for which document. The sales modules sign their service in at start and the GST routes ask,
 * so neither module imports the other. Signed in by class: the sales services live for one request only
 * (StatutoryService is request-scoped), so there is no instance to hold at start.
 */
@Injectable()
export class CancelQuestionService {
  private readonly answers = new Map<GstDocumentKind, Type<AnswersCancel>>();

  constructor(private readonly modules: ModuleRef) {}

  answerFor(kind: GstDocumentKind, service: Type<AnswersCancel>): void {
    this.answers.set(kind, service);
  }

  /** Null: nobody answers for this kind (accounts vouchers, purchase). */
  async ask(kind: GstDocumentKind | null, keys: CancelQuestionKeys): Promise<CancelAnswer | null> {
    const answers = kind ? this.answers.get(kind) : undefined;
    if (!answers) return null;
    const service = await this.modules.resolve(answers, ContextIdFactory.create(), {
      strict: false,
    });
    return service.askCancel(keys);
  }
}
