import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { statSync, type ReadStream, type Stats } from 'node:fs';
import { mkdir, open, readdir, rename, rm, stat, type FileHandle } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { packageDir } from '../../../common/package-files/package-files';
import {
  DesktopFeedError,
  downloadDesktopZip,
  fetchDesktopRelease,
  readDesktopFeed,
  UPDATE_FEED_FILE,
  type DesktopFeed,
} from '../desktop/desktop-feed.client';
import { desktopZipBuild, isDesktopPart } from '../desktop/desktop-zip-name';
import { isCompleteZip } from '../desktop/zip-tail';

export const DESKTOP_RELEASE_FOLDER = 'desktop-releases';
/** After a failed download, the update server is left alone for this long. */
export const FEED_RETRY_WAIT_MS = 60 * 1000;
/** A live download writes all the time; a .part untouched for this long is a leftover. */
const STALE_PART_MS = 10 * 60 * 1000;
/** A zip changed less than this ago is looked at twice, SETTLE_MS apart, before it is hashed. */
const SETTLED_AGE_MS = 10 * 1000;
const SETTLE_MS = 1000;

export interface DesktopPackage {
  build: number;
  fileName: string;
  /** lowercase hex */
  sha256: string;
  /** bytes */
  size: number;
}

interface FileState {
  size: number;
  mtimeMs: number;
}

interface ReadyPackage extends DesktopPackage, FileState {
  path: string;
}

/**
 * Desktop self-update (2026-12-26): the zip of the desktop build this backend
 * expects, kept in `desktop-releases/` beside package.json or the packed exe
 * (DESKTOP_RELEASE_DIR overrides), so tills download it from their own server.
 *
 * An admin may put the zip there by hand. If it is missing and the server has
 * an update-feed.json, it is fetched from the update server. All of that runs
 * in the background: ready() only looks at memory plus one stat, and a failure
 * is logged and never reaches a login or the boot.
 */
@Injectable()
export class DesktopPackageService implements OnModuleDestroy {
  private readonly logger = new Logger('DesktopPackage');
  private current: ReadyPackage | null = null;
  private inFlight: Promise<void> | null = null;
  private lastFailure: number | null = null;
  private readonly warned = new Set<string>();
  private readonly settleMs = SETTLE_MS;
  private readonly closing = new AbortController();

  constructor(private readonly config: ConfigService) {}

  onModuleDestroy(): void {
    this.closing.abort();
  }

  /**
   * The zip of `build` if it is ready now; else null, and it is prepared in the
   * background. `enforced`: see prepareInBackground.
   */
  ready(build: number, enforced = false): DesktopPackage | null {
    return this.readyFile(build, enforced);
  }

  /** `<origin>/api/v1/app-version/desktop/<build>/download`, with the prefix and version main.ts uses. */
  downloadUrl(origin: string, build: number): string {
    const prefix = this.config.get<string>('app.apiPrefix', 'api').replace(/^\/+|\/+$/g, '');
    const version = this.config.get<string>('app.apiVersion', '1');
    return [origin, prefix, `v${version}`, `app-version/desktop/${build}/download`]
      .filter(Boolean)
      .join('/');
  }

  /** The zip opened for reading, or null when it is not ready. The stream closes the file. */
  async openZip(build: number): Promise<{ file: DesktopPackage; stream: ReadStream } | null> {
    const file = this.readyFile(build);
    if (!file) {
      return null;
    }
    let handle: FileHandle;
    try {
      handle = await open(file.path, 'r');
    } catch {
      return null;
    }
    const now = await handle.stat();
    if (now.size !== file.size || now.mtimeMs !== file.mtimeMs) {
      await handle.close();
      return null;
    }
    return { file, stream: handle.createReadStream() };
  }

  /**
   * Never throws, never waits. Skipped under NODE_ENV=test, like the backend
   * update step. `enforced` = other builds cannot log in, so a server with no
   * way to get the zip is warned about.
   */
  prepareInBackground(build: number, enforced = false): void {
    if (process.env.NODE_ENV !== 'test') {
      void this.prepare(build, enforced);
    }
  }

  /** Finds or downloads the zip of `build`. One run at a time. Never rejects. */
  prepare(build: number, enforced = false, env: NodeJS.ProcessEnv = process.env): Promise<void> {
    this.inFlight ??= this.run(build, enforced, env)
      .catch((error: unknown) => {
        this.logger.warn(`Desktop build ${build} is not ready for download: ${describe(error)}`);
      })
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }

  private readyFile(build: number, enforced = false): ReadyPackage | null {
    const found = this.current;
    if (found?.build === build) {
      const now = statOrNull(found.path);
      if (now && now.size === found.size && now.mtimeMs === found.mtimeMs) {
        return found;
      }
      this.current = null;
    }
    this.prepareInBackground(build, enforced);
    return null;
  }

  private async run(build: number, enforced: boolean, env: NodeJS.ProcessEnv): Promise<void> {
    const folder = desktopReleaseDir(env);
    if (!folder) {
      return;
    }
    const found =
      (await this.findLocal(folder, build)) ?? (await this.download(folder, build, enforced, env));
    if (!found) {
      return;
    }
    this.current = found;
    this.warned.clear();
    this.logger.log(
      `Desktop build ${build} is ready for download: ${found.path} (${found.size} bytes, sha256 ${found.sha256})`,
    );
    await this.removeOld(folder, build);
  }

  /** The newest whole zip of `build` in the folder. One that cannot be used is named in the log. */
  private async findLocal(folder: string, build: number): Promise<ReadyPackage | null> {
    const found: { path: string; fileName: string; mtimeMs: number }[] = [];
    for (const fileName of await namesIn(folder)) {
      const path = join(folder, fileName);
      const info = desktopZipBuild(fileName) === build ? statOrNull(path) : null;
      if (info?.isFile()) {
        found.push({ path, fileName, mtimeMs: info.mtimeMs });
      }
    }
    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const { path, fileName } of found) {
      try {
        return await measure(path, fileName, build, this.settleMs);
      } catch (error: unknown) {
        this.warnOnce(`${path} is not used: ${describe(error)}`);
      }
    }
    return null;
  }

  private async download(
    folder: string,
    build: number,
    enforced: boolean,
    env: NodeJS.ProcessEnv,
  ): Promise<ReadyPackage | null> {
    if (this.lastFailure !== null && Date.now() - this.lastFailure < FEED_RETRY_WAIT_MS) {
      return null;
    }
    let feed: DesktopFeed | null = null;
    let noFeed = `no ${UPDATE_FEED_FILE} to fetch it with`;
    try {
      feed = readDesktopFeed(env);
    } catch (error: unknown) {
      noFeed = `the update server cannot be used (${describe(error)})`;
    }
    if (!feed) {
      if (enforced) {
        this.warnOnce(
          `Only desktop build ${build} can log in, but tills cannot update to it from this server: ` +
            `there is no usable zip and ${noFeed}. ` +
            `Put vknex-desktop-<version>-b${build}-win-x64.zip into ${folder}`,
        );
      }
      return null;
    }
    try {
      const signal = this.closing.signal;
      const release = await fetchDesktopRelease(feed, build, signal);
      this.logger.log(`Downloading ${release.fileName} (${release.size} bytes)`);
      await mkdir(folder, { recursive: true });
      const path = join(folder, release.fileName);
      const part = `${path}.${process.pid}.part`;
      try {
        await rm(part, { force: true });
        await downloadDesktopZip(feed, release, part, signal);
        await renameWhenFree(part, path);
      } catch (error: unknown) {
        await rm(part, { force: true }).catch(() => undefined);
        throw error;
      }
      const info = await stat(path);
      this.lastFailure = null;
      return {
        build,
        fileName: release.fileName,
        path,
        sha256: release.sha256,
        size: release.size,
        mtimeMs: info.mtimeMs,
      };
    } catch (error: unknown) {
      this.lastFailure = Date.now();
      throw error;
    }
  }

  /**
   * Keeps every higher build (staged for the next release) and the highest
   * lower one (for a rollback). Removes the other lower builds and leftover
   * .part files. One still in use stays until the next time.
   */
  private async removeOld(folder: string, build: number): Promise<void> {
    const names = await namesIn(folder);
    const lower = names.map(desktopZipBuild).filter((n): n is number => n !== null && n < build);
    const rollback = Math.max(...lower);
    for (const fileName of names) {
      const path = join(folder, fileName);
      const zipBuild = desktopZipBuild(fileName);
      try {
        const old =
          zipBuild !== null
            ? zipBuild < rollback
            : isDesktopPart(fileName) && Date.now() - (await stat(path)).mtimeMs > STALE_PART_MS;
        if (old) {
          await rm(path);
          this.logger.log(`Removed ${fileName}`);
        }
      } catch (error: unknown) {
        this.logger.warn(`Could not remove ${fileName}: ${describe(error)}`);
      }
    }
  }

  /** ready() may be asked every few seconds: the same words are logged once in a row. */
  private warnOnce(message: string): void {
    if (!this.warned.has(message)) {
      this.warned.add(message);
      this.logger.warn(message);
    }
  }
}

/** DESKTOP_RELEASE_DIR (absolute, or relative to the working directory), else beside the package files. */
export function desktopReleaseDir(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env.DESKTOP_RELEASE_DIR?.trim();
  if (configured) {
    return isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
  }
  const dir = packageDir(env);
  return dir ? join(dir, DESKTOP_RELEASE_FOLDER) : null;
}

/** Any trouble reading it (gone, no rights, drive away) = not there. A login must not fail on it. */
function statOrNull(path: string): Stats | null {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

async function namesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

/**
 * Checks and hashes a zip put there by hand. Only a whole zip that has stopped
 * changing passes: a copy may pause, or show its full size from the start.
 */
async function measure(
  path: string,
  fileName: string,
  build: number,
  settleMs: number,
): Promise<ReadyPackage> {
  const handle = await open(path, 'r');
  try {
    const before = await handle.stat();
    if (!(await isCompleteZip(handle, before.size))) {
      throw new DesktopFeedError('not a complete zip (still being copied, or damaged)');
    }
    const age = Date.now() - Math.max(before.mtimeMs, before.ctimeMs);
    if (age < SETTLED_AGE_MS) {
      await sleep(settleMs);
      assertSame(before, await handle.stat());
    }
    const hash = createHash('sha256');
    for await (const chunk of handle.createReadStream({ autoClose: false, start: 0 })) {
      hash.update(chunk as Buffer);
    }
    const after = await handle.stat();
    assertSame(before, after);
    return {
      build,
      fileName,
      path,
      sha256: hash.digest('hex'),
      size: after.size,
      mtimeMs: after.mtimeMs,
    };
  } finally {
    await handle.close();
  }
}

function assertSame(before: FileState, now: FileState): void {
  if (now.size !== before.size || now.mtimeMs !== before.mtimeMs) {
    throw new DesktopFeedError('still being copied');
  }
}

/** On Windows a virus scanner may hold a file that was just written. */
async function renameWhenFree(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) {
        throw error;
      }
      await sleep(attempt * 500);
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error && error.message.trim() ? error.message.trim() : 'unknown error';
}
