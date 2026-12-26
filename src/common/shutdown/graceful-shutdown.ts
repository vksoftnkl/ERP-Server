import type { Server } from 'node:http';
import { Logger, type INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { withUserWording } from '../error-wording/error-wording';

/** PM2 kills after 10 s (deploy/ecosystem.vps.config.js), so everything here ends before that. */
export const FINISH_REQUESTS_MS = 5_000;
export const FORCED_EXIT_MS = 9_000;
const LOOK_EVERY_MS = 50;

const STOP_SIGNALS: NodeJS.Signals[] = [
  'SIGTERM',
  'SIGINT',
  'SIGHUP',
  'SIGQUIT',
  'SIGUSR2',
  'SIGBREAK',
];

export const SERVER_STOPPING = 'SERVER_STOPPING';

interface StopOptions {
  finishMs?: number;
  forcedMs?: number;
  exit?: (code: number) => void;
  logger?: Pick<Logger, 'log' | 'warn'>;
}

/**
 * Stops the server without cutting a save in the middle. On a stop signal:
 *   1. the port closes and a request on a connection still open is answered 503;
 *   2. the running requests get a few seconds to finish;
 *   3. Nest closes (database, Redis, timers);
 *   4. the process ends, at the latest after FORCED_EXIT_MS, whatever still hangs.
 * It takes the place of app.enableShutdownHooks(), which disconnects the database while requests still run.
 */
export class GracefulShutdown {
  private readonly running = new Set<Response>();
  private stopping: Promise<void> | null = null;

  constructor(
    private readonly app: Pick<INestApplication, 'close' | 'getHttpServer'>,
    private readonly options: StopOptions = {},
  ) {}

  /** Register before every other middleware, so that it sees every request. */
  readonly middleware = (_request: Request, response: Response, next: NextFunction): void => {
    if (this.stopping) {
      response
        .status(503)
        .set({ Connection: 'close', 'Retry-After': '10' })
        .json(withUserWording(stoppingBody()));
      return;
    }
    this.running.add(response);
    response.once('close', () => this.running.delete(response));
    next();
  };

  listen(): void {
    for (const signal of STOP_SIGNALS) {
      process.on(signal, () => void this.stop(signal));
    }
  }

  /** A second signal changes nothing: the first stop goes on. */
  stop(signal: string): Promise<void> {
    this.stopping ??= this.run(signal);
    return this.stopping;
  }

  private async run(signal: string): Promise<void> {
    const {
      finishMs = FINISH_REQUESTS_MS,
      forcedMs = FORCED_EXIT_MS,
      exit = (code: number) => process.exit(code),
      logger = new Logger('Shutdown'),
    } = this.options;
    const forced = setTimeout(() => {
      logger.warn(`Not everything closed in ${forcedMs} ms: the server stops now`);
      exit(0);
    }, forcedMs);
    logger.log(`${signal}: no new requests, ${this.unfinished()} still running`);
    try {
      (this.app.getHttpServer() as Server).close();
      for (const response of this.running) {
        if (!response.headersSent) response.setHeader('Connection', 'close');
      }
      const until = Date.now() + finishMs;
      while (this.unfinished() > 0 && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
      }
      if (this.unfinished() > 0) {
        logger.warn(`${this.unfinished()} request(s) did not finish in ${finishMs} ms and are cut`);
      }
      await this.app.close();
    } catch (error: unknown) {
      logger.warn(`Closing failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    clearTimeout(forced);
    exit(0);
  }

  /** Event streams (/data-changes/stream) never finish, so nobody waits for them. */
  private unfinished(): number {
    return [...this.running].filter(
      (r) => !String(r.getHeader('content-type') ?? '').startsWith('text/event-stream'),
    ).length;
  }
}

const stoppingBody = () => {
  const message = 'The server is stopping. Try again in a few seconds.';
  return { success: false, message, errors: [{ code: SERVER_STOPPING, message }] };
};
