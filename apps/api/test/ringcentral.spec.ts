import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AddRcConnectionDto, ReplaceRcCredentialsDto } from '../src/modules/ringcentral/ringcentral-connections';
import { RcKnownDto, RcReadDto, RcUnknownDto } from '../src/modules/ringcentral/ringcentral-compare';
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validateEnvironment } from '../src/config/environment';
import { emergencyMay } from '../src/modules/auth/auth.guard';
import { stepVerdict } from '../src/modules/it/step-verdict';
import { rcLine, rcStatus } from '../src/modules/ringcentral/ringcentral-read';
import { jwtExpiry, moreThanRead, pickNumber, pickUser, RcError, RingCentralClient } from '../src/modules/ringcentral/ringcentral.client';

// Section 85, slice 1 (option A, approved Dec 21, 2026): RingCentral's environment settings and the read-only client, against
// a local fake of RingCentral's token endpoint and API. Fictional people, example.test addresses and 555-01xx numbers only.
const base = { SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), WEB_ORIGIN: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://local:local@localhost:5432/test', CORS_ORIGINS: 'http://localhost:3000' };
const hosted = { ...base, NODE_ENV: 'production', PHONE_HASH_KEY: randomBytes(32).toString('base64'), CORS_ORIGINS: 'https://workspace.example.test', WEB_ORIGIN: 'https://workspace.example.test' };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
/** A fictional JWT (never signed by RingCentral): only its exp is read. */
const jwt = (payload: object = { exp: Date.UTC(2027, 2, 22) / 1000 }) => `${part({ alg: 'RS256' })}.${part(payload)}.c2lnbmF0dXJl`;
const credential = { RINGCENTRAL_CLIENT_ID: 'fictional-client-1234', RINGCENTRAL_CLIENT_SECRET: 'fictional-secret-5678', RINGCENTRAL_JWT: jwt() };

describe('RingCentral settings (section 85)', () => {
  it('takes all three credential settings or none, and only a localhost fake outside production', () => {
    expect(validateEnvironment(base).RINGCENTRAL_JWT).toBeUndefined();
    expect(() => validateEnvironment({ ...base, RINGCENTRAL_CLIENT_ID: credential.RINGCENTRAL_CLIENT_ID })).toThrow('must be set together');
    expect(() => validateEnvironment({ ...base, RINGCENTRAL_CLIENT_ID: credential.RINGCENTRAL_CLIENT_ID, RINGCENTRAL_JWT: credential.RINGCENTRAL_JWT })).toThrow('must be set together');
    expect(() => validateEnvironment({ ...base, ...credential, RINGCENTRAL_JWT: 'not-a-jwt' })).toThrow('RINGCENTRAL_JWT');
    // Outside production the default (RingCentral itself) is refused: only a fake on this computer.
    expect(() => validateEnvironment({ ...base, ...credential })).toThrow('local test server');
    expect(() => validateEnvironment({ ...base, ...credential, RINGCENTRAL_API_BASE: 'https://platform.devtest.ringcentral.com' })).toThrow('local test server');
    expect(validateEnvironment({ ...base, ...credential, RINGCENTRAL_API_BASE: 'http://127.0.0.1:9' }).RINGCENTRAL_CLIENT_ID).toBe('fictional-client-1234');
    // Production only RingCentral's own API.
    expect(() => validateEnvironment({ ...hosted, ...credential, RINGCENTRAL_API_BASE: 'http://127.0.0.1:9' })).toThrow('must be the RingCentral API');
    expect(validateEnvironment({ ...hosted, ...credential }).RINGCENTRAL_API_BASE).toBe('https://platform.ringcentral.com');
  });

  it('needs the test users on staging, and refuses a list in production', () => {
    const staging = { ...hosted, DEPLOYMENT_PURPOSE: 'staging' };
    expect(() => validateEnvironment({ ...staging, ...credential })).toThrow('RINGCENTRAL_ONLY_EMAILS');
    expect(validateEnvironment({ ...staging, ...credential, RINGCENTRAL_ONLY_EMAILS: 'workspace.test@example.test' }).RINGCENTRAL_ONLY_EMAILS).toBe('workspace.test@example.test');
    // Staging without a RingCentral credential starts as before.
    expect(validateEnvironment(staging).RINGCENTRAL_ONLY_EMAILS).toBeUndefined();
    expect(() => validateEnvironment({ ...hosted, ...credential, RINGCENTRAL_ONLY_EMAILS: 'workspace.test@example.test' })).toThrow('staging and local testing only');
    expect(() => validateEnvironment({ ...base, RINGCENTRAL_ONLY_EMAILS: 'not an email' })).toThrow('comma-separated list');
    // Section 89: MCs' secrets and JWTs have their own encryption key, compared as bytes with every other one.
    const key = randomBytes(32), RINGCENTRAL_KEYS_ENCRYPTION_KEY = key.toString('base64');
    expect(validateEnvironment({ ...base, RINGCENTRAL_KEYS_ENCRYPTION_KEY }).RINGCENTRAL_KEYS_ENCRYPTION_KEY).toBe(RINGCENTRAL_KEYS_ENCRYPTION_KEY);
    expect(() => validateEnvironment({ ...base, RINGCENTRAL_KEYS_ENCRYPTION_KEY: randomBytes(16).toString('base64') })).toThrow('RINGCENTRAL_KEYS_ENCRYPTION_KEY must be 32 random bytes');
    for (const other of ['MFA_ENCRYPTION_KEY', 'PII_ENCRYPTION_KEY', 'GOOGLE_KEYS_ENCRYPTION_KEY', 'PHONE_HASH_KEY']) expect(() => validateEnvironment({ ...base, RINGCENTRAL_KEYS_ENCRYPTION_KEY, [other]: RINGCENTRAL_KEYS_ENCRYPTION_KEY })).toThrow('must differ from every other key');
  });
});

describe('RingCentral answers, picked by name (section 85)', () => {
  it('keeps only id, extension, name, email, status and type of a user', () => {
    const record = { id: 101, uri: 'https://platform.example.test/x', extensionNumber: '214', name: 'Alex Kim', type: 'User', status: 'Enabled',
      contact: { firstName: 'Alex', lastName: 'Kim', email: 'Alex.Kim@Example.test', mobilePhone: '+15550100199', businessPhone: '+15550100198', businessAddress: { street: '1 Fictional Way' } },
      regionalSettings: { timezone: { id: '58' } }, permissions: { admin: { enabled: false } } };
    expect(pickUser(record)).toEqual({ id: '101', extension: '214', name: 'Alex Kim', email: 'alex.kim@example.test', status: 'Enabled', type: 'User' });
    expect(JSON.stringify(pickUser(record))).not.toMatch(/555|Fictional Way|timezone|uri/);
    expect(pickUser({ id: 1 })).toBeNull();
    expect(pickUser({ id: 1, status: 'Enabled', type: 'User', extensionNumber: '21<b>' })?.extension).toBeNull();
  });

  it('keeps direct numbers on users and company numbers, keyed as the workspace keys phones', () => {
    expect(pickNumber({ phoneNumber: '+15550100142', usageType: 'DirectNumber', extension: { id: 101, extensionNumber: '214' }, label: 'x' })).toEqual({ numberKey: '5550100142', usageType: 'DirectNumber', userId: '101' });
    expect(pickNumber({ phoneNumber: '+15550100100', usageType: 'MainCompanyNumber' })).toEqual({ numberKey: '5550100100', usageType: 'MainCompanyNumber', userId: null });
    // Forwarded numbers are dropped, and a direct number with no user isn't one we can check.
    expect(pickNumber({ phoneNumber: '+15550100143', usageType: 'ForwardedNumber', extension: { id: 101 } })).toBeNull();
    expect(pickNumber({ phoneNumber: '+15550100144', usageType: 'DirectNumber' })).toBeNull();
    expect(pickNumber({ phoneNumber: '+15550100145', usageType: 'DirectNumber' }, '101')?.userId).toBe('101');
  });

  it('warns when the integration user’s role can change things, never for its own self permissions', () => {
    expect(moreThanRead({ permissions: [{ permission: { id: 'ReadAccounts' }, scopes: ['Account'] }, { permission: { id: 'EditUserInfo' }, scopes: ['Self'] }] })).toBe(false);
    expect(moreThanRead({ permissions: [{ permission: { id: 'EditExtensions' }, scopes: ['Account'] }] })).toBe(true);
    expect(moreThanRead({ permissions: [{ permission: { id: 'Users' } }] })).toBe(true);
    expect(moreThanRead({ nothing: true })).toBeNull();
  });

  it('reads the JWT’s expiry without trusting anything else in it', () => {
    expect(jwtExpiry(jwt())?.toISOString()).toBe('2027-03-22T00:00:00.000Z');
    expect(jwtExpiry(jwt({ sub: '1' }))).toBeNull();
    expect(jwtExpiry('a.b.c')).toBeNull();
    expect(jwtExpiry(undefined)).toBeNull();
  });
});

describe('RingCentral client against a local fake (section 85)', () => {
  let server: Server, port = 0;
  let handle: (req: IncomingMessage, res: ServerResponse, url: URL) => void = () => undefined;
  const asked: string[] = [];
  const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
  const client = (extra: Record<string, string> = {}) => new RingCentralClient(new ConfigService({ ...credential, RINGCENTRAL_API_BASE: `http://127.0.0.1:${port}`, ...extra }));
  let warnings: string[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => { const url = new URL(req.url ?? '/', 'http://fake'); asked.push(`${req.method} ${url.pathname}${url.search}`); handle(req, res, url); });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => { await new Promise(done => server.close(done)); });
  beforeEach(() => {
    asked.length = 0; warnings = [];
    jest.spyOn(Logger.prototype, 'warn').mockImplementation((message: unknown) => { warnings.push(String(message)); });
  });
  afterEach(() => jest.restoreAllMocks());

  it('signs in with the JWT bearer grant once for everyone waiting, and keeps the token in memory', async () => {
    let tokens = 0;
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') {
        tokens++;
        let body = ''; req.on('data', chunk => { body += chunk; });
        return void req.on('end', () => {
          const form = new URLSearchParams(body);
          expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
          expect(form.get('assertion')).toBe(credential.RINGCENTRAL_JWT);
          expect(req.headers.authorization).toBe(`Basic ${Buffer.from('fictional-client-1234:fictional-secret-5678').toString('base64')}`);
          setTimeout(() => send(res, 200, { access_token: 'fake-token', expires_in: 3600, refresh_token: 'never-kept' }), 50);
        });
      }
      if (req.headers.authorization !== 'Bearer fake-token') return send(res, 401, {});
      return send(res, 200, { records: [], paging: { totalPages: 1 } });
    };
    const rc = client();
    await Promise.all([rc.listUsers(), rc.listUsers(), rc.listUsers()]);
    expect(tokens).toBe(1);
    await rc.listUsers();
    expect(tokens).toBe(1);
  });

  it('pages through users, keeps only users, and drops their contact details', async () => {
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 200, { access_token: 'fake-token', expires_in: 3600 });
      expect(url.searchParams.get('type')).toBe('User');
      const page = Number(url.searchParams.get('page'));
      return send(res, 200, { records: page === 1
        ? [{ id: 101, extensionNumber: '214', name: 'Alex Kim', type: 'User', status: 'Enabled', contact: { email: 'alex.kim@example.test', mobilePhone: '+15550100199', businessAddress: { street: '1 Fictional Way' } } }]
        : [{ id: 102, extensionNumber: '215', name: 'Casey Hart', type: 'User', status: 'Disabled', contact: { email: 'casey.hart@example.test' } }, { id: 103, extensionNumber: '300', name: 'Sales queue', type: 'Department', status: 'Enabled', contact: {} }],
      paging: { page, totalPages: 2 } });
    };
    const users = await client().listUsers();
    expect(users.map(user => user.id)).toEqual(['101', '102']);
    expect(JSON.stringify(users)).not.toMatch(/5550100199|Fictional Way/);
  });

  it('on staging asks only for the listed test users, by email, and their own numbers', async () => {
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 200, { access_token: 'fake-token', expires_in: 3600 });
      if (url.pathname === '/restapi/v1.0/account/~/extension') {
        return send(res, 200, { records: [{ id: 201, extensionNumber: '990', name: 'Workspace Test', type: 'User', status: 'Enabled', contact: { email: url.searchParams.get('email') } }], paging: { totalPages: 1 } });
      }
      if (url.pathname === '/restapi/v1.0/account/~/extension/201/phone-number') return send(res, 200, { records: [{ phoneNumber: '+15550100190', usageType: 'DirectNumber' }], paging: { totalPages: 1 } });
      return send(res, 404, {});
    };
    const rc = client({ RINGCENTRAL_ONLY_EMAILS: 'Workspace.Test@example.test' });
    const users = await rc.listUsers();
    expect(users.map(user => user.email)).toEqual(['workspace.test@example.test']);
    expect(await rc.listNumbers(users)).toEqual([{ numberKey: '5550100190', usageType: 'DirectNumber', userId: '201' }]);
    expect(asked.some(line => line.includes('/restapi/v2/accounts/~/phone-numbers'))).toBe(false);
    expect(asked.filter(line => line.startsWith('GET /restapi/v1.0/account/~/extension?')).every(line => line.includes('email=workspace.test%40example.test'))).toBe(true);
  });

  it('on staging stops at once, reading nothing more, when RingCentral ignores the email filter', async () => {
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 200, { access_token: 'fake-token', expires_in: 3600 });
      // RingCentral answering with the whole account, page after page.
      return send(res, 200, { records: [{ id: 201, extensionNumber: '990', name: 'Workspace Test', type: 'User', status: 'Enabled', contact: { email: 'workspace.test@example.test' } },
        { id: 202, extensionNumber: '214', name: 'Someone Else', type: 'User', status: 'Enabled', contact: { email: 'someone.else@example.test', mobilePhone: '+15550100199' } }], paging: { totalPages: 30 } });
    };
    await expect(client({ RINGCENTRAL_ONLY_EMAILS: 'workspace.test@example.test' }).listUsers()).rejects.toMatchObject({ code: 'FILTER_IGNORED' });
    const reads = asked.filter(line => line.startsWith('GET /restapi/v1.0/account/~/extension?'));
    expect(reads).toHaveLength(1);
    expect(reads[0]).toContain('page=1');
    expect(asked.some(line => line.includes('page=2'))).toBe(false);
  });

  it.each([
    ['another user', { records: [{ id: 202, extensionNumber: '214', name: 'Someone Else', type: 'User', status: 'Enabled', contact: { email: 'someone.else@example.test' } }], paging: { totalPages: 1 } }],
    ['more pages', { records: [{ id: 201, extensionNumber: '990', name: 'Workspace Test', type: 'User', status: 'Enabled', contact: { email: 'workspace.test@example.test' } }], paging: { totalPages: 2 } }],
  ])('on staging also stops on %s in the answer', async (_label, body) => {
    handle = (req, res, url) => url.pathname === '/restapi/oauth/token' ? send(res, 200, { access_token: 'fake-token', expires_in: 3600 }) : send(res, 200, body);
    await expect(client({ RINGCENTRAL_ONLY_EMAILS: 'workspace.test@example.test' }).listUsers()).rejects.toMatchObject({ code: 'FILTER_IGNORED' });
    expect(asked.some(line => line.includes('page=2'))).toBe(false);
  });

  it('on staging person() asks only for a listed test user, by email, whatever id is stored', async () => {
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 200, { access_token: 'fake-token', expires_in: 3600 });
      if (url.pathname === '/restapi/v1.0/account/~/extension') return send(res, 200, { records: [{ id: 201, extensionNumber: '990', name: 'Workspace Test', type: 'User', status: 'Enabled', contact: { email: url.searchParams.get('email') } }], paging: { totalPages: 1 } });
      return send(res, 200, { records: [], paging: { totalPages: 1 } });
    };
    const rc = client({ RINGCENTRAL_ONLY_EMAILS: 'workspace.test@example.test' });
    await expect(rc.person({ userId: '202', email: 'someone.else@example.test' })).rejects.toMatchObject({ code: 'NOT_LISTED' });
    await expect(rc.person({ userId: '202', email: null })).rejects.toMatchObject({ code: 'NOT_LISTED' });
    expect(asked).toEqual([]);
    expect((await rc.person({ userId: '202', email: 'Workspace.Test@example.test' }))?.user.id).toBe('201');
    expect(asked.some(line => line.includes('/extension/202'))).toBe(false);
    expect([rc.mayRead('Workspace.Test@example.test'), rc.mayRead('someone.else@example.test'), rc.mayRead(null), client().mayRead(null)]).toEqual([true, false, false, true]);
  });

  it('person() falls back to the email when the stored user is gone, and takes the enabled one of two sharing it', async () => {
    const shared = (id: number, status: string) => ({ id, extensionNumber: String(id), name: 'Alex Kim', type: 'User', status, contact: { email: 'alex.kim@example.test' } });
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 200, { access_token: 'fake-token', expires_in: 3600 });
      if (url.pathname.endsWith('/extension/999')) return send(res, 404, {});
      if (url.pathname.endsWith('/extension')) return send(res, 200, { records: [shared(301, 'Disabled'), shared(302, 'Enabled')], paging: { totalPages: 1 } });
      return send(res, 200, { records: [{ phoneNumber: '+15550100142', usageType: 'DirectNumber' }], paging: { totalPages: 1 } });
    };
    const found = await client().person({ userId: '999', email: 'alex.kim@example.test' });
    expect(found?.user.id).toBe('302');
    expect(found?.numbers).toEqual([{ numberKey: '5550100142', usageType: 'DirectNumber', userId: '302' }]);
  });

  it('maps a RingCentral that doesn’t answer to TIMEOUT', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(50));
    handle = () => undefined;
    await expect(client().signIn()).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(warnings.join('\n')).not.toMatch(/127\.0\.0\.1|oauth/);
  });

  it('honours Retry-After: no call until the wait is over', async () => {
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 200, { access_token: 'fake-token', expires_in: 3600 });
      return send(res, 429, { message: 'Request rate exceeded for alex.kim@example.test' }, { 'retry-after': '30' });
    };
    const rc = client();
    const first = await rc.listUsers().catch((error: unknown) => error);
    expect(first).toBeInstanceOf(RcError);
    expect((first as RcError).code).toBe('RC_429');
    expect((first as RcError).retryAfterMs).toBe(30_000);
    const calls = asked.length;
    await expect(rc.listUsers()).rejects.toMatchObject({ code: 'RC_429' });
    expect(asked.length).toBe(calls);
  });

  it('turns every failure into a safe code, and logs no message, token, name, email or number', async () => {
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') return send(res, 400, { error: 'invalid_grant', error_description: 'JWT for alex.kim@example.test +15550100142 expired' });
      return send(res, 200, {});
    };
    await expect(client().signIn()).rejects.toMatchObject({ code: 'RC_TOKEN_400' });
    handle = (req, res, url) => url.pathname === '/restapi/oauth/token' ? send(res, 200, { access_token: 'fake-token', expires_in: 3600 }) : send(res, 503, { message: 'down for alex.kim@example.test' });
    await expect(client().listUsers()).rejects.toMatchObject({ code: 'RC_5XX' });
    handle = (req, res, url) => url.pathname === '/restapi/oauth/token' ? send(res, 200, { access_token: 'fake-token', expires_in: 3600 }) : void res.writeHead(200, { 'content-type': 'application/json' }).end('not json');
    await expect(client().listUsers()).rejects.toMatchObject({ code: 'BAD_ANSWER' });
    // A redirect is refused, so the token never goes to another host.
    handle = (req, res, url) => url.pathname === '/restapi/oauth/token' ? send(res, 200, { access_token: 'fake-token', expires_in: 3600 }) : void res.writeHead(302, { location: 'http://elsewhere.example.test/' }).end();
    await expect(client().listUsers()).rejects.toMatchObject({ code: 'NETWORK' });
    await expect(new RingCentralClient(new ConfigService({})).signIn()).rejects.toMatchObject({ code: 'NOT_SET_UP' });
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.join('\n')).not.toMatch(/example\.test|555|fake-token|fictional|invalid_grant|127\.0\.0\.1|expired/);
  });

  it('renews a token RingCentral stopped accepting, once', async () => {
    let tokens = 0, refused = true;
    handle = (req, res, url) => {
      if (url.pathname === '/restapi/oauth/token') { tokens++; return send(res, 200, { access_token: `fake-token-${tokens}`, expires_in: 3600 }); }
      if (refused) { refused = false; return send(res, 401, {}); }
      return send(res, 200, { records: [], paging: { totalPages: 1 } });
    };
    await client().listUsers();
    expect(tokens).toBe(2);
  });
});

describe('What RingCentral says under a checklist step (section 85, slice 2)', () => {
  const setup = { kind: 'setup' as const, numberKey: '5550100142', extension: '214', status: 'COMPLETED', open: true, expected: 'ENABLED' as const, keptFor: null, companyLine: false, email: 'alex.kim@example.test' };
  const removal = { ...setup, kind: 'removal' as const, expected: 'DISABLED' as const };
  const user = (status: string, extension: string | null = '214') => ({ id: '101', status, extension });
  it('differs only on a step IT completed, and says nothing against history', () => {
    expect(stepVerdict({ actual: 'A', expected: 'A', status: 'PENDING', open: true })).toBe('MATCHES');
    expect(stepVerdict({ actual: 'B', expected: 'A', status: 'IN_PROGRESS', open: true })).toBe('INFO');
    expect(stepVerdict({ actual: 'B', expected: 'A', status: 'COMPLETED', open: true })).toBe('DIFFERS');
    expect(stepVerdict({ actual: 'B', expected: 'A', status: 'COMPLETED', open: false })).toBe('INFO');
    expect(stepVerdict({ actual: 'B', expected: null, status: 'COMPLETED', open: true })).toBe('INFO');
  });
  it('a setup expects the number on an enabled user with the recorded extension', () => {
    expect(rcLine(setup, user('Enabled'))).toEqual({ verdict: 'MATCHES', state: 'ENABLED', expected: 'ENABLED', extension: '214' });
    expect(rcLine(setup, user('Enabled', '204'))).toMatchObject({ verdict: 'DIFFERS', state: 'OTHER_EXTENSION', extension: '204' });
    expect(rcLine({ ...setup, extension: null }, user('Enabled', '204'))).toMatchObject({ verdict: 'MATCHES' });
    expect(rcLine(setup, user('Disabled'))).toMatchObject({ verdict: 'DIFFERS', state: 'DISABLED' });
    expect(rcLine(setup, null)).toMatchObject({ verdict: 'DIFFERS', state: 'NOT_FOUND' });
    expect(rcLine({ ...setup, status: 'PENDING' }, null)).toMatchObject({ verdict: 'INFO' });
    // A new user who hasn't signed in yet, and one found only by email, are never red.
    expect(rcLine(setup, user('NotActivated'))).toMatchObject({ verdict: 'INFO', state: 'NOT_ACTIVATED' });
    expect(rcLine({ ...setup, numberKey: null }, user('Enabled', '999'))).toEqual({ verdict: 'INFO', state: 'ENABLED', expected: 'ENABLED', extension: '999', byEmail: true });
    expect(rcLine(setup, user('SomethingNew'))).toMatchObject({ verdict: 'INFO', state: 'UNKNOWN' });
  });
  it('a removal expects the user disabled, unless someone here has the number now', () => {
    expect(rcLine(removal, user('Disabled'))).toMatchObject({ verdict: 'MATCHES' });
    expect(rcStatus('Frozen')).toBe('DISABLED');
    // The extension never matters for a removal, and a user waiting for a first sign-in can still sign in.
    expect(rcLine(removal, user('Enabled', '999'))).toMatchObject({ verdict: 'DIFFERS', state: 'ENABLED' });
    expect(rcLine(removal, user('NotActivated'))).toMatchObject({ verdict: 'DIFFERS', state: 'NOT_ACTIVATED' });
    expect(rcLine(removal, null)).toMatchObject({ verdict: 'INFO', state: 'NOT_FOUND' });
    // Found only by email: said whether it is enabled, never red. A number that is the company's own is never judged.
    expect(rcLine({ ...removal, numberKey: null }, user('Enabled'))).toMatchObject({ verdict: 'INFO', state: 'ENABLED', byEmail: true });
    expect(rcLine({ ...removal, expected: null, companyLine: true }, user('Enabled'))).toMatchObject({ verdict: 'INFO', companyLine: true });
    expect(rcLine({ ...removal, expected: 'ENABLED', keptFor: 'Jordan Vale' }, user('Enabled'))).toMatchObject({ verdict: 'MATCHES', keptFor: 'Jordan Vale' });
    // The person who has it now hasn't signed in yet: never red, or IT would disable the wrong user.
    expect(rcLine({ ...removal, expected: 'ENABLED', keptFor: 'Jordan Vale' }, user('NotActivated'))).toMatchObject({ verdict: 'INFO', state: 'NOT_ACTIVATED' });
    // Handed over, but still on the leaver's own user: nothing is confirmed until IT moves the number.
    expect(rcLine({ ...removal, expected: 'ENABLED', keptFor: 'Jordan Vale' }, { ...user('Enabled'), email: 'alex.kim@example.test' })).toMatchObject({ verdict: 'INFO', theirs: true });
    expect(rcLine({ ...removal, open: false }, user('Enabled'))).toMatchObject({ verdict: 'INFO' });
  });
  it('never calls a number missing for someone whose company isn’t known', () => {
    expect(rcLine({ ...setup, email: null }, null)).toMatchObject({ verdict: 'INFO', state: 'NOT_FOUND' });
  });
  it('leave is information only', () => {
    expect(rcLine({ ...setup, kind: 'leave', expected: null }, user('Enabled'))).toMatchObject({ verdict: 'INFO', state: 'ENABLED' });
  });
});

describe('The emergency administrator and RingCentral (section 85)', () => {
  it('may send exactly the switch and Test connection, never another RingCentral route', () => {
    expect(emergencyMay('ringcentral/settings')).toBe(true);
    expect(emergencyMay('ringcentral/settings/test')).toBe(true);
    expect(emergencyMay('ringcentral/settingsX')).toBe(false);
    expect(emergencyMay('ringcentral/settings/read')).toBe(false);
    expect(emergencyMay('ringcentral/read')).toBe(false);
    // MCs' own accounts (section 89): none of them.
    for (const path of ['', '/6f1d2c3b-0000-4000-8000-000000000089/test', '/6f1d2c3b-0000-4000-8000-000000000089/remove', '/6f1d2c3b-0000-4000-8000-000000000089/credentials', '/6f1d2c3b-0000-4000-8000-000000000089/checks', '/6f1d2c3b-0000-4000-8000-000000000089/read']) expect(emergencyMay(`ringcentral/connections${path}`)).toBe(false);
  });
});

describe('Add an MC’s RingCentral account: what the request may hold (section 89)', () => {
  const errors = (over: object) => validateSync(plainToInstance(AddRcConnectionDto, { mcId: '6f1d2c3b-0000-4000-8000-000000000089', clientId: 'lakeside-client-1', clientSecret: 'fictional-secret-5678', jwt: 'a.b.c', code: '123456', ...over })).flatMap(error => Object.values(error.constraints ?? {}));
  it('refuses each bad field in the dialog’s words', () => {
    expect(errors({})).toEqual([]); expect(errors({ onlyEmails: ['lee@lakeside.example.test'] })).toEqual([]);
    expect(errors({ mcId: '' })).toContain('Choose the MC.');
    for (const clientId of ['', 'has a space here', 'short']) expect(errors({ clientId })).toContain('Enter the Client ID from the app’s Credentials tab, with no spaces.');
    expect(errors({ clientSecret: 'has a space here' })).toContain('Enter the Client secret from the app’s Credentials tab, with no spaces.');
    for (const code of ['', '123', undefined]) expect(errors({ code })).toContain('Enter the code from your authenticator app.');
    expect(errors({ jwt: 'x'.repeat(20_001) })).toContain('That’s too long for a JWT. Copy it again from the developer console.');
    expect(errors({ onlyEmails: Array.from({ length: 21 }, (_, n) => `t${n}@example.test`) })).toContain('List at most 20 test users.');
  });
});

describe('Mark as known: what the request may hold', () => {
  const errors = (over: object) => validateSync(plainToInstance(RcKnownDto, { kind: 'NOBODY_HERE', key: '5550100190', note: 'Front desk', seen: 'a'.repeat(64), ...over })).map(error => error.property);
  it('takes a plain note and refuses an SSN, a long note, another kind, a typed number and no row version', () => {
    expect(errors({})).toEqual([]);
    expect(errors({ note: 'SSN 123-45-6789' })).toEqual(['note']); expect(errors({ note: 'x'.repeat(501) })).toEqual(['note']);
    expect(errors({ kind: 'MATCHING' })).toEqual(['kind']); expect(errors({ key: '(555) 010-0190' })).toEqual(['key']); expect(errors({ seen: undefined })).toEqual(['seen']);
  });
  it('names one account, main or a connection; only Read now takes all', () => {
    const id = '6f1d2c3b-0000-4000-8000-000000000089', bad = ['', 'MAIN', 'all ', `${id}' OR 1=1`, `main\n${id}`, 7, ['main']];
    const read = (account: unknown) => validateSync(plainToInstance(RcReadDto, { account })).map(error => error.property), unknown = (account: unknown) => validateSync(plainToInstance(RcUnknownDto, { kind: 'NOBODY_HERE', key: '5550100190', account })).map(error => error.property);
    for (const account of [undefined, 'main', id]) { expect(read(account)).toEqual([]); expect(unknown(account)).toEqual([]); expect(errors({ account })).toEqual([]); }
    expect(read('all')).toEqual([]);
    for (const account of bad) expect(read(account)).toEqual(['account']);
    for (const account of ['all', ...bad]) { expect(unknown(account)).toEqual(['account']); expect(errors({ account })).toEqual(['account']); }
  });
});

describe('Replace an MC’s RingCentral credentials: what the request may hold (section 89, slice 1c)', () => {
  const errors = (over: object) => validateSync(plainToInstance(ReplaceRcCredentialsDto, { version: 1, clientId: 'lakeside-client-1', jwt: 'a.b.c', code: '123456', ...over })).flatMap(error => Object.values(error.constraints ?? {}));
  it('needs the version, Client ID, JWT and code as Add does; only the secret may be left out', () => {
    expect(errors({})).toEqual([]); expect(errors({ clientSecret: 'fictional-secret-5678' })).toEqual([]);
    expect(errors({ clientSecret: 'has space here' })).toEqual(['Enter the Client secret from the app’s Credentials tab, with no spaces.']);
    expect(errors({ clientSecret: '' })).toHaveLength(1);
    expect(errors({ clientId: 'no' })).toEqual(['Enter the Client ID from the app’s Credentials tab, with no spaces.']);
    expect(errors({ code: '1' })).toEqual(['Enter the code from your authenticator app.']);
    for (const over of [{ version: undefined }, { version: 0 }, { jwt: undefined }, { jwt: 'x'.repeat(20_001) }]) expect(errors(over).length).toBeGreaterThan(0);
  });
});
