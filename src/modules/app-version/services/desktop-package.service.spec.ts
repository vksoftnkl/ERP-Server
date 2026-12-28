import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { crc32 } from 'node:zlib';
import { DesktopPackageService } from './desktop-package.service';

const PASSWORD = 'fake-Feed-pass?1';
const BASIC = `Basic ${Buffer.from(`dev:${PASSWORD}`).toString('base64')}`;
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const zipName = (build: number, version = '1.0.0') =>
  `vknex-desktop-${version}-b${build}-win-x64.zip`;

/** A real zip with one stored file and, if given, a comment. */
function zipOf(content: string, comment = ''): Buffer {
  const data = Buffer.from(content);
  const local = Buffer.alloc(31);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(crc32(data), 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(1, 26);
  local.write('a', 30);
  const entry = Buffer.alloc(47);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt32LE(crc32(data), 16);
  entry.writeUInt32LE(data.length, 20);
  entry.writeUInt32LE(data.length, 24);
  entry.writeUInt16LE(1, 28);
  entry.write('a', 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(entry.length, 12);
  end.writeUInt32LE(local.length + data.length, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([local, data, entry, end, Buffer.from(comment)]);
}

describe('DesktopPackageService (desktop self-update)', () => {
  let dir: string;
  let folder: string;
  let env: NodeJS.ProcessEnv;
  let service: DesktopPackageService;
  let settings: Record<string, string>;
  let servers: Server[];
  let logged: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'desktop-package-'));
    folder = join(dir, 'desktop-releases');
    env = { APP_PACKAGE_DIR: dir };
    settings = {};
    servers = [];
    logged = [];
    service = new DesktopPackageService({
      get: (key: string, fallback: string) => settings[key] ?? fallback,
    } as unknown as ConfigService);
    (service as unknown as { settleMs: number }).settleMs = 20;
    for (const level of ['log', 'warn', 'error'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => void logged.push(String(args[0])));
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
    service.onModuleDestroy();
    servers.forEach((server) => {
      server.closeAllConnections();
      server.close();
    });
    rmSync(dir, { recursive: true, force: true });
  });

  const put = (name: string, data: Buffer | string) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), data);
  };
  const serve = async (listener: RequestListener): Promise<string> => {
    const server = createServer(listener);
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const feed = (origin: string, more: object = {}) =>
    writeFileSync(
      join(dir, 'update-feed.json'),
      JSON.stringify({
        feedUrl: `${origin}/updates/dev/backend/latest.json`,
        feedUser: 'dev',
        feedPassword: PASSWORD,
        ...more,
      }),
    );
  /** An update server with one desktop release; returns what was asked with which login. */
  const updateServer = async (
    zip: Buffer,
    release: Record<string, unknown> = {},
    zipRoute?: RequestListener,
  ) => {
    const asked: { url: string; login: string | undefined }[] = [];
    const origin = await serve((req, res) => {
      asked.push({ url: req.url ?? '', login: req.headers.authorization });
      if (req.url === '/updates/dev/desktop/releases/b12.json') {
        res.end(
          JSON.stringify({
            build: 12,
            url: `../builds/${zipName(12)}`,
            sha256: sha(zip).toUpperCase(),
            size: zip.length,
            ...release,
          }),
        );
      } else if (req.url === `/updates/dev/desktop/builds/${zipName(12)}`) {
        if (zipRoute) {
          zipRoute(req, res);
        } else {
          res.end(zip);
        }
      } else {
        res.writeHead(404).end();
      }
    });
    feed(origin);
    return { origin, asked };
  };
  const files = () => (existsSync(folder) ? readdirSync(folder).sort() : []);

  it('a zip put there by hand: hashed once, hashed again when it changes, gone when it is deleted', async () => {
    const one = zipOf('one');
    const other = zipOf('other one');
    put(zipName(12), one);
    expect(service.ready(12)).toBeNull(); // not looked at yet
    await service.prepare(12, true, env);
    expect(service.ready(12)).toMatchObject({
      build: 12,
      fileName: zipName(12),
      sha256: sha(one),
      size: one.length,
    });
    expect(service.ready(13)).toBeNull();
    put(zipName(12), other);
    expect(service.ready(12)).toBeNull();
    await service.prepare(12, true, env);
    expect(service.ready(12)).toMatchObject({ sha256: sha(other), size: other.length });
    rmSync(join(folder, zipName(12)));
    expect(service.ready(12)).toBeNull();
    await expect(service.openZip(12)).resolves.toBeNull();
  });

  it('only the exact build and name count; DESKTOP_RELEASE_DIR wins', async () => {
    put(zipName(112), 'x');
    put(`${zipName(12)}.txt`, 'x');
    put('vknex-backend-1.0.0-b12-win-x64.zip', 'x');
    await service.prepare(12, true, env);
    expect(service.ready(12)).toBeNull();
    expect(files()).toHaveLength(3); // nothing is removed while 12 is not ready
    const other = join(dir, 'other');
    mkdirSync(other);
    writeFileSync(join(other, zipName(12)), zipOf('y'));
    await service.prepare(12, true, { ...env, DESKTOP_RELEASE_DIR: other });
    expect(service.ready(12)).toMatchObject({ sha256: sha(zipOf('y')) });
  });

  it('a copy that is not finished, or not a zip, is not offered', async () => {
    const whole = zipOf('x'.repeat(5000));
    const cases: [string, Buffer][] = [
      ['paused', whole.subarray(0, 2000)],
      ['last byte missing', whole.subarray(0, -1)],
      ['full size from the start', Buffer.concat([whole.subarray(0, 2000), Buffer.alloc(3100)])],
      ['more after the end', Buffer.concat([whole, Buffer.from('x')])],
      ['a hole in the middle', Buffer.concat([whole.subarray(0, 100), whole.subarray(200)])],
      ['no zip', Buffer.from('PK not a zip')],
      ['empty', Buffer.alloc(0)],
    ];
    for (const [name, data] of cases) {
      put(zipName(12), data);
      await service.prepare(12, true, env);
      expect([name, service.ready(12)]).toEqual([name, null]);
    }
    expect(logged[0]).toContain('not a complete zip');
    put(zipName(12), zipOf('x', 'with a comment'));
    await service.prepare(12, true, env);
    expect(service.ready(12)).not.toBeNull();
  });

  it('a whole zip that is still changing is not offered; an older whole one is', async () => {
    (service as unknown as { settleMs: number }).settleMs = 200;
    put(zipName(12), zipOf('one'));
    const run = service.prepare(12, true, env);
    await new Promise((done) => setTimeout(done, 80));
    put(zipName(12), zipOf('two two'));
    await run;
    expect(service.ready(12)).toBeNull();
    expect(logged[0]).toContain('still being copied');
    put(zipName(12, '1.0.1'), 'the newer file is damaged');
    await service.prepare(12, true, env);
    expect(service.ready(12)).toMatchObject({ fileName: zipName(12) });
  });

  it('keeps higher builds and the highest lower one', async () => {
    for (const build of [8, 9, 11, 12, 13, 20]) {
      put(zipName(build), zipOf(String(build)));
    }
    put(zipName(11, '1.0.1'), zipOf('the same build again'));
    await service.prepare(12, true, env);
    expect(files()).toEqual(
      [11, 12, 13, 20]
        .map((build) => zipName(build))
        .concat(zipName(11, '1.0.1'))
        .sort(),
    );
  });

  it('no zip and no usable update-feed.json: one warning that names the folder, only when enforced', async () => {
    await service.prepare(12, false, env);
    expect(logged).toEqual([]);
    await service.prepare(12, true, env);
    await service.prepare(12, true, env);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain(folder);
    expect(logged[0]).toContain('no update-feed.json');
    writeFileSync(join(dir, 'update-feed.json'), '{"feedUrl": "https://h/x.json"}');
    await service.prepare(12, true, env);
    expect(logged).toHaveLength(2);
    expect(logged[1]).toContain('names no desktop feed');
    expect(logged[1]).toContain(folder);
    expect(existsSync(folder)).toBe(false);
  });

  it('downloads the zip, then removes old builds and old .part files, nothing else', async () => {
    const zip = Buffer.alloc(300_000, 7);
    const { asked } = await updateServer(zip);
    put(zipName(10), 'old');
    put(zipName(11), 'rollback');
    put(`${zipName(12)}.1.part`, 'left over');
    put(`${zipName(12)}.2.part`, 'another process is busy with it');
    put('notes.txt', 'mine');
    const old = new Date(Date.now() - 3_600_000);
    utimesSync(join(folder, `${zipName(12)}.1.part`), old, old);
    const runs = [service.prepare(12, true, env), service.prepare(12, true, env)];
    await Promise.all(runs);
    expect(service.ready(12)).toMatchObject({ sha256: sha(zip), size: zip.length });
    expect(readFileSync(join(folder, zipName(12))).equals(zip)).toBe(true);
    expect(files()).toEqual(['notes.txt', zipName(11), zipName(12), `${zipName(12)}.2.part`]);
    // one download for two askers, each request with the login
    expect(asked.map((entry) => entry.login)).toEqual([BASIC, BASIC]);
    const opened = await service.openZip(12);
    expect(opened?.file.fileName).toBe(zipName(12));
    expect((await buffer(opened!.stream)).equals(zip)).toBe(true);
  });

  it.each([
    ['wrong sha256', { sha256: 'a'.repeat(64) }, 'wrong sha256'],
    ['larger than released', { size: 5 }, 'larger than'],
    ['smaller than released', { size: 5000 }, 'of 5000 bytes'],
    ['another build', { build: 13 }, 'is not desktop build 12'],
    ['no sha256', { sha256: null }, 'has no sha256'],
    ['a zip name of another build', { url: `../builds/${zipName(13)}` }, 'does not point to'],
    ['a path in the zip name', { url: `../builds/..%2F${zipName(12)}` }, 'does not point to'],
    ['a zip that is not there', { url: `../gone/${zipName(12)}` }, 'HTTP 404'],
    ['a login in the address', { url: 'http://u:secret@h/x' }, 'must not hold a login'],
  ])('refuses %s and leaves no file', async (_name, release, words) => {
    await updateServer(Buffer.alloc(1000, 1), release);
    put(zipName(11), 'old');
    await service.prepare(12, true, env);
    expect(service.ready(12)).toBeNull();
    expect(files()).toEqual([zipName(11)]);
    expect(logged.at(-1)).toContain(words);
  });

  it('follows a redirect on the same server only, and never sends the login elsewhere', async () => {
    const zip = Buffer.from('zip bytes');
    const elsewhere: (string | undefined)[] = [];
    const other = await serve((req, res) => {
      elsewhere.push(req.headers.authorization);
      res.end(zip);
    });
    await updateServer(zip, {}, (_req, res) =>
      res.writeHead(302, { location: `${other}/${zipName(12)}` }).end(),
    );
    await service.prepare(12, true, env);
    expect(service.ready(12)).toBeNull();
    expect(logged.at(-1)).toContain('redirects to another server');
    expect(elsewhere).toEqual([]);

    // The release file itself may name another server: no login goes there.
    service = new DesktopPackageService({} as ConfigService);
    await updateServer(zip, { url: `${other}/${zipName(12)}` });
    await service.prepare(12, true, env);
    expect(service.ready(12)).toMatchObject({ size: zip.length });
    expect(elsewhere).toEqual([undefined]);
  });

  it('after a failure the update server is left alone for a minute; a local zip still counts', async () => {
    const zip = Buffer.from('zip bytes');
    const { asked } = await updateServer(zip, { sha256: 'a'.repeat(64) });
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await service.prepare(12, true, env);
    expect(asked).toHaveLength(2);
    now.mockReturnValue(1_000_000 + 59_000);
    await service.prepare(12, true, env);
    expect(asked).toHaveLength(2);
    now.mockReturnValue(1_000_000 + 60_000);
    await service.prepare(12, true, env);
    expect(asked).toHaveLength(4);
    put(zipName(12), zipOf('by hand'));
    await service.prepare(12, true, env);
    expect(service.ready(12)).toMatchObject({ sha256: sha(zipOf('by hand')) });
    expect(asked).toHaveLength(4);
  });

  it.each<[string, RequestListener, string]>([
    [
      'cut in the middle',
      (_req, res) => {
        res.writeHead(200, { 'content-length': 5000 }).write(Buffer.alloc(1000));
        setTimeout(() => res.socket?.resetAndDestroy(), 20);
      },
      'could not read',
    ],
    ['cut before an answer', (req) => void req.socket.destroy(), 'could not read'],
    ['not http', (req) => void req.socket.end('hello\r\n\r\n'), 'could not read'],
  ])('a connection %s ends in the log and leaves no file', async (_name, zipRoute, words) => {
    await updateServer(Buffer.alloc(5000, 1), {}, zipRoute);
    await service.prepare(12, true, env);
    expect(logged.at(-1)).toContain(words);
    expect(files()).toEqual([]);
  });

  it('a feed that goes silent, and a server that closes, end the download', async () => {
    const stall: RequestListener = (_req, res) =>
      void res.writeHead(200, { 'content-length': 5000 }).write(Buffer.alloc(1000));
    await updateServer(Buffer.alloc(5000, 1), {}, stall);
    const real = global.setTimeout;
    const timers = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation((run: () => void, ms?: number) => real(run, ms === 60_000 ? 150 : ms));
    await service.prepare(12, true, env);
    timers.mockRestore();
    expect(logged.at(-1)).toContain('sent nothing for 60 s');
    expect(files()).toEqual([]);

    service = new DesktopPackageService({} as ConfigService);
    const run = service.prepare(12, true, env);
    await new Promise((done) => setTimeout(done, 100));
    expect(files()).toHaveLength(1);
    service.onModuleDestroy();
    await run;
    expect(logged.at(-1)).toContain('the server is closing');
    expect(files()).toEqual([]);
  });

  it('never logs the login, whatever goes wrong', async () => {
    const { origin } = await updateServer(Buffer.from('z'), {}, (_req, res) =>
      res.writeHead(401).end(),
    );
    await service.prepare(12, true, env);
    expect(logged.at(-1)).toContain('refused the login');
    const attempt = async () => {
      service = new DesktopPackageService({} as ConfigService);
      await service.prepare(12, true, env);
    };
    feed('http://127.0.0.1:1');
    await attempt();
    feed(origin.replace('//', `//dev:${encodeURIComponent(PASSWORD)}@`));
    await attempt();
    feed(origin, { desktopFeedUrl: `not a url ${PASSWORD}` });
    await attempt();
    writeFileSync(join(dir, 'update-feed.json'), `{"feedPassword": "${PASSWORD}"`);
    await attempt();
    expect(logged.length).toBeGreaterThanOrEqual(5);
    const all = logged.join('\n');
    for (const secret of [PASSWORD, encodeURIComponent(PASSWORD), BASIC.slice(6)]) {
      expect(all).not.toContain(secret);
    }
  });

  it('the download address uses the configured prefix and version', () => {
    expect(service.downloadUrl('https://shop:3000', 12)).toBe(
      'https://shop:3000/api/v1/app-version/desktop/12/download',
    );
    settings = { 'app.apiPrefix': '/erp/', 'app.apiVersion': '2' };
    expect(service.downloadUrl('http://shop', 12)).toBe(
      'http://shop/erp/v2/app-version/desktop/12/download',
    );
    settings = { 'app.apiPrefix': '' };
    expect(service.downloadUrl('http://shop', 12)).toBe(
      'http://shop/v1/app-version/desktop/12/download',
    );
  });

  it('nothing runs in the background under NODE_ENV=test', () => {
    const prepare = jest.spyOn(service, 'prepare');
    service.prepareInBackground(12);
    expect(prepare).not.toHaveBeenCalled();
  });
});
