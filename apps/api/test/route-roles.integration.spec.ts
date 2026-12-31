import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication, Module, RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/common/configure-app';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { emergencyMay } from '../src/modules/auth/auth.guard';
import { hashPassword } from '../src/modules/auth/password';
import { PUBLIC, ROLES, RUNS_RECOVERIES } from '../src/modules/auth/policy';
import { installSessions } from '../src/modules/auth/session';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { clearTables } from './clear-tables';

/*
 * Route and role inventory (review-log.md, Built checks 3; finding type role-scope).
 * 1. Every controller route has @Roles(...) on its handler or class, or @Public() and a line in PUBLIC_ROUTES below.
 * 2. docs/workflow/route-roles.json holds role → routes and the writes the emergency administrator may send. A role gained or
 *    lost, or a write newly let through, shows in its diff; after a deliberate change
 *    rewrite it with:  UPDATE_ROUTE_ROLES=1 npm run test:api -- route-roles.integration
 * 3. View only gets 403 on every route other than GET/HEAD outside its own sign-in (auth/), and the emergency administrator on
 *    every one the guard's own emergencyMay doesn't allow (EMERGENCY_WRITES, EMERGENCY_READS; what it allows is the snapshot's
 *    EMERGENCY_ALLOWED, read in review). The guard runs before pipes, so empty bodies and made-up ids
 *    are enough: a 403 is the guard's, and anything else means the request got past it.
 * KNOWN_PROBLEMS is a ratchet: problems on dev when the check was built, each an open row in review-log.md. The test fails
 * on a new problem and on a listed one that no longer happens, so the list only shrinks.
 */

/**
 * @Public() routes, each reviewed. A new public route (including a new route on a controller marked @Public()) fails until
 * it is added here with its reason.
 */
const PUBLIC_ROUTES: Record<string, string> = {
  // Health: no credentials or details, only the short commit id the after-deploy check reads.
  'GET /api/health': 'deploy and uptime check',
  // Staff sign-in happens before a session exists; logout must clear an expired or disabled session. BFF and CSRF still apply.
  'POST /api/auth/login': 'sign-in starts before a session',
  'POST /api/auth/logout': 'clears an expired or disabled session',
  // Sign in with Google: asked by the login page and finished before a session exists. BFF, Origin and CSRF still apply.
  'GET /api/auth/google/available': 'login page asks before sign-in',
  'POST /api/auth/google/start': 'Google sign-in starts before a session',
  'POST /api/auth/google/callback': 'Google sign-in finishes before a session',
  // A sign-up link for new staff (section 104): they have no account yet, so the link's secret in the body is what each route checks. BFF, Origin and CSRF still apply.
  'POST /api/sign-up/open': 'says which role the link is for, or that it waits or was approved',
  'POST /api/sign-up/send': 'saves one sign-up for an administrator to approve; gives no account and no session',
};
/**
 * Whole controllers public to the staff guard because their own restricted session is checked in every service method:
 * applicants (onboarding link) and drivers (driver link). Each route is still listed in the snapshot under PUBLIC.
 */
const PUBLIC_PREFIXES: Record<string, string> = {
  '/api/applicant/': 'applicant session checked in each service method (onboarding and documents)',
  '/api/driver/': 'driver session, bound to an open link, checked in each service method',
};

/** Problems on dev when the check was built (2026-12-18). Each is an open row in review-log.md; remove its line when fixed. */
const KNOWN_PROBLEMS: string[] = [];

const SNAPSHOT = join(__dirname, '..', '..', '..', 'docs', 'workflow', 'route-roles.json');
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
type Route = { method: string; path: string; roles: Role[] | undefined; isPublic: boolean; orRuns: boolean };
const key = (route: Pick<Route, 'method' | 'path'>) => `${route.method} ${route.path}`;
const joinPath = (...parts: string[]) => '/' + parts.flatMap(part => part.split('/')).filter(Boolean).join('/');

@Module({ imports: [DiscoveryModule] })
class InventoryModule {}

integration('Route and role inventory (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, headers: Record<string, string>;
  let env: ReturnType<typeof validateEnvironment>;
  let routes: Route[] = [];
  const password = randomBytes(24).toString('base64url');

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    // The real AppModule, so every module it serves is listed. Its ConfigModule validates process.env when the file loads,
    // so the fictional test settings go there first.
    Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: env.DATABASE_URL, CORS_ORIGINS: env.CORS_ORIGINS, WEB_ORIGIN: env.WEB_ORIGIN, SESSION_SECRET: env.SESSION_SECRET,
      BFF_SHARED_SECRET: env.BFF_SHARED_SECRET, SESSION_TTL_SECONDS: String(env.SESSION_TTL_SECONDS), MFA_ENCRYPTION_KEY: env.MFA_ENCRYPTION_KEY });
    const { AppModule } = await import('../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule, InventoryModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
    routes = listRoutes(app);
  }, 60000);
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users CASCADE'); await db.destroy(); } });

  it('finds the routes of every module', () => {
    expect(routes.length).toBeGreaterThan(100);
    expect(routes.map(key)).toContain('GET /api/health');
    expect(new Set(routes.map(key)).size).toBe(routes.length);
  });

  it('gives every route roles, or a reviewed reason to be public, and keeps the role snapshot', () => {
    const problems = rolesProblems(routes);
    const snapshot = snapshotOf(routes);
    const text = JSON.stringify(snapshot, null, 2) + '\n';
    if (process.env.UPDATE_ROUTE_ROLES) writeFileSync(SNAPSHOT, text);
    if (readFileSync(SNAPSHOT, 'utf8').replace(/\r\n/g, '\n') !== text)
      throw new Error('docs/workflow/route-roles.json is out of date: a role or route changed. If that was meant, rewrite it with\n'
        + '  UPDATE_ROUTE_ROLES=1 npm run test:api -- route-roles.integration\nand read its diff (after merging dev, rewrite it rather than resolving a conflict by hand).');
    expect(problems).toEqual(KNOWN_PROBLEMS.filter(problem => !problem.startsWith('view only') && !problem.startsWith('emergency')));
  });

  it('refuses View only every change but its own sign-in, and the emergency administrator every change the guard does not allow it', async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa CASCADE');
    const passwordHash = await hashPassword(password);
    const agents: Record<'viewer' | 'emergency', ReturnType<typeof request.agent>> = {} as never;
    for (const [name, role] of [['viewer', Role.VIEWER], ['emergency', Role.SYSTEM_ADMIN]] as const) {
      const user = await db.getRepository(User).save({ firstName: name === 'viewer' ? 'Vale' : 'Ember', lastName: 'Example', email: `inventory.${name}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, user.id);
      agents[name] = request.agent(app.getHttpServer());
      const login = await agents[name].post('/api/auth/login').set(headers).send({ email: user.email, password }).expect(200);
      if (login.body.mfa) expect((await completeMfa(agents[name], headers, db, user.id, secret)).status).toBe(200);
      // Marked after signing in, as the other suites do: the guard reads it on every request (no sign-in alert is queued).
      if (name === 'emergency') await db.query('UPDATE users SET emergency = true WHERE id = $1', [user.id]);
    }
    const problems: string[] = [];
    const changes = routes.filter(route => !route.isPublic && !['GET', 'HEAD', 'UNLISTED'].includes(route.method));
    // Each account is let off only its own: View only its own sign-in (auth/), the emergency account what emergencyMay allows.
    const allowed = { viewer: (path: string) => path.startsWith('auth/'), emergency: emergencyMay };
    const writes = changes.filter(route => !emergencyMay(route.path.replace(/^\/api\//, '')));
    for (const route of changes) {
      const url = route.path.replace(/:[A-Za-z0-9_]+/g, randomUUID());
      for (const name of ['viewer', 'emergency'] as const) {
        if (allowed[name](route.path.replace(/^\/api\//, ''))) continue;
        const call = agents[name][route.method.toLowerCase() as 'post'](url).set(headers);
        const { status } = await (route.method === 'DELETE' ? call : call.send({}));
        if (status !== 403) problems.push(`${name === 'viewer' ? 'view only' : 'emergency'} reaches ${key(route)} (${status})`);
      }
    }
    expect(writes.length).toBeGreaterThan(100);
    expect(problems.sort()).toEqual(KNOWN_PROBLEMS.filter(problem => problem.startsWith('view only') || problem.startsWith('emergency')).sort());
    // Controls: the 403s above are the guard's role answers, not the Origin, CSRF or session checks refusing everything.
    // The same sessions and headers get past the guard where it lets them (validation answers 400) ...
    await agents.emergency.post('/api/users').set(headers).send({}).expect(400);
    await agents.viewer.post('/api/auth/password').set(headers).send({}).expect(400);
    // ... and an everyday administrator gets past it on a write the emergency account was refused.
    const adminWrite = writes.find(route => route.roles?.includes(Role.SYSTEM_ADMIN))!;
    await db.query(`UPDATE users SET emergency = false WHERE email = 'inventory.emergency@example.test'`);
    const call = agents.emergency[adminWrite.method.toLowerCase() as 'post'](adminWrite.path.replace(/:[A-Za-z0-9_]+/g, randomUUID())).set(headers);
    expect((await (adminWrite.method === 'DELETE' ? call : call.send({}))).status).not.toBe(403);
  }, 120000);
});

function listRoutes(app: INestApplication): Route[] {
  const discovery = app.get(DiscoveryService), scanner = app.get(MetadataScanner), reflector = app.get(Reflector);
  const routes: Route[] = [];
  for (const wrapper of discovery.getControllers()) {
    const { instance, metatype } = wrapper as { instance: Record<string, unknown> | null; metatype: Type | null };
    // A request-scoped controller has no instance here; it would drop out of the inventory unseen.
    if (!metatype) continue;
    if (!instance) { routes.push({ method: 'UNLISTED', path: metatype.name, roles: undefined, isPublic: false, orRuns: false }); continue; }
    const bases = [Reflect.getMetadata(PATH_METADATA, metatype) as string | string[] | undefined].flat().map(base => base ?? '');
    for (const name of scanner.getAllMethodNames(Object.getPrototypeOf(instance) as object)) {
      const handler = instance[name] as (...args: unknown[]) => unknown;
      const paths = Reflect.getMetadata(PATH_METADATA, handler) as string | string[] | undefined;
      if (paths === undefined) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
      const roles = reflector.getAllAndOverride<Role[] | undefined>(ROLES, [handler, metatype]);
      const isPublic = !!reflector.getAllAndOverride<boolean>(PUBLIC, [handler, metatype]);
      for (const base of bases) for (const path of [paths].flat()) routes.push({ method, path: joinPath('api', base, path), roles, isPublic, orRuns: reflector.getAllAndOverride<boolean>(RUNS_RECOVERIES, [handler, metatype]) === true });
    }
  }
  return routes.sort((a, b) => key(a).localeCompare(key(b)));
}

function rolesProblems(routes: Route[]): string[] {
  const problems: string[] = [];
  for (const route of routes) {
    if (route.isPublic) {
      if (!PUBLIC_ROUTES[key(route)] && !Object.keys(PUBLIC_PREFIXES).some(prefix => route.path.startsWith(prefix))) problems.push(`public without a reviewed reason: ${key(route)}`);
    } else if (!route.roles?.length) problems.push(`no roles: ${key(route)}`);
  }
  for (const listed of Object.keys(PUBLIC_ROUTES)) if (!routes.some(route => route.isPublic && key(route) === listed)) problems.push(`listed as public but not a public route: ${listed}`);
  return problems.sort();
}

/**
 * Role → its routes, sorted. PUBLIC holds the routes the staff guard lets through without a session; EMERGENCY_ALLOWED the
 * administrator writes the emergency administrator may still send, and OR_RUNS_LOAD_RECOVERIES what is also open to someone who can also run load recoveries (section 102).
 */
function snapshotOf(routes: Route[]): Record<string, string[]> {
  const snapshot: Record<string, string[]> = { PUBLIC: [], EMERGENCY_ALLOWED: [], OR_RUNS_LOAD_RECOVERIES: [] };
  for (const role of Object.values(Role).sort()) snapshot[role] = [];
  for (const route of routes) {
    if (route.isPublic) snapshot.PUBLIC.push(key(route));
    else { if (route.orRuns) snapshot.OR_RUNS_LOAD_RECOVERIES.push(key(route)); for (const role of route.roles ?? []) (snapshot[role] ??= []).push(key(route)); }
    // The changes the guard lets the emergency administrator make (emergencyMay): a new match shows here.
    if (!route.isPublic && route.roles?.includes(Role.SYSTEM_ADMIN) && !['GET', 'HEAD'].includes(route.method) && emergencyMay(route.path.replace(/^\/api\//, '')))
      snapshot.EMERGENCY_ALLOWED.push(key(route));
  }
  for (const list of Object.values(snapshot)) list.sort();
  return snapshot;
}
