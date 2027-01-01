import * as Joi from 'joi';
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  HOST: Joi.string().trim().default('0.0.0.0'),
  PORT: Joi.number().port().default(3000),
  API_PREFIX: Joi.string().default('api'),
  CORS_ORIGINS: Joi.string().allow('').default(''),
  CORS_CREDENTIALS: Joi.boolean().optional(),
  REQUEST_BODY_LIMIT: Joi.string().trim().default('10mb'),
  LOG_FILE_PATH: Joi.string().default('logs/app.log'),
  ERROR_LOG_FILE_PATH: Joi.string().default('logs/error.log'),
  HTTPS_ENABLED: Joi.boolean().default(false),
  HTTPS_CERT_PATH: Joi.when('HTTPS_ENABLED', {
    is: true,
    then: Joi.string().trim().required(),
    otherwise: Joi.string().trim().allow('').default(''),
  }),
  HTTPS_KEY_PATH: Joi.when('HTTPS_ENABLED', {
    is: true,
    then: Joi.string().trim().required(),
    otherwise: Joi.string().trim().allow('').default(''),
  }),
  HTTPS_PASSPHRASE: Joi.string().allow('').default(''),
  // VKSMAN phones on the office LAN can't trust a self-made HTTPS certificate. true = the
  // HTTPS port (PORT) also answers plain HTTP, for the phone's routes only
  // (src/common/phone-http). It replaced the separate MOBILE_HTTP_PORT (2026-11-18).
  PHONE_HTTP_ENABLED: Joi.boolean().default(false),
  // Part B. This backend's build comes from build-info.json in the package
  // (Step 4, written by CI); APP_VERSION / APP_BUILD / APP_COMMIT override it
  // (the cloud). A start on a new build logs every user out, loads compat.json
  // into the build policy and imports releases.json into app_release (skip that
  // with APP_RELEASES_IMPORT=false on the release-registry backend). The three
  // files sit beside package.json / the exe, or in APP_PACKAGE_DIR. Plain
  // strings on purpose: a bad value must not stop the boot. (OPS_API_KEY is
  // gone: the release routes take a JWT. A leftover value is ignored.)
  APP_VERSION: Joi.string().allow('').optional(),
  APP_BUILD: Joi.string().allow('').optional(),
  APP_COMMIT: Joi.string().allow('').optional(),
  APP_PACKAGE_DIR: Joi.string().allow('').optional(),
  APP_RELEASES_IMPORT: Joi.string().allow('').optional(),
  // Desktop self-update: the folder of the desktop zip the tills download
  // (empty = desktop-releases beside package.json / the exe).
  DESKTOP_RELEASE_DIR: Joi.string().allow('').optional(),
  DATABASE_URL: Joi.string()
    .uri({
      scheme: ['postgres', 'postgresql'],
    })
    .optional(),
  DATABASE_READONLY_URL: Joi.string()
    .uri({
      scheme: ['postgres', 'postgresql'],
    })
    .allow('')
    .optional(),
  // Ask NexERP: the AI's own read-only DB login (owner D1). Optional; unset = AI SQL is off.
  DATABASE_AI_URL: Joi.string()
    .uri({
      scheme: ['postgres', 'postgresql'],
    })
    .allow('')
    .optional(),
  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().port().default(5432),
  DB_USER: Joi.string().default('erp_app'),
  DB_PASSWORD: Joi.string().default('erp_password'),
  DB_NAME: Joi.string().default('erp_db'),
  DB_SSL: Joi.boolean().default(false),
  DB_SYNC: Joi.boolean().default(false),
  DB_LOGGING: Joi.boolean().default(false),
  // Startup database tasks (src/database/seed/startup-seed.ts).
  DB_AUTO_MIGRATE: Joi.boolean().default(false),
  // No default on purpose: unset means "on in production, off elsewhere".
  DB_AUTO_SEED: Joi.boolean().optional(),
  DB_SEED_FAIL_FAST: Joi.boolean().default(false),
  DB_SEED_LOCK_TIMEOUT_SECONDS: Joi.number().integer().min(1).default(60),
  // Offline -> cloud sync (src/modules/cloud-sync).
  CLOUD_SYNC_ENABLED: Joi.boolean().default(false),
  CLOUD_DATABASE_URL: Joi.when('CLOUD_SYNC_ENABLED', {
    is: true,
    then: Joi.string()
      .uri({ scheme: ['postgres', 'postgresql'] })
      .required(),
    otherwise: Joi.string().allow('').optional(),
  }),
  CLOUD_SYNC_INTERVAL_SECONDS: Joi.number().integer().min(5).default(60),
  CLOUD_SYNC_BATCH_SIZE: Joi.number().integer().min(1).max(10000).default(500),
  // WhatsApp option B (src/modules/whatsapp): VK's wa-relay, and the key that encrypts the
  // relay install key at rest (WA_CRED_KEY: 32 bytes, 64 hex). All optional: a server
  // without them answers WA_RELAY_NOT_SET / WA_KEY_MISSING on activation. WA_POLL_IN_TEST=1
  // runs the relay poller under NODE_ENV=test.
  WA_RELAY_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .allow('')
    .optional(),
  WA_CRED_KEY: Joi.string().allow('').optional(),
  WA_CRED_KEY_VERSION: Joi.number().integer().min(1).max(32767).empty('').optional(),
  WA_POLL_IN_TEST: Joi.string().allow('').optional(),
  JWT_SECRET: Joi.when('NODE_ENV', {
    is: 'test',
    then: Joi.string().min(16).default('test-jwt-secret-change-me'),
    otherwise: Joi.string().min(16).required(),
  }),
  ACCESS_TOKEN_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .default(15 * 60),
  REFRESH_TOKEN_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .default(7 * 24 * 60 * 60),
  THROTTLE_ENABLED: Joi.boolean().default(true),
  THROTTLE_TTL: Joi.number().integer().min(1).default(60),
  THROTTLE_LIMIT: Joi.number().integer().min(1).default(100),
  REDIS_ENABLED: Joi.boolean().default(false),
  REDIS_URL: Joi.string()
    .uri({
      scheme: ['redis', 'rediss'],
    })
    .allow('')
    .optional(),
  REDIS_HOST: Joi.string().default('127.0.0.1'),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_TTL: Joi.number().integer().min(1).default(3600),
  REDIS_USERNAME: Joi.string().allow('').default(''),
  REDIS_PASSWORD: Joi.string().allow('').default(''),
  REDIS_DB: Joi.number().integer().min(0).default(0),
  REDIS_TLS: Joi.boolean().default(false),
  REDIS_CONNECT_TIMEOUT_MS: Joi.number().integer().min(100).default(5000),
  // Txn date rule P0 (src/modules/clock). Plain strings on purpose: a bad value must not stop
  // the boot (SERVER_ROLE: anything but SITE / LIVE runs as SITE with a warning, decision 58).
  SERVER_ROLE: Joi.string().allow('').optional(),
  // Which server sends the e-invoices of a branch is told by the machine's own id with its database
  // (modules/gst/gst-sender.service.ts). This replaces it, on a machine whose id is not its own.
  GST_SERVER_KEY: Joi.string().allow('').optional(),
  CLOCK_INTERNET_URL: Joi.string().allow('').optional(),
  // Ask NexERP — all optional; no key = asking is "not set up".
  ANTHROPIC_API_KEY: Joi.string().allow('').optional(),
  AI_ENGINE: Joi.string().trim().uppercase().valid('CLAUDE', 'OLLAMA').empty('').optional(),
  OLLAMA_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .empty('')
    .optional(),
  OLLAMA_MODEL: Joi.string().allow('').optional(),
  AI_MODEL: Joi.string().allow('').optional(),
  AI_TIMEOUT_MS: Joi.number().integer().min(5000).max(600000).empty('').optional(),
  AI_ALLOW_FAKE: Joi.boolean().empty('').optional(),
});
