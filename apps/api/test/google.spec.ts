import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { validateEnvironment } from '../src/config/environment';
import { readUser } from '../src/modules/google/google.client';
import { signInDay } from '../src/modules/google/google.service';
import { GoogleActionsService } from '../src/modules/google/google-actions';
import { Role, type User } from '../src/modules/users/user.entity';
import { readingHours } from '../src/modules/google/google.service';

// Section 71 part 2 (read-only Google checks, approved to build Dec 10, 2026): how Google's answers are read, when the
// hourly read runs, and what the API's environment accepts. Fictional values only.
const key = (extra: Record<string, unknown> = {}) => Buffer.from(JSON.stringify({ type: 'service_account', client_email: 'reader@project.iam.gserviceaccount.example.test',
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }), ...extra })).toString('base64');
const base = { SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), WEB_ORIGIN: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://local:local@localhost:5432/test', CORS_ORIGINS: 'http://localhost:3000' };

describe('Dispatch group buttons on Compared with Google (section 83)', () => {
  // Staging reads the companies' real Google with only test records, so every real member would look like one to remove.
  it('offers none on staging, before anything is read', async () => {
    const config = (purpose: string) => ({ get: (name: string) => name === 'DEPLOYMENT_PURPOSE' ? purpose : undefined });
    const nothingRead = { query: () => { throw new Error('read'); } }, noSources = { main: () => { throw new Error('read'); } };
    const itUser = { id: 'u1', role: Role.IT_SPECIALIST } as User;
    const staging = new GoogleActionsService(nothingRead as never, {} as never, config('staging') as never, noSources as never);
    expect([...await staging.groupAccounts(itUser)]).toEqual([]);
    // Elsewhere it goes on to look the companies up.
    const production = new GoogleActionsService(nothingRead as never, {} as never, config('production') as never, noSources as never);
    await expect(production.groupAccounts(itUser)).rejects.toThrow('read');
  });
});

describe('Google Workspace checks', () => {
  it('keeps only the fields the checks use, in lower case, and no sign-in for someone who never signed in', () => {
    expect(readUser({ id: '1', primaryEmail: 'Sam.Rivera@Example.test', aliases: ['SAM@example.test', 7], orgUnitPath: '/Dispatch', suspended: false, archived: true,
      lastLoginTime: '2026-12-08T14:02:00.000Z', phones: [{ value: '+12025550101' }], recoveryEmail: 'sam@example.test' }))
      .toEqual({ googleId: '1', primaryEmail: 'sam.rivera@example.test', aliases: ['sam@example.test'], orgUnitPath: '/Dispatch', suspended: false, archived: true, lastLoginDay: '2026-12-08',
        twoStepOn: null, lastLoginAt: '2026-12-08T14:02:00.000Z' });
    // Section 81 slice 4: 2-step as Google gives it; never signed in has no time.
    expect(readUser({ id: '4', primaryEmail: 'two@example.test', isEnrolledIn2Sv: true, lastLoginTime: '1970-01-01T00:00:00.000Z' })).toMatchObject({ twoStepOn: true, lastLoginAt: null });
    expect(readUser({ id: '5', primaryEmail: 'odd@example.test', isEnrolledIn2Sv: 'yes' })?.twoStepOn).toBeNull();
    expect(readUser({ id: '2', primaryEmail: 'new@example.test', lastLoginTime: '1970-01-01T00:00:00.000Z' })?.lastLoginDay).toBeNull();
    // The day is US Eastern: a 9 PM sign-in on Dec 8 is Dec 8, not Google's UTC Dec 9.
    expect(readUser({ id: '3', primaryEmail: 'late@example.test', lastLoginTime: '2026-12-09T02:00:00.000Z' })?.lastLoginDay).toBe('2026-12-08');
    expect(readUser({ primaryEmail: 'no-id@example.test' })).toBeNull();
    // A stored day read back from the database (a Date at local midnight) or as text is the same day.
    expect(signInDay(new Date(2026, 11, 8))).toBe('2026-12-08');
    expect(signInDay('2026-12-08')).toBe('2026-12-08');
    expect(signInDay(null)).toBeNull();
    expect(signInDay('soon')).toBeNull();
    expect(readUser('nope')).toBeNull();
  });
  it('reads hourly from 7 AM to 7 PM US Eastern only', () => {
    expect(readingHours(new Date('2026-12-10T12:00:00Z'))).toBe(true); // 7:00 AM EST
    expect(readingHours(new Date('2026-12-10T11:59:00Z'))).toBe(false); // 6:59 AM EST
    expect(readingHours(new Date('2026-12-10T23:59:00Z'))).toBe(true); // 6:59 PM EST
    expect(readingHours(new Date('2026-12-11T00:00:00Z'))).toBe(false); // 7:00 PM EST
    expect(readingHours(new Date('2026-07-10T11:00:00Z'))).toBe(true); // 7:00 AM EDT
  });
  it('needs the key and the domain together, a real key, and only a local fake outside production', () => {
    expect(validateEnvironment({ ...base, GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key(), GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_API_BASE: 'http://127.0.0.1:9' }).GOOGLE_WORKSPACE_DOMAIN).toBe('example.test');
    expect(() => validateEnvironment({ ...base, GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key() })).toThrow('must be set together');
    expect(() => validateEnvironment({ ...base, GOOGLE_WORKSPACE_DOMAIN: 'example.test' })).toThrow('needs GOOGLE_SERVICE_ACCOUNT_KEY_BASE64');
    // Sign in with Google: the OAuth client's two settings together, with the domain, and only a local fake outside production.
    expect(() => validateEnvironment({ ...base, GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234' })).toThrow('must be set together');
    expect(() => validateEnvironment({ ...base, GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678' })).toThrow('needs GOOGLE_WORKSPACE_DOMAIN');
    expect(() => validateEnvironment({ ...base, GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_WORKSPACE_DOMAIN: 'example.test' })).toThrow('local test server');
    expect(validateEnvironment({ ...base, GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_OIDC_BASE: 'http://127.0.0.1:9' }).GOOGLE_SERVICE_ACCOUNT_KEY_BASE64).toBeUndefined();
    expect(() => validateEnvironment({ ...base, GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key({ type: 'authorized_user' }), GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_API_BASE: 'http://127.0.0.1:9' })).toThrow('service account key');
    // Outside production the default (the real Google API) is refused: tests and development only talk to a local fake.
    expect(() => validateEnvironment({ ...base, GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key(), GOOGLE_WORKSPACE_DOMAIN: 'example.test' })).toThrow('local test server');
    expect(() => validateEnvironment({ ...base, GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key(), GOOGLE_WORKSPACE_DOMAIN: 'Not a domain', GOOGLE_API_BASE: 'http://127.0.0.1:9' })).toThrow();
    expect(validateEnvironment(base).GOOGLE_SERVICE_ACCOUNT_KEY_BASE64).toBeUndefined();
  });
});

// Section 75: the key that encrypts other MCs' Google keys at rest.
describe('MC Google connections settings', () => {
  it('accepts 32 random bytes that no other secret uses, and nothing else', () => {
    const encryption = randomBytes(32).toString('base64');
    expect(validateEnvironment({ ...base, GOOGLE_KEYS_ENCRYPTION_KEY: encryption }).GOOGLE_KEYS_ENCRYPTION_KEY).toBe(encryption);
    expect(() => validateEnvironment({ ...base, GOOGLE_KEYS_ENCRYPTION_KEY: randomBytes(16).toString('base64') })).toThrow('32 random bytes');
    expect(() => validateEnvironment({ ...base, MFA_ENCRYPTION_KEY: encryption, GOOGLE_KEYS_ENCRYPTION_KEY: encryption })).toThrow('must differ');
    expect(() => validateEnvironment({ ...base, PII_ENCRYPTION_KEY: encryption, GOOGLE_KEYS_ENCRYPTION_KEY: encryption })).toThrow('must differ');
  });
});
