/**
 * Bug capture P2 (Shared/Prathap/admin/bug-capture/plan-bug-capture-2026-12-03.md): the hook every
 * exception filter calls for an answer with status >= 500, so the error lands in audit.bug_log as
 * an ERROR row (src/modules/bug-log/bug-error.recorder.ts).
 *
 * No DI, as error-wording.ts: AllExceptionsFilter AND the controller-scoped module filters (about
 * ninety of them, all through ModuleExceptionFilter, which answer before AllExceptionsFilter could)
 * call it without a constructor change. With no recorder registered (a unit test, an e2e boot, a
 * LIVE server) it does nothing.
 *
 * It NEVER throws and never waits: the recorder only queues the report and writes it later, so
 * the error answer goes out exactly as before.
 */
export interface ServerErrorReport {
  exception: unknown;
  /** The express request (method, url, route, params, query, body, user, contextScope, clientInfo). */
  request: unknown;
  statusCode: number;
  /** The coded error the client got (errors[0].code), e.g. INTERNAL_ERROR. */
  code: string | null;
}

export interface ServerErrorSink {
  record(report: ServerErrorReport): void;
}

let sink: ServerErrorSink | null = null;

/** BugErrorRecorder on a SITE server registers itself here at boot; null unregisters. */
export function setServerErrorSink(next: ServerErrorSink | null): void {
  sink = next;
}

/** Called by every exception filter; a status below 500 is ignored. Never throws. */
export function reportServerError(report: ServerErrorReport): void {
  if (sink === null || !(report.statusCode >= 500)) {
    return;
  }
  try {
    sink.record(report);
  } catch {
    // Bug capture is best effort: it must never stand between a client and its answer.
  }
}

/** errors[0].code of a house error body, else null. */
export function houseErrorCodeOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }
  const errors = (body as { errors?: unknown }).errors;
  if (!Array.isArray(errors) || errors.length === 0) {
    return null;
  }
  const first = errors[0] as { code?: unknown } | null;
  return first && typeof first.code === 'string' && first.code.length > 0 ? first.code : null;
}
