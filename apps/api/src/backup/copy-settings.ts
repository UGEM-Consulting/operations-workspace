import { DATABASE_URL_TLS_PARAMETERS, hasDatabaseUrlTlsOverride, isPrivateDatabaseHost, serviceAccountCredentials, type ServiceAccountKey } from '../config/environment';

/**
 * Section 97: the settings of the nightly copy, a separate job on Render. It has its own few and never the API's secrets, so it
 * doesn't use validateEnvironment, which asks for those. Messages name a setting, never its value.
 */
export class CopySettingsError extends Error {}
export interface CopySettings {
  database: { host: string; port: string; user: string; password: string; name: string; ssl: boolean };
  /** The two people's age public keys: they lock a copy and can't open one. Null: not two different valid keys. */
  publicKeys: [string, string] | null;
  bucket: string;
  credentials: ServiceAccountKey;
}

/** Only the kind age makes since 1.4.0. It warns about the older, short one (age1 and 58 characters) and later versions will refuse to lock with it. */
const PUBLIC_KEY = /^age1pq1[02-9ac-hj-np-z]{1952}$/;

function twoKeys(value: string | undefined): [string, string] | null {
  const keys = (value ?? '').split(',').map(key => key.trim()).filter(Boolean);
  return keys.length === 2 && keys[0] !== keys[1] && keys.every(key => PUBLIC_KEY.test(key)) ? [keys[0], keys[1]] : null;
}

function database(input: NodeJS.ProcessEnv): CopySettings['database'] {
  let url: URL;
  try { url = new URL(input.DATABASE_URL ?? ''); } catch { throw new CopySettingsError('DATABASE_URL is missing or isn’t an address.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || url.pathname.length < 2) throw new CopySettingsError('DATABASE_URL isn’t a full PostgreSQL address.');
  if (hasDatabaseUrlTlsOverride(url)) throw new CopySettingsError(`Remove ${DATABASE_URL_TLS_PARAMETERS.join('/')} from DATABASE_URL and use DATABASE_SSL.`);
  const ssl = input.DATABASE_SSL === 'true';
  if (!ssl && !isPrivateDatabaseHost(url.hostname)) throw new CopySettingsError('A database outside Render’s private network needs DATABASE_SSL=true.');
  return { host: url.hostname.replace(/^\[|\]$/g, ''), port: url.port || '5432', user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), name: decodeURIComponent(url.pathname.slice(1)), ssl };
}

function credentials(value: string | undefined): CopySettings['credentials'] {
  const key = serviceAccountCredentials(value ?? '');
  if (key) return key;
  throw new CopySettingsError('BACKUP_CREDENTIALS_BASE64 is missing or isn’t a Google key file in base64.');
}

/** Throws CopySettingsError when the job can't even start; wrong public keys are left for the job to record on System health. */
export function copySettings(input: NodeJS.ProcessEnv): CopySettings {
  const bucket = (input.BACKUP_BUCKET ?? '').trim();
  if (!bucket) throw new CopySettingsError('BACKUP_BUCKET is missing.');
  return { database: database(input), publicKeys: twoKeys(input.BACKUP_PUBLIC_KEYS), bucket, credentials: credentials(input.BACKUP_CREDENTIALS_BASE64) };
}

/** What the PostgreSQL tools get: the database's address, never on the command line, and none of the job's other settings. */
export function toolEnvironment({ database: db }: Pick<CopySettings, 'database'>, input: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { PATH: input.PATH, SystemRoot: input.SystemRoot, PGHOST: db.host, PGPORT: db.port, PGUSER: db.user, PGPASSWORD: db.password, PGDATABASE: db.name, PGCONNECT_TIMEOUT: '30',
    ...(db.ssl ? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' } : { PGSSLMODE: 'prefer' }) };
}
