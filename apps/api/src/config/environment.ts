import Joi from 'joi';
export interface Environment {
  NODE_ENV: 'development' | 'test' | 'production'; PORT: number;
  DATABASE_URL: string; DATABASE_SSL: boolean; CORS_ORIGINS: string; SESSION_SECRET: string; BFF_SHARED_SECRET: string; WEB_ORIGIN: string; SESSION_TTL_SECONDS: number;
  DEPLOYMENT_PURPOSE: 'local' | 'staging' | 'production';
  EMAIL_DELIVERY: 'none' | 'smtp'; SMTP_HOST?: string; SMTP_PORT: number; SMTP_USER?: string; SMTP_PASSWORD?: string; EMAIL_FROM?: string; STAFF_EMAIL_FROM?: string;
  STORAGE_DRIVER: 'none' | 'local' | 'gcs'; STORAGE_LOCAL_DIR?: string; GCS_BUCKET?: string; GCS_CREDENTIALS_BASE64?: string;
  MFA_ENCRYPTION_KEY?: string; PII_ENCRYPTION_KEY?: string;
  TELEGRAM_DELIVERY: 'none' | 'bot'; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_BOT_USERNAME?: string; TELEGRAM_API_BASE: string;
  /** Section 61 (authorized 2026-12-08): Claude reads the masked text of claims-group messages the keywords flag. Without a key it stays off. */
  ANTHROPIC_API_KEY?: string; ANTHROPIC_API_BASE: string;
  /** Section 71 part 2: read-only Google Workspace checks with a service account's key (base64 JSON) for the company domain. Without both, nothing calls Google. */
  GOOGLE_SERVICE_ACCOUNT_KEY_BASE64?: string; GOOGLE_WORKSPACE_DOMAIN?: string; GOOGLE_API_BASE: string;
  /** Section 71 part 1: Sign in with Google for staff, an OAuth client (Web application, Internal) of the company domain. Without both, it is off. */
  GOOGLE_OAUTH_CLIENT_ID?: string; GOOGLE_OAUTH_CLIENT_SECRET?: string; GOOGLE_OIDC_BASE: string;
  /** Section 75: 32 random bytes (base64) that encrypt each MC connection's service account key and OAuth secret at rest. Without it, MC connections can't be added. */
  GOOGLE_KEYS_ENCRYPTION_KEY?: string;
  /** Section 82: 32 random bytes (base64) keying the hash of a phone an applicant was stopped on, so the number can't be read back. Required in production; development and tests use a fixed fictional key. */
  PHONE_HASH_KEY?: string;
  /** Section 71 part B: Delete may move the Drive files to the manager first (Google's Data Transfer, an admin role for the whole organization). Off: Delete deletes the files with the account. */
  GOOGLE_DRIVE_TRANSFER: boolean;
  /**
   * Section 85 (option A, approved Dec 21, 2026): read-only checks of the main company's RingCentral account, through a
   * private server-only JWT app made by a view-only integration user. All three or none; without them nothing calls RingCentral.
   */
  RINGCENTRAL_CLIENT_ID?: string; RINGCENTRAL_CLIENT_SECRET?: string; RINGCENTRAL_JWT?: string; RINGCENTRAL_API_BASE: string;
  /** The test users' emails (comma-separated), the only users read: required on staging with the credentials, refused in production. */
  RINGCENTRAL_ONLY_EMAILS?: string;
  /** Section 89: encrypts other MCs' RingCentral secrets and JWTs in the database; without it, adding an MC's account is refused. */
  RINGCENTRAL_KEYS_ENCRYPTION_KEY?: string;
}
/** Decodes the base64 service-account key; null when it is not a usable service-account JSON. Never logs it. */
export function serviceAccountCredentials(encoded: string): ServiceAccountKey | null {
  return serviceAccountKey(Buffer.from(encoded, 'base64').toString('utf8'));
}
export interface ServiceAccountKey { client_email: string; private_key: string; project_id?: string; private_key_id?: string }
/** The same, from the key file's JSON text (section 75: an MC's key pasted or uploaded in Settings). Never logs it. */
export function serviceAccountKey(json: string): ServiceAccountKey | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const key = parsed as Record<string, unknown>;
    return key.type === 'service_account' && typeof key.client_email === 'string' && typeof key.private_key === 'string'
      ? { client_email: key.client_email, private_key: key.private_key, ...(typeof key.project_id === 'string' ? { project_id: key.project_id } : {}),
        ...(typeof key.private_key_id === 'string' ? { private_key_id: key.private_key_id } : {}) } : null;
  } catch { return null; }
}
/** Whether a base64 key's bytes equal any of the other secrets, read as text or as base64. */
function sameKey(key: string, others: (string | undefined)[]) {
  const bytes = Buffer.from(key, 'base64');
  return others.some(other => !!other && (other === key || Buffer.from(other, 'base64').equals(bytes)));
}
// Messages name settings and rules only, never values, so operators can safely see them in deploy logs.
export class EnvironmentError extends Error {}
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];
const TELEGRAM_API = 'https://api.telegram.org';
export const ANTHROPIC_API = 'https://api.anthropic.com';
export const GOOGLE_API = 'https://admin.googleapis.com';
/** RingCentral's production API (section 85); outside production only a localhost fake. */
export const RINGCENTRAL_API = 'https://platform.ringcentral.com';
/** The test users' emails in RINGCENTRAL_ONLY_EMAILS, lower case, without repeats; [] when none. */
export function ringCentralOnlyEmails(value: string | undefined): string[] {
  return [...new Set((value ?? '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean))];
}
/** Google's OpenID Connect issuer; outside production a localhost fake stands in (its own issuer, token and keys). */
export const GOOGLE_OIDC = 'https://accounts.google.com';
// Settings of the retired fictional demo deployment. Their presence means a service still configured for it.
const RETIRED_DEMO_SETTINGS = ['DEMO_EMAIL_MODE', 'DEMO_STARTER_MODE', 'DEMO_FICTIONAL_DATA_ONLY', 'DEMO_DEPLOYMENT_ID', 'DEMO_MAILBOX_KEY'];
// One address, optionally with a display name: "Name <a@b>" or "a@b". No line breaks, lists or nested addresses.
const SENDER = /^(?:[^<>@\r\n,;"]*<[^<>@\s,;"]+@[^<>@\s,;"]+>|[^<>@\s,;"]+@[^<>@\s,;"]+)$/;
/** The bare, lower-case address of a sender such as "Name <a@b>" or "a@b". */
const senderAddress = (sender?: string) => (sender?.match(/<([^>]+)>\s*$/)?.[1] ?? sender ?? '').trim().toLowerCase();
// URL accepts wildcard hosts such as https://*.example.test; origins must name a literal host or IP address.
const LITERAL_HOST = /^([a-z0-9-]+\.)*[a-z0-9-]+$|^\[[0-9a-f:.]+\]$/;
// Comma-separated exact HTTP(S) origins (no path, wildcard or trailing slash), normalized without spaces.
const originList = (value: string, helpers: Joi.CustomHelpers) => {
  try {
    const origins = value.split(',').map((origin) => origin.trim());
    if (origins.length > 10 || new Set(origins).size !== origins.length || origins.some((origin) => {
      const url = new URL(origin);
      return !['http:', 'https:'].includes(url.protocol) || url.origin !== origin || !LITERAL_HOST.test(url.hostname);
    })) return helpers.error('any.invalid');
    return origins.join(',');
  } catch { return helpers.error('any.invalid'); }
};
// pg merges these connection-string parameters over the explicit ssl object, which could silently weaken certificate
// verification. TLS is configured only through DATABASE_SSL.
export const DATABASE_URL_TLS_PARAMETERS = ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'sslpassword', 'sslaccept'];
export const hasDatabaseUrlTlsOverride = (url: URL) => DATABASE_URL_TLS_PARAMETERS.some(key => url.searchParams.has(key));
/** Local hosts and dotless private-network names (such as Render's internal dpg-xxxx-a); DNS names and IP addresses are external. */
export function isPrivateDatabaseHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '');
  return LOCAL_HOSTS.includes(host) || /^[a-z0-9-]+$/i.test(host);
}
/** Browser origins allowed to send credentialed mutations. The first is the primary origin used in emailed links. */
export const webOrigins = (env: Pick<Environment, 'WEB_ORIGIN'>) => env.WEB_ORIGIN.split(',');
const schema = Joi.object({
  EMAIL_DELIVERY: Joi.string().valid('none', 'smtp').default('none'),
  SMTP_HOST: Joi.string().hostname().empty(''),
  SMTP_PORT: Joi.number().port().default(465),
  SMTP_USER: Joi.string().max(254).empty(''),
  SMTP_PASSWORD: Joi.string().max(256).empty(''),
  EMAIL_FROM: Joi.string().trim().max(320).pattern(SENDER).empty(''),
  // Sender of staff two-step verification codes (an alias the SMTP mailbox may send as); email codes are off without it.
  STAFF_EMAIL_FROM: Joi.string().trim().max(320).pattern(SENDER).empty(''),
  STORAGE_DRIVER: Joi.string().valid('none', 'local', 'gcs').default('none'),
  STORAGE_LOCAL_DIR: Joi.string().max(500).empty(''),
  // Bucket naming rules: 3–63 lowercase letters, digits, dashes, underscores or dots.
  GCS_BUCKET: Joi.string().pattern(/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/).empty(''),
  GCS_CREDENTIALS_BASE64: Joi.string().base64().max(20000).empty(''),
  // 32 random bytes, base64. Encrypts staff TOTP secrets at rest; MfaService requires it in production.
  MFA_ENCRYPTION_KEY: Joi.string().base64().empty(''),
  // 32 random bytes, base64. Encrypts driver SSNs at rest; without it, SSN entry and viewing fail closed (the API still starts).
  PII_ENCRYPTION_KEY: Joi.string().base64().empty(''),
  // Applicant status updates by Telegram through the company bot (polled on demand; no webhook).
  TELEGRAM_DELIVERY: Joi.string().valid('none', 'bot').default('none'),
  TELEGRAM_BOT_TOKEN: Joi.string().pattern(/^\d{5,15}:[A-Za-z0-9_-]{30,64}$/).empty(''),
  TELEGRAM_BOT_USERNAME: Joi.string().pattern(/^[A-Za-z0-9_]{3,29}[Bb][Oo][Tt]$/).empty(''),
  TELEGRAM_API_BASE: Joi.string().uri({ scheme: ['http', 'https'] }).default(TELEGRAM_API),
  ANTHROPIC_API_KEY: Joi.string().pattern(/^[A-Za-z0-9_-]{20,200}$/).empty(''),
  ANTHROPIC_API_BASE: Joi.string().uri({ scheme: ['http', 'https'] }).default(ANTHROPIC_API),
  GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: Joi.string().base64().max(20000).empty(''),
  GOOGLE_WORKSPACE_DOMAIN: Joi.string().lowercase().pattern(/^([a-z0-9-]+\.)+[a-z]{2,}$/).max(200).empty(''),
  GOOGLE_API_BASE: Joi.string().uri({ scheme: ['http', 'https'] }).default(GOOGLE_API),
  GOOGLE_OAUTH_CLIENT_ID: Joi.string().pattern(/^[A-Za-z0-9._-]{10,200}$/).empty(''),
  GOOGLE_OAUTH_CLIENT_SECRET: Joi.string().pattern(/^[A-Za-z0-9._-]{10,200}$/).empty(''),
  GOOGLE_OIDC_BASE: Joi.string().uri({ scheme: ['http', 'https'] }).default(GOOGLE_OIDC),
  // 32 random bytes, base64. Encrypts MC connections' Google keys and OAuth secrets (section 75); without it, adding one is refused.
  GOOGLE_KEYS_ENCRYPTION_KEY: Joi.string().base64().empty(''),
  PHONE_HASH_KEY: Joi.string().base64().empty(''),
  GOOGLE_DRIVE_TRANSFER: Joi.boolean().default(false),
  RINGCENTRAL_CLIENT_ID: Joi.string().pattern(/^[A-Za-z0-9._-]{10,200}$/).empty(''),
  RINGCENTRAL_CLIENT_SECRET: Joi.string().pattern(/^[A-Za-z0-9._~+/=-]{10,200}$/).empty(''),
  // A JWT: three base64url parts.
  RINGCENTRAL_JWT: Joi.string().pattern(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/).max(8000).empty(''),
  RINGCENTRAL_API_BASE: Joi.string().uri({ scheme: ['http', 'https'] }).default(RINGCENTRAL_API),
  RINGCENTRAL_ONLY_EMAILS: Joi.string().max(2000).empty(''),
  // 32 random bytes, base64. Encrypts MC connections' RingCentral secrets and JWTs (section 89); without it, adding one is refused.
  RINGCENTRAL_KEYS_ENCRYPTION_KEY: Joi.string().base64().empty(''),
  DEPLOYMENT_PURPOSE: Joi.string().valid('local', 'staging', 'production'),
  SESSION_SECRET: Joi.string().min(32).required(),
  BFF_SHARED_SECRET: Joi.string().min(32).required(),
  SESSION_TTL_SECONDS: Joi.number().integer().min(60).max(86400).default(28800),
  WEB_ORIGIN: Joi.string().required().custom(originList),
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(4000),
  DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }).required(),
  DATABASE_SSL: Joi.boolean().default(false),
  CORS_ORIGINS: Joi.string().required().custom(originList),
}).unknown(true);
export function validateEnvironment(input: Record<string, unknown>): Environment {
  if (input.DEPLOYMENT_PURPOSE === 'demo' || RETIRED_DEMO_SETTINGS.some(key => ![undefined, null, '', false, 'false'].includes(input[key] as string))) {
    throw new EnvironmentError(`The fictional demo deployment was retired. Remove DEPLOYMENT_PURPOSE=demo and ${RETIRED_DEMO_SETTINGS.join('/')} and use a fresh production database.`);
  }
  const { value, error } = schema.validate(input, { abortEarly: false });
  if (error) throw new EnvironmentError(`Invalid environment: ${error.details.map((detail) => `${detail.path.join('.')} (${detail.type})`).join('; ')}`);
  const env = value as Environment;
  env.DEPLOYMENT_PURPOSE ??= env.NODE_ENV === 'production' ? 'production' : 'local';
  const database = new URL(env.DATABASE_URL);
  if (hasDatabaseUrlTlsOverride(database)) throw new EnvironmentError(`Remove ${DATABASE_URL_TLS_PARAMETERS.join('/')} parameters from DATABASE_URL and configure TLS with DATABASE_SSL`);
  // External DNS names and IP addresses need verified TLS; only localhost and dotless private-network hosts may skip it.
  if (env.NODE_ENV === 'production' && !env.DATABASE_SSL && !isPrivateDatabaseHost(database.hostname)) throw new EnvironmentError('Production DATABASE_URL hosts outside the private network require DATABASE_SSL=true');
  if (env.SESSION_SECRET === env.BFF_SHARED_SECRET) throw new EnvironmentError('Session and BFF secrets must differ');
  if (env.NODE_ENV === 'production' && webOrigins(env).some(origin => !origin.startsWith('https://'))) throw new EnvironmentError('Production WEB_ORIGIN values must all use HTTPS');
  if (env.NODE_ENV === 'production' && env.DEPLOYMENT_PURPOSE === 'local') throw new EnvironmentError('Hosted runtime must have an explicit production or staging purpose');
  // Staging is a hosted copy for staff testing: production rules (HTTPS, real TLS email) with its own database and secrets.
  if (env.DEPLOYMENT_PURPOSE === 'staging' && env.NODE_ENV !== 'production') throw new EnvironmentError('DEPLOYMENT_PURPOSE=staging is hosted and requires NODE_ENV=production');
  if (env.EMAIL_DELIVERY === 'smtp') {
    if (!env.SMTP_HOST || !env.EMAIL_FROM) throw new EnvironmentError('SMTP delivery requires SMTP_HOST and a valid EMAIL_FROM');
    if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) throw new EnvironmentError('SMTP_USER and SMTP_PASSWORD must be set together');
    // Staff codes must never come from the applicant (onboarding) address.
    if (env.STAFF_EMAIL_FROM && senderAddress(env.STAFF_EMAIL_FROM) === senderAddress(env.EMAIL_FROM)) throw new EnvironmentError('STAFF_EMAIL_FROM must be a different address from EMAIL_FROM');
    if (env.NODE_ENV !== 'production') {
      // Development and tests use fictional data only: never a real mail server, only a local inbox such as Mailpit.
      if (!LOCAL_HOSTS.includes(env.SMTP_HOST)) throw new EnvironmentError('Outside production, SMTP may only target a local test inbox on localhost');
    } else if (!env.SMTP_USER || ![465, 587].includes(env.SMTP_PORT)) {
      throw new EnvironmentError('Production SMTP requires authentication on TLS port 465 or 587');
    }
  }
  // Applicant photos and signed documents: a private Google Cloud Storage bucket in production, a local
  // folder for fictional development data. The API server (StorageService) refuses production without gcs;
  // operator CLIs that never touch files share this validation and do not need storage settings.
  if (env.NODE_ENV === 'production' ? env.STORAGE_DRIVER === 'local' : env.STORAGE_DRIVER === 'gcs') {
    throw new EnvironmentError(env.NODE_ENV === 'production' ? 'Production storage must use STORAGE_DRIVER=gcs' : 'Outside production, STORAGE_DRIVER may only be local or none');
  }
  if (env.STORAGE_DRIVER === 'gcs' && (!env.GCS_BUCKET || !env.GCS_CREDENTIALS_BASE64 || !serviceAccountCredentials(env.GCS_CREDENTIALS_BASE64))) {
    throw new EnvironmentError('STORAGE_DRIVER=gcs requires GCS_BUCKET and GCS_CREDENTIALS_BASE64 (a base64-encoded service-account JSON key)');
  }
  if (env.MFA_ENCRYPTION_KEY && Buffer.from(env.MFA_ENCRYPTION_KEY, 'base64').length !== 32) throw new EnvironmentError('MFA_ENCRYPTION_KEY must be 32 random bytes encoded as base64');
  if (env.MFA_ENCRYPTION_KEY && [env.SESSION_SECRET, env.BFF_SHARED_SECRET].includes(env.MFA_ENCRYPTION_KEY)) throw new EnvironmentError('MFA_ENCRYPTION_KEY must differ from the session and BFF secrets');
  if (env.PII_ENCRYPTION_KEY && Buffer.from(env.PII_ENCRYPTION_KEY, 'base64').length !== 32) throw new EnvironmentError('PII_ENCRYPTION_KEY must be 32 random bytes encoded as base64');
  if (env.PII_ENCRYPTION_KEY && [env.SESSION_SECRET, env.BFF_SHARED_SECRET, env.MFA_ENCRYPTION_KEY].includes(env.PII_ENCRYPTION_KEY)) throw new EnvironmentError('PII_ENCRYPTION_KEY must differ from the session, BFF and MFA secrets');
  if (env.GOOGLE_KEYS_ENCRYPTION_KEY && Buffer.from(env.GOOGLE_KEYS_ENCRYPTION_KEY, 'base64').length !== 32) throw new EnvironmentError('GOOGLE_KEYS_ENCRYPTION_KEY must be 32 random bytes encoded as base64');
  // Compared as bytes, so the same key written another way (no padding) still counts as the same.
  if (env.GOOGLE_KEYS_ENCRYPTION_KEY && sameKey(env.GOOGLE_KEYS_ENCRYPTION_KEY, [env.SESSION_SECRET, env.BFF_SHARED_SECRET, env.MFA_ENCRYPTION_KEY, env.PII_ENCRYPTION_KEY])) throw new EnvironmentError('GOOGLE_KEYS_ENCRYPTION_KEY must differ from the session, BFF, MFA and PII secrets');
  // Section 82: a hosted API doesn't start without it, so stopped phones are never hashed with a key anyone could know.
  if (env.NODE_ENV === 'production' && !env.PHONE_HASH_KEY) throw new EnvironmentError('PHONE_HASH_KEY is required: 32 random bytes encoded as base64');
  if (env.PHONE_HASH_KEY && Buffer.from(env.PHONE_HASH_KEY, 'base64').length !== 32) throw new EnvironmentError('PHONE_HASH_KEY must be 32 random bytes encoded as base64');
  if (env.PHONE_HASH_KEY && sameKey(env.PHONE_HASH_KEY, [env.SESSION_SECRET, env.BFF_SHARED_SECRET, env.MFA_ENCRYPTION_KEY, env.PII_ENCRYPTION_KEY, env.GOOGLE_KEYS_ENCRYPTION_KEY])) throw new EnvironmentError('PHONE_HASH_KEY must differ from every other key and secret');
  if (env.RINGCENTRAL_KEYS_ENCRYPTION_KEY && Buffer.from(env.RINGCENTRAL_KEYS_ENCRYPTION_KEY, 'base64').length !== 32) throw new EnvironmentError('RINGCENTRAL_KEYS_ENCRYPTION_KEY must be 32 random bytes encoded as base64');
  if (env.RINGCENTRAL_KEYS_ENCRYPTION_KEY && sameKey(env.RINGCENTRAL_KEYS_ENCRYPTION_KEY, [env.SESSION_SECRET, env.BFF_SHARED_SECRET, env.MFA_ENCRYPTION_KEY, env.PII_ENCRYPTION_KEY, env.GOOGLE_KEYS_ENCRYPTION_KEY, env.PHONE_HASH_KEY])) throw new EnvironmentError('RINGCENTRAL_KEYS_ENCRYPTION_KEY must differ from every other key and secret');
  if (env.STORAGE_DRIVER === 'local' && !env.STORAGE_LOCAL_DIR) throw new EnvironmentError('STORAGE_DRIVER=local requires STORAGE_LOCAL_DIR');
  if (env.TELEGRAM_DELIVERY === 'bot') {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_BOT_USERNAME) throw new EnvironmentError('TELEGRAM_DELIVERY=bot requires TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME');
    // Like SMTP: production talks only to Telegram; development and tests only to a local fake API.
    const host = new URL(env.TELEGRAM_API_BASE).hostname.replace(/^\[|\]$/g, '');
    if (env.NODE_ENV === 'production' ? env.TELEGRAM_API_BASE !== TELEGRAM_API : !LOCAL_HOSTS.includes(host)) {
      throw new EnvironmentError(env.NODE_ENV === 'production' ? 'Production TELEGRAM_API_BASE must be the Telegram Bot API' : 'Outside production, TELEGRAM_API_BASE may only target a local test server on localhost');
    }
  }
  if (env.ANTHROPIC_API_KEY) {
    // Like Telegram: production talks only to Anthropic; development and tests only to a local fake API.
    const host = new URL(env.ANTHROPIC_API_BASE).hostname.replace(/^\[|\]$/g, '');
    if (env.NODE_ENV === 'production' ? env.ANTHROPIC_API_BASE !== ANTHROPIC_API : !LOCAL_HOSTS.includes(host)) {
      throw new EnvironmentError(env.NODE_ENV === 'production' ? 'Production ANTHROPIC_API_BASE must be the Anthropic API' : 'Outside production, ANTHROPIC_API_BASE may only target a local test server on localhost');
    }
  }
  if (env.GOOGLE_OAUTH_CLIENT_ID || env.GOOGLE_OAUTH_CLIENT_SECRET) {
    if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET) throw new EnvironmentError('GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET must be set together');
    // Sign in with Google accepts only the company domain (hd), so it needs the domain.
    if (!env.GOOGLE_WORKSPACE_DOMAIN) throw new EnvironmentError('GOOGLE_OAUTH_CLIENT_ID needs GOOGLE_WORKSPACE_DOMAIN');
    const host = new URL(env.GOOGLE_OIDC_BASE).hostname.replace(/^\[|\]$/g, '');
    if (env.NODE_ENV === 'production' ? env.GOOGLE_OIDC_BASE !== GOOGLE_OIDC : !LOCAL_HOSTS.includes(host)) {
      throw new EnvironmentError(env.NODE_ENV === 'production' ? 'Production GOOGLE_OIDC_BASE must be Google' : 'Outside production, GOOGLE_OIDC_BASE may only target a local test server on localhost');
    }
  }
  // The domain serves the checks (with the service account key) and Sign in with Google (with the OAuth client).
  if (env.GOOGLE_WORKSPACE_DOMAIN && !env.GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 && !env.GOOGLE_OAUTH_CLIENT_ID) throw new EnvironmentError('GOOGLE_WORKSPACE_DOMAIN needs GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 (the checks) or GOOGLE_OAUTH_CLIENT_ID (Sign in with Google)');
  if (env.GOOGLE_SERVICE_ACCOUNT_KEY_BASE64) {
    if (!env.GOOGLE_WORKSPACE_DOMAIN) throw new EnvironmentError('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 and GOOGLE_WORKSPACE_DOMAIN must be set together');
    if (!serviceAccountCredentials(env.GOOGLE_SERVICE_ACCOUNT_KEY_BASE64)) throw new EnvironmentError('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 must be a base64 service account key');
    if (env.GCS_CREDENTIALS_BASE64 === env.GOOGLE_SERVICE_ACCOUNT_KEY_BASE64) throw new EnvironmentError('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 must differ from the storage key');
    // Like Claude: production reads only Google; development and tests only a local fake API.
    const host = new URL(env.GOOGLE_API_BASE).hostname.replace(/^\[|\]$/g, '');
    if (env.NODE_ENV === 'production' ? env.GOOGLE_API_BASE !== GOOGLE_API : !LOCAL_HOSTS.includes(host)) {
      throw new EnvironmentError(env.NODE_ENV === 'production' ? 'Production GOOGLE_API_BASE must be the Google Admin API' : 'Outside production, GOOGLE_API_BASE may only target a local test server on localhost');
    }
  }
  // Section 85: RingCentral's credential is all three settings or none.
  const ringCentral = [env.RINGCENTRAL_CLIENT_ID, env.RINGCENTRAL_CLIENT_SECRET, env.RINGCENTRAL_JWT].filter(Boolean).length;
  if (ringCentral > 0 && ringCentral < 3) throw new EnvironmentError('RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT must be set together');
  const onlyEmails = ringCentralOnlyEmails(env.RINGCENTRAL_ONLY_EMAILS);
  if (onlyEmails.length > 20 || onlyEmails.some(email => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email))) throw new EnvironmentError('RINGCENTRAL_ONLY_EMAILS must be a comma-separated list of up to 20 emails');
  // Staging never reads a real account unfiltered: only the listed test users, so no other staff member's details reach it.
  if (ringCentral === 3 && env.DEPLOYMENT_PURPOSE === 'staging' && !onlyEmails.length) throw new EnvironmentError('On staging, RINGCENTRAL_ONLY_EMAILS (the test users) is required with the RingCentral credentials');
  // Production reads every user: a list there would leave everyone else unchecked.
  if (onlyEmails.length && env.DEPLOYMENT_PURPOSE === 'production') throw new EnvironmentError('RINGCENTRAL_ONLY_EMAILS is for staging and local testing only');
  if (ringCentral === 3) {
    if (env.RINGCENTRAL_CLIENT_SECRET === env.RINGCENTRAL_CLIENT_ID) throw new EnvironmentError('RINGCENTRAL_CLIENT_SECRET must differ from RINGCENTRAL_CLIENT_ID');
    // Like Google: production reads only RingCentral; development and tests only a local fake API.
    const host = new URL(env.RINGCENTRAL_API_BASE).hostname.replace(/^\[|\]$/g, '');
    if (env.NODE_ENV === 'production' ? env.RINGCENTRAL_API_BASE !== RINGCENTRAL_API : !LOCAL_HOSTS.includes(host)) {
      throw new EnvironmentError(env.NODE_ENV === 'production' ? 'Production RINGCENTRAL_API_BASE must be the RingCentral API' : 'Outside production, RINGCENTRAL_API_BASE may only target a local test server on localhost');
    }
  }
  return env;
}
