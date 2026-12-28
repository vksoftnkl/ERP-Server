import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pipeline } from 'node:stream/promises';
import {
  isPlainObject,
  locatePackageFile,
  readPackageFile,
} from '../../../common/package-files/package-files';
import { desktopZipBuild } from './desktop-zip-name';

/**
 * The desktop side of the update server (the VPS). update-feed.json, beside
 * package.json, is the file update-erp-server.ps1 uses too:
 *
 *   { "feedUrl": "https://<vps>/…/backend/latest.json", "feedUser", "feedPassword",
 *     "desktopFeedUrl"?: "https://<vps>/…/desktop/latest.json" }
 *
 * releases/b<N>.json next to the desktop latest.json is written by NexERP
 * scripts/release-windows.sh ({ build, url, sha256, size, … }).
 *
 * The login goes only to the feed's own origin, a redirect may not leave the
 * origin it started from, and every message thrown here is built from safe
 * parts only: no login, no query string, no text of a lower-level error.
 */
export const UPDATE_FEED_FILE = 'update-feed.json';

const MAX_REDIRECTS = 5;
const MAX_JSON_BYTES = 1024 * 1024;
/** Give up when the server sends nothing for this long. */
export const FEED_SILENCE_MS = 60 * 1000;

export interface DesktopFeed {
  /** Address of the desktop latest.json. */
  desktopUrl: URL;
  /** The only origin that is sent the login. */
  loginOrigin: string;
  authorization: string | null;
}

export interface DesktopRelease {
  build: number;
  url: URL;
  fileName: string;
  sha256: string;
  size: number;
}

/** A failure in words that are safe to log. */
export class DesktopFeedError extends Error {}

/** null = this server has no update-feed.json. Throws DesktopFeedError when it is unusable. */
export function readDesktopFeed(env: NodeJS.ProcessEnv = process.env): DesktopFeed | null {
  const path = locatePackageFile(UPDATE_FEED_FILE, env);
  if (!path || !existsSync(path)) {
    return null;
  }
  const file = readPackageFile(UPDATE_FEED_FILE, env);
  if (!file.found) {
    throw new DesktopFeedError(`${UPDATE_FEED_FILE}: ${file.reason}`);
  }
  if (!isPlainObject(file.json)) {
    throw new DesktopFeedError(`${UPDATE_FEED_FILE} is not a JSON object`);
  }
  const feedText = text(file.json.feedUrl);
  let desktopText = text(file.json.desktopFeedUrl);
  if (!desktopText && /\/backend\/latest\.json$/.test(feedText)) {
    desktopText = feedText.replace(/\/backend\/latest\.json$/, '/desktop/latest.json');
  }
  if (!desktopText) {
    throw new DesktopFeedError(
      `${UPDATE_FEED_FILE} names no desktop feed (desktopFeedUrl, or a feedUrl ending in /backend/latest.json)`,
    );
  }
  const desktopUrl = webUrl(desktopText, undefined, `the desktop feed in ${UPDATE_FEED_FILE}`);
  const loginOrigin = feedText
    ? webUrl(feedText, undefined, `feedUrl in ${UPDATE_FEED_FILE}`).origin
    : desktopUrl.origin;
  const user = text(file.json.feedUser);
  const password = typeof file.json.feedPassword === 'string' ? file.json.feedPassword : '';
  return {
    desktopUrl,
    loginOrigin,
    authorization: user
      ? `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`
      : null,
  };
}

/** Reads and checks releases/b<build>.json of the desktop feed. */
export async function fetchDesktopRelease(
  feed: DesktopFeed,
  build: number,
  signal: AbortSignal,
): Promise<DesktopRelease> {
  const url = new URL(`releases/b${build}.json`, feed.desktopUrl);
  const chunks: Buffer[] = [];
  let length = 0;
  await receive(feed, url, signal, (chunk) => {
    length += chunk.length;
    if (length > MAX_JSON_BYTES) {
      throw new DesktopFeedError(`${shown(url)} is too large for a release file`);
    }
    chunks.push(chunk);
  });
  let json: unknown;
  try {
    json = JSON.parse(
      Buffer.concat(chunks)
        .toString('utf8')
        .replace(/^\uFEFF/, ''),
    );
  } catch {
    throw new DesktopFeedError(`${shown(url)} is not valid JSON`);
  }
  if (!isPlainObject(json) || json.build !== build) {
    throw new DesktopFeedError(`${shown(url)} is not desktop build ${build}`);
  }
  const sha256 = text(json.sha256).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new DesktopFeedError(`${shown(url)} has no sha256`);
  }
  const size = json.size;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0) {
    throw new DesktopFeedError(`${shown(url)} has no size`);
  }
  if (!text(json.url)) {
    throw new DesktopFeedError(`${shown(url)} has no download address`);
  }
  const zipUrl = webUrl(text(json.url), url, `the download address in ${shown(url)}`);
  // The name becomes a file name here: only the release script's own pattern passes.
  const fileName = zipUrl.pathname.slice(zipUrl.pathname.lastIndexOf('/') + 1);
  if (desktopZipBuild(fileName) !== build) {
    throw new DesktopFeedError(`${shown(url)} does not point to the Windows zip of build ${build}`);
  }
  return { build, url: zipUrl, fileName, sha256, size };
}

/** Downloads the zip to `target` and checks size and sha256. The caller removes a bad file. */
export async function downloadDesktopZip(
  feed: DesktopFeed,
  release: DesktopRelease,
  target: string,
  signal: AbortSignal,
): Promise<void> {
  const hash = createHash('sha256');
  let size = 0;
  const file = await open(target, 'wx');
  try {
    await receive(feed, release.url, signal, async (chunk) => {
      size += chunk.length;
      if (size > release.size) {
        throw new DesktopFeedError(
          `${release.fileName} is larger than the ${release.size} bytes released`,
        );
      }
      hash.update(chunk);
      await file.appendFile(chunk);
    });
    await file.sync();
  } finally {
    await file.close();
  }
  if (size !== release.size) {
    throw new DesktopFeedError(`${release.fileName} arrived with ${size} of ${release.size} bytes`);
  }
  if (hash.digest('hex') !== release.sha256) {
    throw new DesktopFeedError(`${release.fileName} arrived damaged (wrong sha256)`);
  }
}

/** GET with the feed's rules (login, redirects, silence timeout); `take` gets the body. */
async function receive(
  feed: DesktopFeed,
  start: URL,
  signal: AbortSignal,
  take: (chunk: Buffer) => Promise<void> | void,
): Promise<void> {
  const silence = new AbortController();
  const timer = setTimeout(() => silence.abort(), FEED_SILENCE_MS);
  timer.unref();
  const stop = AbortSignal.any([signal, silence.signal]);
  try {
    const response = await request(feed, start, stop);
    await pipeline(
      response,
      async (body: AsyncIterable<Buffer>) => {
        for await (const chunk of body) {
          timer.refresh();
          await take(chunk);
        }
      },
      { signal: stop },
    );
  } catch (error: unknown) {
    if (error instanceof DesktopFeedError) {
      throw error;
    }
    if (silence.signal.aborted) {
      throw new DesktopFeedError(
        `the update server sent nothing for ${FEED_SILENCE_MS / 1000} s (${shown(start)})`,
      );
    }
    if (signal.aborted) {
      throw new DesktopFeedError('stopped: the server is closing');
    }
    throw new DesktopFeedError(`could not read ${shown(start)}: ${errorCode(error)}`);
  } finally {
    clearTimeout(timer);
  }
}

/** The 200 answer, after the redirects that are allowed. */
async function request(
  feed: DesktopFeed,
  start: URL,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await send(feed, url, signal);
    const status = response.statusCode ?? 0;
    if (status === 200) {
      return response;
    }
    response.destroy();
    const location = response.headers.location;
    if (status < 300 || status > 399 || !location) {
      throw new DesktopFeedError(
        status === 401 || status === 403
          ? `the update server refused the login in ${UPDATE_FEED_FILE} (HTTP ${status}, ${shown(url)})`
          : `the update server answered HTTP ${status} for ${shown(url)}`,
      );
    }
    const next = webUrl(location, url, `the redirect from ${shown(url)}`);
    if (next.origin !== url.origin) {
      throw new DesktopFeedError(
        `${shown(url)} redirects to another server (${next.origin}): refused`,
      );
    }
    url = next;
  }
  throw new DesktopFeedError(`${shown(start)} redirects too often`);
}

/**
 * One GET with node:http(s). Not fetch: its undici (6.x, Node 22) kills the
 * process with an uncatchable assert(!this.paused) when a server that closes
 * the connection (Connection: close) sends faster than the disk takes it.
 */
function send(feed: DesktopFeed, url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const call = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      signal,
      agent: false,
      headers: {
        'user-agent': 'ERP-Server',
        'accept-encoding': 'identity',
        ...(feed.authorization && url.origin === feed.loginOrigin
          ? { authorization: feed.authorization }
          : {}),
      },
    });
    // These stay for the life of the request: an error with no listener ends the process.
    call.on('error', reject);
    call.on('response', (response) => {
      response.on('error', () => undefined); // the pipeline reports it
      resolve(response);
    });
    call.on('close', () => reject(new Error('closed without an answer')));
    call.end();
  });
}

/** An http(s) URL without a login in it. `what` names it in the message; its text never does. */
function webUrl(value: string, base: URL | undefined, what: string): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new DesktopFeedError(`${what} is not a web address`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new DesktopFeedError(`${what} is not an http(s) address`);
  }
  if (url.username || url.password) {
    throw new DesktopFeedError(`${what} must not hold a login`);
  }
  return url;
}

/** For messages: no query string, no hash. */
function shown(url: URL): string {
  return `${url.origin}${url.pathname}`;
}

/** The code of the lowest cause (ECONNREFUSED, CERT_HAS_EXPIRED, ENOSPC), never its text. */
function errorCode(error: unknown): string {
  let code = 'connection failed';
  for (let at: unknown = error, depth = 0; at instanceof Error && depth < 5; depth += 1) {
    const own = (at as NodeJS.ErrnoException).code;
    if (typeof own === 'string') {
      code = own;
    }
    at = at.cause;
  }
  return code;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
