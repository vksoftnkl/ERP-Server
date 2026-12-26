import { Agent, type Server, request as ask } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import * as express from 'express';
import { GracefulShutdown } from './graceful-shutdown';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A real server: /slow answers when told, /stream never ends. */
const setup = async (close: () => Promise<void> = () => Promise.resolve(), forcedMs = 2_000) => {
  const web = express();
  const said: string[] = [];
  const exit = jest.fn();
  let answerSlow: () => void = () => undefined;
  let server: Server | null = null;
  const app = {
    getHttpServer: () => server,
    close: jest.fn(async () => {
      said.push('closed');
      await close();
      server?.closeAllConnections();
    }),
  };
  const note = (m: string) => void said.push(m);
  const shutdown = new GracefulShutdown(app as unknown as INestApplication, {
    finishMs: 400,
    forcedMs,
    exit,
    logger: { log: note, warn: note },
  });
  web.use(shutdown.middleware);
  web.get('/slow', (_q, res) => {
    answerSlow = () => (said.push('answered'), res.json({ ok: true }));
  });
  web.get('/quick', (_q, res) => void res.json({ ok: true }));
  web.get('/stream', (_q, res) => {
    res.setHeader('content-type', 'text/event-stream');
    res.write('data: 1\n\n');
  });
  server = web.listen(0);
  await new Promise((resolve) => server?.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  const get = (path: string, via?: Agent) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = ask({ port, path, agent: via ?? new Agent() }, (res) => {
        let body = '';
        if (path === '/stream') resolve({ status: 200, body });
        res.on('data', (part: Buffer) => (body += part.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        res.on('error', () => undefined);
      });
      req.on('error', reject);
      req.end();
    });
  return { shutdown, app, said, exit, get, agent, slow: () => answerSlow() };
};

describe('GracefulShutdown', () => {
  it('lets a running request finish before anything is closed, and takes no new one', async () => {
    const s = await setup();
    const slow = s.get('/slow');
    await wait(50);
    const stopped = s.shutdown.stop('SIGTERM');
    await expect(s.get('/quick')).rejects.toMatchObject({ code: 'ECONNREFUSED' });
    expect(s.app.close).not.toHaveBeenCalled();
    s.slow();
    expect(await slow).toEqual({ status: 200, body: '{"ok":true}' });
    await stopped;
    expect(s.said.slice(-2)).toEqual(['answered', 'closed']);
    expect(s.exit.mock.calls).toEqual([[0]]);
  });

  it('answers 503 with a code to a request that still comes in', async () => {
    const s = await setup();
    void s.shutdown.stop('SIGTERM');
    const res = { status: jest.fn(), set: jest.fn(), json: jest.fn(), once: jest.fn() };
    res.status.mockReturnValue(res);
    res.set.mockReturnValue(res);
    const next = jest.fn();
    s.shutdown.middleware({} as never, res as never, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json.mock.calls[0][0]).toMatchObject({
      success: false,
      errors: [{ code: 'SERVER_STOPPING' }],
    });
  });

  it('does not wait for an event stream', async () => {
    const s = await setup();
    await s.get('/stream');
    const from = Date.now();
    await s.shutdown.stop('SIGTERM');
    expect(Date.now() - from).toBeLessThan(300);
  });

  it('cuts a request that does not finish in time', async () => {
    const s = await setup();
    const slow = s.get('/slow').catch(() => 'cut');
    await wait(50);
    await s.shutdown.stop('SIGTERM');
    expect(await slow).toBe('cut');
    expect(s.said.join()).toContain('1 request(s) did not finish');
  });

  it('ends the process when closing hangs, and when it fails', async () => {
    const hung = await setup(() => new Promise(() => undefined), 200);
    void hung.shutdown.stop('SIGTERM');
    await wait(300);
    expect(hung.exit).toHaveBeenCalledWith(0);

    const failed = await setup(() => Promise.reject(new Error('boom')));
    await failed.shutdown.stop('SIGTERM');
    expect(failed.exit.mock.calls).toEqual([[0]]);
  });

  it('a second signal does not stop twice', async () => {
    const s = await setup();
    await Promise.all([s.shutdown.stop('SIGINT'), s.shutdown.stop('SIGTERM')]);
    expect(s.app.close).toHaveBeenCalledTimes(1);
    expect(s.exit).toHaveBeenCalledTimes(1);
  });
});
