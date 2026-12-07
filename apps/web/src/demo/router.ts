// The live demo's in-process API (AGENTS.md "Live demo"). Server pages (apiRequest) and the BFF route ask it instead of
// the API, as the chosen role. Reads answer from fictional records; writes answer success and save nothing. A path it
// doesn't know answers 404, so its page shows the usual empty or older-API state. Only bundled with DEMO_MODE=1 on a
// development server: every other build replaces this file with disabled.ts (next.config.ts).
import type { ItQueue } from '@/features/it/types';
import { demoRole, identityFor } from './access.ts';
import { dispatchDrivers, dispatchSummary, driverOptions, leadTeam, memberList, memberProfile, memberSuggest, paperwork, promotions, staffUsers, teamDetail, teamList, LOAD_BOARD_ACCOUNTS } from './dispatch.ts';
import { invitations, reviewDetail, reviewQueue, reviewSummary } from './onboarding.ts';
import { announcementDetail, announcementList, announcementOptions, notifications, search, workspaceCounts } from './workspace.ts';
import { consents, driverList, driverProfile, due, existingDriverOptions, expiring, ownerDetail, ownerList, permitsYear, safetyPeople, unitDetail, unitList } from './safety.ts';
import { JOB_TITLES, MCS, PEOPLE, STAFF, at, fullName, uid } from './world.ts';

interface Ask { role: string; userId: string; query: URLSearchParams; params: string[]; body: Record<string, unknown> }
type Handler = (ask: Ask) => unknown;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const notFound = () => json({ message: 'Not found' }, 404);
const MANAGERS = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER'];
const SAFETY = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'];
/** Read routes: a path pattern (`:id` is one segment) and who may read it. */
const GETS: [pattern: string, roles: string[] | null, handler: Handler][] = [
  ['auth/me', null, ({ role }) => identityFor(role)],
  ['workspace/counts', null, ({ role, userId }) => workspaceCounts(role, userId)],
  ['notifications', MANAGERS, () => notifications()],
  ['search', null, ({ query, role, userId }) => search(query.get('q') ?? '', role, userId)],
  ['staff/signature', MANAGERS, () => ({ saved: null })],
  // Account security: an authenticator app with most recovery codes left, and Telegram alerts connected.
  ['auth/mfa', null, ({ role }) => ({ enabled: true, required: ['SYSTEM_ADMIN', 'GENERAL_MANAGER'].includes(role), policy: 'ADMINS', enabledAt: at(-120), recoveryCodesRemaining: 8, method: 'TOTP', emailCodesAvailable: true, email: STAFF[demoRole(role).staff].email })],
  ['auth/mfa/devices', null, () => ({ items: [] })],
  ['staff/telegram', null, ({ role }) => ({ available: true, connected: true, username: 'demo_' + demoRole(role).staff.toLowerCase(), alerts: ['REVIEW_WAITING', 'IT_SETUP_WAITING'] })],
  ['onboarding/summary', MANAGERS, ({ role, userId }) => reviewSummary(role, userId)],
  ['onboarding/review-queue', MANAGERS, ({ query, role, userId }) => reviewQueue(query, role, userId)],
  ['onboarding/invitations', MANAGERS, ({ role, userId }) => invitations(role, userId)],
  ['onboarding/applications/:id', MANAGERS, ({ params, role, userId }) => reviewDetail(params[0], role, userId)],
  ['users', ['SYSTEM_ADMIN'], () => staffUsers()],
  ['lists/mcs', [...MANAGERS, 'IT_SPECIALIST'], () => ({ items: MCS.map(mc => ({ id: mc.id, name: mc.name, mcNumber: mc.number, dotNumber: mc.dot, archived: false, accountsOnly: false, version: 1, usage: PEOPLE.filter(item => item.mc?.id === mc.id && item.status !== 'LEFT').length })), counts: { active: MCS.length, archived: 0 } })],
  ['lists/job-titles', [...MANAGERS, 'IT_SPECIALIST'], () => ({ items: JOB_TITLES.map(title => ({ ...title, archived: false, version: 1, usage: PEOPLE.filter(item => item.jobTitle?.id === title.id && item.status !== 'LEFT').length })), counts: { active: JOB_TITLES.length, archived: 0 } })],
  ['lists/load-board-accounts', [...MANAGERS, 'IT_SPECIALIST'], () => ({ items: LOAD_BOARD_ACCOUNTS.map(account => ({ ...account, placeholder: false, archived: false, version: 1, mcId: MCS.find(mc => mc.name === account.mc)?.id ?? null, companyName: null, accountsOnly: false })),
    counts: { active: LOAD_BOARD_ACCOUNTS.length, archived: 0 }, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, archived: false })) })],
  ['dispatch/summary', MANAGERS, () => dispatchSummary()],
  ['dispatch/teams', MANAGERS, () => teamList()],
  ['dispatch/teams/:id', MANAGERS, ({ params }) => teamDetail(params[0])],
  ['dispatch/members', MANAGERS, ({ query }) => memberList(query)],
  ['dispatch/members/suggest', MANAGERS, ({ query }) => memberSuggest(query.get('q') ?? '')],
  ['dispatch/members/:id', MANAGERS, ({ params }) => memberProfile(params[0])],
  ['dispatch/paperwork', MANAGERS, () => paperwork()],
  ['dispatch/promotions', MANAGERS, () => promotions()],
  ['dispatch/drivers', MANAGERS, () => dispatchDrivers()],
  ['dispatch/drivers/options', MANAGERS, () => driverOptions()],
  ['announcements', [...MANAGERS, 'TEAM_LEAD'], ({ role }) => announcementList(role)],
  ['announcements/options', [...MANAGERS, 'TEAM_LEAD'], ({ role }) => announcementOptions(role)],
  ['announcements/:id', [...MANAGERS, 'TEAM_LEAD'], ({ params, role }) => announcementDetail(params[0], role)],
  ['team', ['TEAM_LEAD'], () => leadTeam()],
  ['team/drivers', ['TEAM_LEAD'], () => dispatchDrivers(true)],
  ['team/drivers/options', ['TEAM_LEAD'], () => driverOptions(true)],
  ['team/load-board-requests', ['TEAM_LEAD'], () => []],
  ['team/load-board-accounts', ['TEAM_LEAD'], () => LOAD_BOARD_ACCOUNTS.filter(account => account.mc === 'Northwind Freight').map(account => ({ id: account.id, name: account.name, provider: account.provider, mc: account.mc, accountsOnly: false }))],
  // Photos: a drawn placeholder with initials, never a real photo.
  ['onboarding/applications/:id/photos/:id', MANAGERS, ({ params }) => portrait(params[0])],
  ['dispatch/members/:id/photos/:id', MANAGERS, ({ params }) => portrait(params[0])],
  ['member-photos/:id/:id', null, ({ params }) => portrait(params[0])],
  // Safety (phase 2): every Safety role and administrators read; results follow the driver's Safety Manager rule.
  ['safety/people', SAFETY, () => safetyPeople()],
  ['safety/drivers', SAFETY, () => driverList()],
  ['safety/drivers/existing/options', SAFETY, () => existingDriverOptions()],
  ['safety/drivers/:id', SAFETY, ({ params, role, userId }) => driverProfile(params[0], role, userId)],
  ['safety/expiring', SAFETY, () => expiring()],
  ['safety/due', SAFETY, ({ role, userId }) => due(role, userId)],
  ['safety/units', SAFETY, () => unitList()],
  ['safety/units/permits', SAFETY, () => permitsYear()],
  ['safety/units/:id', SAFETY, ({ params }) => unitDetail(params[0])],
  ['safety/owners', SAFETY, () => ownerList()],
  ['safety/owners/:id', SAFETY, ({ params }) => ownerDetail(params[0])],
  ['safety/consents', SAFETY, ({ role }) => consents(role)],
  // The dashboard's IT row (IT tasks themselves come in a later phase).
  ['it/onboarding', ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'IT_SPECIALIST'], ({ query }) => itQueue(query.get('status') ?? '')],
];

/** A placeholder photo: initials on a tinted square, as an SVG. */
function portrait(id: string) {
  const person = PEOPLE.find(item => item.id === id || item.applicationId === id);
  const initials = person ? person.firstName[0] + person.lastName[0] : 'NA', hue = (parseInt(id.slice(-4), 16) * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="hsl(${hue} 45% 88%)"/><circle cx="200" cy="120" r="62" fill="hsl(${hue} 35% 70%)"/><rect x="110" y="196" width="180" height="104" rx="90" fill="hsl(${hue} 35% 70%)"/><text x="200" y="138" text-anchor="middle" font-family="sans-serif" font-size="48" font-weight="600" fill="hsl(${hue} 40% 25%)">${initials}</text></svg>`;
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });
}

function itQueue(status: string): ItQueue {
  const nina = PEOPLE.find(item => item.id === uid(5, 6))!;
  const items = status === 'IN_PROGRESS' ? [{ id: uid(14, 6), applicationId: nina.applicationId!, purpose: 'DISPATCHER' as const, version: 4, status: 'IN_PROGRESS' as const, assignedRingCentralPhoneNumber: null, companyEmail: null,
    workPhoneVerifiedAt: null, completedAt: null, updatedAt: at(-1),
    profile: { legalFirstName: 'Nina', legalLastName: 'Okafor', preferredAmericanFirstName: 'Nina', preferredAmericanLastName: 'Okafor', proposedDisplayName: fullName(nina), personalPhoneNumber: nina.personalPhone, workPhoneNumber: null,
      personalEmail: nina.personalEmail, mcName: 'Northwind Freight', teamLead: 'Priya Shah', jobTitle: 'Dispatcher' } }] : [];
  return { items, total: status === 'COMPLETED' ? 11 : items.length, page: 1, pageCount: 1, pageSize: 5 };
}

function match(pattern: string, path: string): string[] | null {
  const want = pattern.split('/'), have = path.split('/');
  if (want.length !== have.length) return null;
  const params: string[] = [];
  for (let index = 0; index < want.length; index++) {
    if (want[index] === ':id') params.push(decodeURIComponent(have[index]));
    else if (want[index] !== have[index]) return null;
  }
  return params;
}

/** A believable success for a write: the body echoed back with its version moved on. Nothing is kept. */
function written(path: string, body: Record<string, unknown>) {
  if (path === 'onboarding/invitations') return json({ id: uid(11, 900), url: 'http://localhost:3100/apply#demo-link-nothing-was-created', expiresAt: at(7), createdAt: at(0), status: 'PENDING', email: null, expectedEmail: body.expectedEmail ?? null }, 201);
  if (path.startsWith('auth/') || path === 'notifications/read-all') return json({ ok: true, marked: 0 });
  const version = typeof body.version === 'number' ? body.version + 1 : 1;
  return json({ ...body, id: typeof body.id === 'string' ? body.id : uid(99, Date.now() % 1e8), version, demo: true, createdAt: at(0), updatedAt: at(0) }, 201);
}

/** The demo's answer to one API request, as the chosen role. */
export async function demoResponse(method: string, pathWithQuery: string, role: string | undefined, body?: string): Promise<Response> {
  const chosen = demoRole(role), userId = STAFF[chosen.staff].id;
  const [path, search = ''] = pathWithQuery.split('?');
  if (method !== 'GET' && method !== 'HEAD') {
    let parsed: Record<string, unknown> = {};
    try { parsed = body ? JSON.parse(body) as Record<string, unknown> : {}; } catch { return json({ message: 'Invalid JSON' }, 400); }
    return written(path, parsed);
  }
  // requirePage: the page is open to this role when its menu has the key, as the API decides from the same menu.
  const access = match('access/:id', path);
  if (access) return identityFor(chosen.role).navigation.some(item => item.key === access[0]) ? json({ ok: true }) : json({ message: 'Forbidden' }, 403);
  for (const [pattern, roles, handler] of GETS) {
    const params = match(pattern, path);
    if (!params) continue;
    if (roles && !roles.includes(chosen.role)) return json({ message: 'Forbidden' }, 403);
    const data = handler({ role: chosen.role, userId, query: new URLSearchParams(search), params, body: {} });
    return data instanceof Response ? data : data === null || data === undefined ? notFound() : json(data);
  }
  return notFound();
}
