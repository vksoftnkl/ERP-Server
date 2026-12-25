import { resolveServerRole } from '../modules/clock/server-role';
const parseBoolean = (value: string | undefined, defaultValue = false): boolean => {
  if (value === undefined) {
    return defaultValue;
  }
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};
const parseNumber = (value: string | undefined, defaultValue: number): number => {
  if (!value) {
    return defaultValue;
  }
  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : defaultValue;
};
const buildDatabaseUrl = (): string => {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const username = encodeURIComponent(process.env.DB_USER ?? 'erp_app');
  const password = encodeURIComponent(process.env.DB_PASSWORD ?? 'erp_password');
  const host = process.env.DB_HOST ?? 'localhost';
  const port = parseNumber(process.env.DB_PORT, 5432);
  const databaseName = process.env.DB_NAME ?? 'erp_db';
  const searchParams = new URLSearchParams({ schema: 'public' });
  if (parseBoolean(process.env.DB_SSL)) {
    searchParams.set('sslmode', 'require');
  }
  return `postgresql://${username}:${password}@${host}:${port}/${databaseName}?${searchParams.toString()}`;
};
export default () => ({
  app: {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    host: process.env.HOST ?? '0.0.0.0',
    port: parseNumber(process.env.PORT, 3010),
    apiPrefix: process.env.API_PREFIX ?? 'api',
    apiVersion: process.env.API_VERSION ?? '1',
    requestBodyLimit: process.env.REQUEST_BODY_LIMIT ?? '10mb',
    logFilePath: process.env.LOG_FILE_PATH ?? 'logs/app.log',
    errorLogFilePath: process.env.ERROR_LOG_FILE_PATH ?? 'logs/error.log',
    https: {
      enabled: parseBoolean(process.env.HTTPS_ENABLED),
      certPath: process.env.HTTPS_CERT_PATH ?? '',
      keyPath: process.env.HTTPS_KEY_PATH ?? '',
      passphrase: process.env.HTTPS_PASSPHRASE ?? '',
    },
    phoneHttpEnabled: parseBoolean(process.env.PHONE_HTTP_ENABLED),
  },
  database: {
    url: buildDatabaseUrl(),
    // Optional connection string for a read-only DB role; used to execute
    // user-configured grid/dropdown SQL. Falls back to `url` (with the session
    // forced read-only) when unset.
    readOnlyUrl: process.env.DATABASE_READONLY_URL ?? '',
    // Ask NexERP only (owner D1, 13-12): the login the AI-written SQL runs under — its own
    // read-only role (nexerp_ai_reader). Never falls back to url / readOnlyUrl: empty = the AI's
    // SQL does not run at all (AIR_NOT_SET_UP).
    aiUrl: process.env.DATABASE_AI_URL?.trim() ?? '',
    host: process.env.DB_HOST ?? 'localhost',
    port: parseNumber(process.env.DB_PORT, 5432),
    username: process.env.DB_USER ?? 'erp_app',
    password: process.env.DB_PASSWORD ?? 'erp_password',
    name: process.env.DB_NAME ?? 'erp_db',
    ssl: parseBoolean(process.env.DB_SSL),
    synchronize: parseBoolean(process.env.DB_SYNC),
    logging: parseBoolean(process.env.DB_LOGGING),
  },
  throttler: {
    enabled: parseBoolean(process.env.THROTTLE_ENABLED, true),
    ttl: parseNumber(process.env.THROTTLE_TTL, 60),
    limit: parseNumber(process.env.THROTTLE_LIMIT, 10000),
  },
  auth: {
    jwtSecret: process.env.JWT_SECRET ?? '',
    accessTokenTtlSeconds: parseNumber(process.env.ACCESS_TOKEN_TTL_SECONDS, 15 * 60),
    refreshTokenTtlSeconds: parseNumber(process.env.REFRESH_TOKEN_TTL_SECONDS, 7 * 24 * 60 * 60),
  },
  redis: (() => {
    const redisUrl = process.env.REDIS_URL?.trim();
    const redisEnabled = parseBoolean(process.env.REDIS_ENABLED, Boolean(redisUrl));

    if (redisUrl) {
      const parsedRedisUrl = new URL(redisUrl);
      const databasePath = parsedRedisUrl.pathname.replace(/^\/+/, '');

      return {
        enabled: redisEnabled,
        host: parsedRedisUrl.hostname || '127.0.0.1',
        port: parseNumber(parsedRedisUrl.port, parsedRedisUrl.protocol === 'rediss:' ? 6380 : 6379),
        ttl: parseNumber(process.env.REDIS_TTL, 300),
        username: decodeURIComponent(parsedRedisUrl.username || ''),
        password: decodeURIComponent(parsedRedisUrl.password || ''),
        db: parseNumber(databasePath || undefined, 0),
        tls: parsedRedisUrl.protocol === 'rediss:',
        connectTimeoutMs: parseNumber(process.env.REDIS_CONNECT_TIMEOUT_MS, 5000),
      };
    }

    return {
      enabled: redisEnabled,
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: parseNumber(process.env.REDIS_PORT, 6379),
      ttl: parseNumber(process.env.REDIS_TTL, 300),
      username: process.env.REDIS_USERNAME ?? '',
      password: process.env.REDIS_PASSWORD ?? '',
      db: parseNumber(process.env.REDIS_DB, 0),
      tls: parseBoolean(process.env.REDIS_TLS),
      connectTimeoutMs: parseNumber(process.env.REDIS_CONNECT_TIMEOUT_MS, 5000),
    };
  })(),
  // Txn date rule plan rev 2.1 §4.0 (decision 58): SITE = a shop's own server, LIVE = the
  // online copy. Missing or unknown = SITE plus ONE warning in the boot log; boot never
  // refuses in P0 (the env values and any "mandatory" switch come with P3).
  server: {
    role: resolveServerRole(process.env.SERVER_ROLE),
  },
  // The internet time the shop server checks its own clock against at login (one-PC shop,
  // decision 13), e.g. https://<live>/api/v1/clock/time. Empty = no internet check.
  clock: {
    internetUrl: process.env.CLOCK_INTERNET_URL?.trim() ?? '',
  },
  // Offline -> cloud push (src/modules/cloud-sync). Off unless this install is
  // an offline site AND a cloud database is named; the cloud server itself
  // leaves both unset.
  cloudSync: {
    enabled: parseBoolean(process.env.CLOUD_SYNC_ENABLED),
    url: process.env.CLOUD_DATABASE_URL ?? '',
    intervalSeconds: parseNumber(process.env.CLOUD_SYNC_INTERVAL_SECONDS, 60),
    batchSize: parseNumber(process.env.CLOUD_SYNC_BATCH_SIZE, 500),
  },
  // Ask NexERP (src/modules/ai-report). The key comes from ANTHROPIC_API_KEY only and is
  // never logged; empty = not set up (asking answers AIR_NOT_SET_UP; saved reports still run,
  // on a SERVER_ROLE=SITE server with a safe DATABASE_AI_URL login).
  // AI_ALLOW_FAKE lets `ZT-FAKE:` questions use the fake client, never in production.
  ai: {
    // CLAUDE (default) writes the query; OLLAMA = a local model names a ready-made report.
    engine: process.env.AI_ENGINE?.trim().toUpperCase() === 'OLLAMA' ? 'OLLAMA' : 'CLAUDE',
    ollamaUrl: process.env.OLLAMA_URL?.trim() || 'http://127.0.0.1:11434',
    ollamaModel: process.env.OLLAMA_MODEL?.trim() || 'qwen3.5:4b',
    apiKey: process.env.ANTHROPIC_API_KEY?.trim() ?? '',
    model: process.env.AI_MODEL?.trim() || 'claude-opus-5-5',
    timeoutMs: parseNumber(process.env.AI_TIMEOUT_MS, 60000),
    allowFake: parseBoolean(process.env.AI_ALLOW_FAKE),
  },
});
