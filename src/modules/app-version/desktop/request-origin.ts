import type { Request } from 'express';

/** What is needed of a request to name a download address for it. */
export interface UpdateRequest {
  /** `https://host:port` the client called, or null. */
  origin: string | null;
  /** X-Device-Os */
  deviceOs: string | null;
}

const HOST = /^(?:[A-Za-z0-9._-]+|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/;

/** Protocol + Host header; null when the Host header is missing or not a plain host[:port]. */
export function requestOriginOf(request: Pick<Request, 'headers' | 'protocol'>): string | null {
  const host = request.headers.host;
  return host && HOST.test(host) ? `${request.protocol}://${host}` : null;
}
