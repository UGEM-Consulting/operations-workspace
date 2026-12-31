// The live demo's in-process API (AGENTS.md "Live demo"). Server pages (apiRequest) and the BFF route ask it instead of
// the API, as the chosen role. Reads answer from fictional records; writes answer success and save nothing. A path it
// doesn't know answers 404, so its page shows the usual empty or older-API state. Only bundled with DEMO_MODE=1 on a
// development server: every other build replaces this file with disabled.ts (next.config.ts).
import { demoRole, identityFor, LOAD_RECOVERY_ROLES, VIEWS_RECOVERIES } from './access.ts';
import { LOAD_RECOVERY_READERS, readerLoadRecoveries, readerLoadRecovery, readerLoadRecoveryCheck, readerLoadRecoveryOptions, reportedLoad, viewLoadRecoveries, viewLoadRecovery } from './load-recovery-readers.ts';
import { loadRecoveries, loadRecovery, loadRecoveryAmounts, loadRecoveryCalculation, loadRecoveryEstimate, loadRecoveryCheck, loadRecoveryOptions, startedLoadRecovery } from './load-recovery.ts';
import { bringBack, dispatchDrivers, dispatchSummary, driverOptions, existingAdd, existingCheck, existingOptions, leadTeam, memberList, memberProfile, memberSuggest, paperwork, promotions, teamDetail, teamList, LOAD_BOARD_ACCOUNTS } from './dispatch.ts';
import { invitations, returning, reviewDetail, reviewQueue, reviewSummary, unsentInvitation } from './onboarding.ts';
import { announcementDetail, announcementList, announcementOptions, notifications, search, workspaceCounts } from './workspace.ts';
import { accountRequest, coDriverAnswer, coDriverLines, coDriverReply, coDriverPanel, coDriverResults, itGuides, helpSettings, helpPeople, helpPossible, helpTicket, itDetail, itQueue, itTasks, needsYou, leaveDetail, morningPlan, removalDetail, seatRequest, setupPerson, staffCoDriverAnswer, staffCoDriverPanel, staffCoDriverSend, withEmailsLeft } from './it.ts';
import { accountsRegister, itCover, itTargets, loadBoardAccount, loadBoardAccounts, retention, retentionDue, retentionRuns, securitySettings, seatPeople, staffSecurity, systemHealth, telegramGroups, users, waysIn } from './admin.ts';
import { securityHistory } from './security.ts';
import { claimsCoDriverAnswer, claimsCoDriverPanel, charges, claim, claimGroups, claimIncidents, claims, duplicates, lossRun, claudeResults, claudeSettings, keywordResults, tryKeywords, companyDocs, importOptions, mcDocuments, policies, reportHandled, reportStart, reports } from './insurance.ts';
import { consents, driverList, driverProfile, due, existingDriverOptions, expiring, ownerDetail, ownerList, permitsYear, safetyPeople, unitDetail, unitList } from './safety.ts';
import { JOB_TITLES, MCS, PEOPLE, STAFF, at, uid } from './world.ts';
import { accountsNeedYou, accountsRegisterSays, turningOff } from './register-says.ts';
import { googleCheck, googleCompare, googleConnection, googleConnections, googleSettings, googleStatus } from './google.ts';
import { rcCheck, rcCompare, rcConnection, rcConnections, rcRead, rcReadAll } from './ringcentral.ts';
import { dispatchReport, insuranceReport, itReport, overviewReport, safetyReport } from './reports.ts';

// As the API, only administrators and the GM can open the dispatcher page the setup and leave steps and the Accounts register link to.
const withMemberLinks = <T extends object>(detail: T | null, role: string) => detail && { ...detail, canOpenMember: role === 'SYSTEM_ADMIN' || role === 'GENERAL_MANAGER' };
interface Ask { role: string; userId: string; query: URLSearchParams; params: string[]; body: Record<string, unknown> }
type Handler = (ask: Ask) => unknown;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const notFound = () => json({ message: 'Not found' }, 404);
const MANAGERS = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER'];
const IT = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'IT_SPECIALIST'];
const CLAIMS = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'INSURANCE_CLAIMS_MANAGER'];
const SAFETY = ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'];
/** Read routes: a path pattern (`:id` is one segment) and who may read it. */
const GETS: [pattern: string, roles: string[] | null, handler: Handler][] = [
  ['auth/me', null, ({ role }) => identityFor(role)],
  ['workspace/counts', null, ({ role, userId }) => workspaceCounts(role, userId)],
  ['notifications', [...MANAGERS, 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'], ({ role }) => notifications(role)],
  ['search', null, ({ query, role, userId }) => search(query.get('q') ?? '', role, userId)],
  ['staff/signature', MANAGERS, () => ({ saved: null })],
  // Account security: an authenticator app with most recovery codes left, and Telegram alerts connected.
  ['auth/mfa', null, ({ role }) => ({ enabled: true, required: ['SYSTEM_ADMIN', 'GENERAL_MANAGER'].includes(role), policy: 'ADMINS', enabledAt: at(-120), recoveryCodesRemaining: 8, method: 'TOTP', emailCodesAvailable: true, email: STAFF[demoRole(role).staff].email })],
  ['auth/mfa/devices', null, () => ({ items: [] })],
  // The last step of setting up an account (/login/link-google), as someone who just set theirs up.
  ['auth/google/setup', null, ({ role }) => ({ state: 'OFFER', email: STAFF[demoRole(role).staff].email, twoStep: true, viaEmail: false, landingPage: '/dashboard' })],
  ['auth/google', null, ({ role }) => googleStatus(role)],
  ['staff/telegram', null, ({ role }) => ({ available: true, connected: true, username: 'demo_' + demoRole(role).staff.toLowerCase(), alerts: role === 'RECOVERY_MANAGER' ? ['LOAD_RECOVERY'] : ['REVIEW_WAITING', 'IT_SETUP_WAITING'] })],
  ['onboarding/summary', MANAGERS, ({ role, userId }) => reviewSummary(role, userId)],
  ['onboarding/review-queue', MANAGERS, ({ query, role, userId }) => reviewQueue(query, role, userId)],
  ['onboarding/invitations', MANAGERS, ({ role, userId }) => invitations(role, userId)],
  ['onboarding/applications/:id', MANAGERS, ({ params, role, userId }) => reviewDetail(params[0], role, userId) ?? (unsentInvitation(params[0], role, userId) ? json({ message: 'Application has not been submitted.' }, 409) : null)],
  ['onboarding/applications/:id/returning', MANAGERS, ({ params, role, userId }) => returning(params[0], role, userId)],
  ['lists/mcs', [...MANAGERS, 'IT_SPECIALIST'], () => ({ items: MCS.map(mc => ({ id: mc.id, name: mc.name, mcNumber: mc.number, dotNumber: mc.dot, archived: false, accountsOnly: false, version: 1, usage: PEOPLE.filter(item => item.mc?.id === mc.id && item.status !== 'LEFT').length })), counts: { active: MCS.length, archived: 0 } })],
  ['lists/job-titles', [...MANAGERS, 'IT_SPECIALIST'], () => ({ items: JOB_TITLES.map(title => ({ ...title, archived: false, version: 1, usage: PEOPLE.filter(item => item.jobTitle?.id === title.id && item.status !== 'LEFT').length })), counts: { active: JOB_TITLES.length, archived: 0 } })],
  ['lists/load-board-accounts', [...MANAGERS, 'IT_SPECIALIST'], ({ role }) => loadBoardAccounts(role)],
  ['lists/load-board-accounts/:id', [...MANAGERS, 'IT_SPECIALIST'], ({ params, role }) => loadBoardAccount(params[0], role)],
  ['load-board-seats/people', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], () => seatPeople()],
  ['dispatch/summary', MANAGERS, () => dispatchSummary()],
  ['dispatch/teams', MANAGERS, () => teamList()],
  ['dispatch/teams/:id', MANAGERS, ({ params }) => teamDetail(params[0])],
  ['dispatch/members', MANAGERS, ({ query }) => memberList(query)],
  ['dispatch/members/suggest', MANAGERS, ({ query }) => memberSuggest(query.get('q') ?? '')],
  ['dispatch/members/:id/bring-back', MANAGERS, ({ params }) => bringBack(params[0])],
  ['dispatch/members/:id', MANAGERS, ({ params }) => memberProfile(params[0])],
  ['dispatch/paperwork', MANAGERS, () => paperwork()],
  ['dispatch/existing/options', MANAGERS, () => existingOptions()],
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
  ['safety/drivers', SAFETY, ({ role, userId }) => driverList(role, userId)],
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
  // IT (phase 3): IT specialists and administrators work these; the GM reads them.
  ['it/onboarding', IT, ({ query }) => itQueue(query.get('status') ?? '')],
  ['it/tasks/needs-you', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ role }) => needsYou(role)],
  ['it/tasks', IT, ({ query }) => itTasks(query)],
  // Section 73: before it/help/:id, so people is never read as an id.
  ['it/help/people', IT, ({ query }) => helpPeople(query.get('q') ?? '')],
  // Section 76 slice 3: a help ticket's screenshot is a drawn placeholder, never a real picture.
  ['it/help/:id/files/:id', IT, () => placeholderPhoto('Screenshot')],
  // The GM reads a request; IT answers it.
  ['it/help/:id', IT, ({ params, role }) => { const page = helpTicket(params[0]); return page && role === 'GENERAL_MANAGER' ? { ...page, canWrite: false } : page; }],
  ['settings/help', ['SYSTEM_ADMIN'], () => helpSettings()],
  // Section 74: possible requests from group messages.
  ['it/help-possible', IT, ({ role }) => helpPossible(role)],
  ['it/onboarding/:id', IT, ({ params, role }) => withMemberLinks(itDetail(params[0]), role)],
  ['it/onboarding/:id/photo', IT, ({ params }) => portrait(setupPerson(params[0]) ?? params[0])],
  ['it/removals/:id', IT, ({ params }) => removalDetail(params[0])],
  ['it/leave/:id', IT, ({ params, role }) => withMemberLinks(leaveDetail(params[0]), role)],
  ['it/accounts/:id', IT, ({ params }) => accountRequest(params[0])],
  ['load-board-requests/:id', [...IT, 'DISPATCHER_MANAGER'], ({ params, role }) => seatRequest(params[0], role)],
  // Section 98: load recovery.
  ['load-recoveries', [...LOAD_RECOVERY_ROLES, ...LOAD_RECOVERY_READERS], ({ query, role }) => LOAD_RECOVERY_READERS.includes(role) ? readerLoadRecoveries(query, role) : loadRecoveries(query)],
  ['view/load-recoveries', VIEWS_RECOVERIES, ({ query }) => viewLoadRecoveries(query)],
  ['view/load-recoveries/:id', VIEWS_RECOVERIES, ({ params }) => viewLoadRecovery(params[0])],
  ['load-recoveries/options', [...LOAD_RECOVERY_ROLES, ...LOAD_RECOVERY_READERS], ({ role }) => LOAD_RECOVERY_READERS.includes(role) ? readerLoadRecoveryOptions(role) : loadRecoveryOptions()],
  // A drawn page for each receipt, never a real one.
  ['load-recoveries/:id/receipts/:id/file', LOAD_RECOVERY_ROLES, () => placeholderPdf('Receipt')],
  ['load-recoveries/:id/receipts/:id/download', LOAD_RECOVERY_ROLES, () => placeholderPdf('Receipt')],
  ['load-recoveries/:id', [...LOAD_RECOVERY_ROLES, ...LOAD_RECOVERY_READERS], ({ params, role }) => LOAD_RECOVERY_READERS.includes(role) ? readerLoadRecovery(params[0], role) : loadRecovery(params[0], role)],
  // Insurance (phase 4): the claims manager, the GM and administrators.
  // Reports (section 62): each role's tabs, fictional counts that follow the period asked for.
  ['reports/overview', ['SYSTEM_ADMIN', 'GENERAL_MANAGER'], ({ query }) => overviewReport(query)],
  ['reports/dispatch', ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'DISPATCHER_MANAGER', 'TEAM_LEAD'], ({ query, role }) => dispatchReport(query, role)],
  ['reports/safety', ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'], ({ query, role }) => safetyReport(query, role)],
  ['reports/it', ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'IT_SPECIALIST'], ({ query }) => itReport(query)],
  ['reports/insurance/loss-run', CLAIMS, ({ query }) => lossRun(query)],
  ['reports/insurance', CLAIMS, ({ query }) => insuranceReport(query)],
  ['claims', CLAIMS, ({ query }) => claims(query)],
  ['claims/charges', CLAIMS, () => charges()],
  ['claims/import/options', CLAIMS, () => importOptions()],
  ['claims/duplicates', CLAIMS, ({ query }) => duplicates(query)],
  ['claims/:id', CLAIMS, ({ params }) => claim(params[0])],
  ['claims/:id/incidents', CLAIMS, ({ params }) => claimIncidents(params[0])],
  ['claims/:id/files/:id', CLAIMS, () => placeholderPhoto('Claim photo')],
  ['insurance/policies', CLAIMS, () => policies()],
  ['company-documents', CLAIMS, () => companyDocs()],
  ['company-documents/mcs/:id', CLAIMS, ({ params }) => mcDocuments(params[0])],
  ['claim-reports', CLAIMS, ({ query }) => reports(query.get('tab') ?? 'WAITING')],
  ['claim-reports/groups', CLAIMS, () => claimGroups()],
  ['claim-reports/keyword-results', CLAIMS, () => keywordResults()],
  ['claim-reports/:id/start', CLAIMS, ({ params }) => reportHandled(params[0]) ? json({ message: 'This report was already handled.' }, 409) : reportStart(params[0])],
  ['claim-reports/:id/photos/:id', CLAIMS, () => placeholderPhoto('Photo from Telegram')],
  // Admin (phase 3).
  ['telegram/groups', ['SYSTEM_ADMIN', 'GENERAL_MANAGER'], () => telegramGroups()],
  ['users', ['SYSTEM_ADMIN'], () => users()],
  ['it/guides', IT, ({ role }) => itGuides(role)],
  // Section 76 slice 2: the Co-driver panel, for IT and everyday administrators only.
  ['co-driver', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ query, role }) => coDriverPanel(query.get('ticketId'), role, query)],
  ['claude-settings', ['SYSTEM_ADMIN'], () => claudeSettings()],
  // Section 80: the claims Co-driver's panel, for the Claims manager and the administrator.
  ['claims-co-driver', ['SYSTEM_ADMIN', 'INSURANCE_CLAIMS_MANAGER'], ({ query, role }) => claimsCoDriverPanel(query.get('reportId'), role, query.get('claimId'))],
  // Section 81 slice 6: Co-driver for staff's panel, for the staff roles (the demo shows it for the Dispatch manager).
  ['co-driver/staff', ['DISPATCHER_MANAGER', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'], () => staffCoDriverPanel()],
  ['claude-settings/results', ['SYSTEM_ADMIN'], ({ query }) => claudeResults(query.get('period'))],
  ['claude-settings/co-driver-results', ['SYSTEM_ADMIN'], () => coDriverResults()],
  ['settings/security', ['SYSTEM_ADMIN'], () => securitySettings()],
  ['security', ['SYSTEM_ADMIN'], () => staffSecurity()],
  ['security/history', ['SYSTEM_ADMIN'], ({ query }) => securityHistory(query) ?? json({ message: 'There is no account like that. Show everyone instead.', reason: 'NO_PERSON' }, 400)],
  ['users/:id/ways-in', ['SYSTEM_ADMIN'], ({ params }) => waysIn(params[0])],
  ['system-health', ['SYSTEM_ADMIN'], () => systemHealth()],
  ['system-health/needs-you', ['SYSTEM_ADMIN'], () => ({ jobs: systemHealth().jobs.filter(job => job.needsLook), waiting: [{ outbox: 'SAFETY', waiting: 4, inJobs: true }] })],
  ['accounts-register', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ role }) => withMemberLinks(accountsRegister(), role)],
  ['accounts-register/needs-you', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ role }) => accountsNeedYou(role)],
  ['accounts-register/says', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ role }) => withMemberLinks(accountsRegisterSays(role), role)],
  ['accounts-register/turning-off/:id/:id/:id', ['SYSTEM_ADMIN'], ({ params }) => turningOff(params[0], params[1], params[2])],
  // Section 71 part 2: Google Workspace read-only checks.
  ['google/settings', ['SYSTEM_ADMIN'], () => googleSettings()],
  ['google/staff', ['SYSTEM_ADMIN'], () => ({ on: true, suspended: [] })],
  // Section 89: Settings › RingCentral, MCs' own accounts.
  ['ringcentral/connections', ['SYSTEM_ADMIN'], () => rcConnections()],
  ['ringcentral/connections/:id', ['SYSTEM_ADMIN'], ({ params }) => rcConnection(params[0])],
  // Slice 3: Compared with RingCentral, and what the register and IT's home ask of it.
  ['ringcentral/compare', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ role }) => rcCompare(role)],
  ['ringcentral/status', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], ({ role }) => ({ on: true, leftEnabled: rcCompare(role).rows.filter(row => row.kind === 'LEFT_ENABLED' && !row.known).length })],
  // Slice 2: what RingCentral says on IT's checklists.
  ['ringcentral/checks/:id/:id', IT, ({ params }) => rcCheck(params[0], params[1])],
  // Section 75: other MCs' own Google accounts.
  ['google/connections', ['SYSTEM_ADMIN'], () => googleConnections()],
  ['google/connections/:id', ['SYSTEM_ADMIN'], ({ params }) => googleConnection(params[0])],
  ['google/compare', ['SYSTEM_ADMIN', 'IT_SPECIALIST'], () => googleCompare()],
  ['google/checks/:id/:id', IT, ({ params }) => googleCheck(params[0], params[1])],
  ['settings/it-targets', ['SYSTEM_ADMIN', 'IT_SPECIALIST', 'GENERAL_MANAGER'], () => itTargets()],
  ['settings/it-cover', ['SYSTEM_ADMIN'], () => itCover()],
  ['retention', ['SYSTEM_ADMIN'], () => retention()],
  ['retention/due', ['SYSTEM_ADMIN'], () => retentionDue()],
  ['retention/runs', ['SYSTEM_ADMIN'], () => retentionRuns()],
];

/** A placeholder photo: initials on a tinted square, as an SVG. */
function portrait(id: string) {
  const person = PEOPLE.find(item => item.id === id || item.applicationId === id);
  const initials = person ? person.firstName[0] + person.lastName[0] : 'NA', hue = (parseInt(id.slice(-4), 16) * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="hsl(${hue} 45% 88%)"/><circle cx="200" cy="120" r="62" fill="hsl(${hue} 35% 70%)"/><rect x="110" y="196" width="180" height="104" rx="90" fill="hsl(${hue} 35% 70%)"/><text x="200" y="138" text-anchor="middle" font-family="sans-serif" font-size="48" font-weight="600" fill="hsl(${hue} 40% 25%)">${initials}</text></svg>`;
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });
}

/** A placeholder for a photo of damage: a labelled grey card, never a real picture. */
function placeholderPhoto(label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#d9dde3"/><rect x="120" y="95" width="160" height="110" rx="10" fill="#b5bcc6"/><circle cx="200" cy="150" r="32" fill="#d9dde3"/><text x="200" y="245" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#4b5563">${label} (demo)</text></svg>`;
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });
}

/** One page that only says what it stands for. */
function placeholderPdf(label: string) {
  const text = `BT /F1 24 Tf 60 420 Td (${label} \\(demo\\)) Tj ET`;
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 480] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let body = '%PDF-1.4\n';
  const at = parts.map((part, index) => { const start = body.length; body += `${index + 1} 0 obj\n${part}\nendobj\n`; return start; });
  const rows = at.map(start => `${String(start).padStart(10, '0')} 00000 n \n`).join('');
  return new Response(`${body}xref\n0 6\n0000000000 65535 f \n${rows}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`, { headers: { 'content-type': 'application/pdf' } });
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
function written(path: string, body: Record<string, unknown>, role: string) {
  // Section 82: an Active updater's email is refused, someone who left gets a note (the API's words for these two people).
  if (path === 'onboarding/invitations/expected-email' || (path === 'onboarding/invitations' && body.email === 'mia.t@example.test')) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const here = { kind: 'HERE_NOW', message: 'Mia Torres already works here as an updater (Northwind Freight). To make them a dispatcher, promote them from their page; no new application is needed.', open: { id: uid(5, 11), name: 'Mia Torres' } };
    if (path === 'onboarding/invitations') return json({ message: here.message, statusCode: 400 }, 400);
    if (email === 'mia.t@example.test') return json(here);
    if (email === 'owen.p@example.test') return json({ kind: 'LEFT', title: 'Owen Price worked here before', open: { id: uid(5, 12), name: 'Owen Price' },
      message: 'Dispatcher at Cedar Line Carriers until ' + new Date(at(-40)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) + '. You can bring them back with Rehire on their page (same record; IT can restore their email and number), or create this link to collect new details, photos, NDA and SOP. Approval links the two records.' });
    return json({ kind: 'NONE' });
  }
  if (path === 'onboarding/invitations') return json({ id: uid(11, 900), url: 'http://localhost:3100/apply#demo-link-nothing-was-created', expiresAt: at(7), createdAt: at(0), status: 'PENDING', email: null, expectedEmail: body.expectedEmail ?? null }, 201);
  // Section 104: any sign-up link opens the form for a made-up role, and sending it answers as sent; nothing is kept.
  if (path === 'sign-up/open') return json({ state: 'OPEN', role: 'DISPATCHER_MANAGER' });
  if (path === 'sign-up/send') return json({ state: 'WAITING' });
  // Sign in with Google can't go to Google in the demo: linking says so instead of opening a page that isn't there.
  if (path === 'auth/google/link' || path === 'auth/google/start') return json({ message: 'The demo doesn’t go to Google. Nothing was linked.' }, 400);
  if (path.startsWith('auth/') || path === 'notifications/read-all') return json({ ok: true, marked: 0 });
  if (path === 'claim-reports/keywords/try') return json(tryKeywords(body));
  if (path === 'google/settings/test') return json(googleSettings().lastTest);
  // Section 89: adding an MC's account opens the demo's connected one; a test answers as the stored one; nothing is kept.
  if (path === 'ringcentral/connections') return json(rcConnections().connections[0], 201);
  const rcMc = match('ringcentral/connections/:id/:id', path);
  if (rcMc?.[1] === 'test') { const one = rcConnection(rcMc[0]); return one ? json({ ...(one.lastTest ?? rcConnections().connections[0].lastTest), at: at(0) }) : notFound(); }
  if (rcMc?.[1] === 'credentials') { const one = rcConnection(rcMc[0]); return one ? json({ ...one, version: one.version + 1, state: 'NOT_TESTED', lastTest: null, lastTestAt: null, testPassedAt: null, refusedAt: null, refusedCode: null }) : notFound(); }
  if (rcMc?.[1] === 'checks') { const one = rcConnection(rcMc[0]); return one ? json({ ...one, version: one.version + 1, checksOn: !!body.checksOn }) : notFound(); }
  if (rcMc?.[1] === 'read') return json(rcRead(rcMc[0]));
  if (rcMc?.[1] === 'remove') return json({ removed: true });
  if (path === 'google/read') return json({ read: true, users: 64, members: 23, at: at(0) });
  // Section 75: adding a connection opens the demo's connected one; a test answers as the stored one; nothing is kept.
  if (path === 'google/connections') return json(googleConnections().connections[0], 201);
  const connection = match('google/connections/:id/:id', path);
  if (connection?.[1] === 'test') return json(googleConnection(connection[0])?.lastTest ?? { at: at(0), steps: [] });
  if (connection?.[1] === 'remove') return json({ removed: true, readings: 0, known: 0, links: 0 });
  if (connection?.[1] === 'key') return json(googleConnection(connection[0]));
  if (connection?.[1] === 'settings') { const one = googleConnection(connection[0]); return one ? json({ ...one, version: one.version + 1 }) : notFound(); }
  // Section 73: a help request added by hand opens the demo's own one (nothing is kept).
  if (path === 'it/help') return json({ id: '00000000-0000-4000-8000-000000073002', number: 'H-0014' });
  // Section 74: deciding a possible request opens the demo's own request; Try a message answers with made-up words.
  if (match('it/help-possible/:id/:id', path)) return json({ id: '00000000-0000-4000-8000-000000069001', number: 'H-0012', forgotten: true });
  if (path === 'settings/help/keywords/try') return json({ result: 'POSSIBLE', word: 'не работает', urgent: false, claude: { verdict: 'IT', sure: 'HIGH', kind: 'EMAIL', broken: false, summary: 'Demo: an email problem' } });
  // Part 3: a one-click action answers as Google would; nothing is created or changed, and the password is made up.
  const google = match('google/actions/:id/:id/:id', path);
  // A checklist step saved: the checklist answers with that step as sent (the version moved on), so the page shows it; nothing is kept.
  const step = match('it/onboarding/:id/tasks/:id', path) ?? match('it/removals/:id/tasks/:id', path) ?? match('it/leave/:id/tasks/:id', path);
  if (step) {
    const detail = path.startsWith('it/onboarding/') ? itDetail(step[0]) : path.startsWith('it/leave/') ? leaveDetail(step[0]) : removalDetail(step[0]);
    if (!detail) return notFound();
    // Section 88: what was done with the main email is kept on the answer, and what is left follows it.
    if (path.startsWith('it/removals/') && typeof body.emailDone === 'string') { const removal = removalDetail(step[0])!; Object.assign(detail, withEmailsLeft({ ...removal, request: { ...removal.request, emailDone: body.emailDone as 'ARCHIVED' } })); }
    return json({ ...detail, request: { ...detail.request, version: (typeof body.version === 'number' ? body.version : detail.request.version) + 1, ...(Array.isArray(body.ringCentralOff) ? { ringCentralOff: body.ringCentralOff } : {}) },
      tasks: detail.tasks.map(task => task.key === step[1] && typeof body.status === 'string' ? { ...task, status: body.status, updatedAt: at(0) } : task) });
  }
  // Section 83 slice 2: Add or Remove on Compared with Google answers as Google would; nothing changes.
  if (path === 'google/compare/group') return json({ email: body.email, group: 'the Dispatch group (demo)', done: body.kind === 'GROUP_MISSING' ? 'ADDED' : 'REMOVED', already: false, unconfirmed: false, recorded: true });
  // Section 83: the Dispatch group buttons (and Archive's tick) answer as Google would; nothing changes.
  if (google?.[2] === 'group') return json({ email: 'demo', group: 'the Dispatch group (demo)', done: body.action === 'ADD' ? 'ADDED' : 'REMOVED', already: false, unconfirmed: false });
  if (google) return google[2] === 'close' ? json({ email: 'demo', done: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS', 'SUSPENDED'], emailDone: 'SUSPENDED', ...(body.group === true ? { group: { done: 'REMOVED' } } : {}) })
    : google[2] === 'delete' ? json(body.files === 'MOVE' ? { email: 'demo', emailDone: 'SUSPENDED', moving: true, to: 'the manager (demo)', unconfirmed: false, skipped: [] } : { email: 'demo', emailDone: 'DELETED', unconfirmed: false })
    // Section 71 part B, slice 3: the transfer's buttons answer the removal's follow-ups as they are (nothing changes in the demo).
    : ['delete-now', 'transfer', 'transfer-check'].includes(google[2]) ? json(removalDetail(google[1])?.followUps ?? [])
    : json({ email: 'the account (demo)', unit: '/Dispatch', password: 'DEMO-NOTA-REAL-PASS' });
  // Section 71 part B: Mark as done answers the removal's follow-ups with that one done (nothing is kept).
  const followUp = match('it/removals/:id/follow-ups/:id/done', path);
  if (followUp) return json((removalDetail(followUp[0])?.followUps ?? []).map(item => item.id === followUp[1] ? { ...item, doneAt: at(0), doneByName: 'You (demo)', version: item.version + 1 } : item));
  // Section 84: recording a seat answers the removal with that seat done and one fewer left (nothing is kept).
  const seat = match('it/removals/:id/seats/:id', path);
  if (seat) { const removal = removalDetail(seat[0]); if (!removal) return notFound();
    const seats = (removal.seats ?? []).map(item => item.id === seat[1] ? { ...item, status: 'ENDED', done: { byName: 'You (demo)', at: at(0) } } : item);
    const done = seats.find(item => item.id === seat[1]);
    const activity = [...removal.activity, ...(done ? [{ id: `${seat[1]}-recorded`, event: 'SEAT_RECORDED', createdAt: at(0), metadata: { seatId: done.id, provider: done.provider, account: done.account } }] : [])];
    return json({ ...removal, seats, activity, seatsLeft: seats.filter(item => item.record === 'ENDED' && !item.done).length, request: { ...removal.request, version: removal.request.version + 1 } }); }
  // Section 88: an email at another company recorded by hand answers the removal with that one recorded; its Google button says it was closed.
  const other = match('it/removals/:id/accounts/:id', path);
  if (other) { const removal = removalDetail(other[0]), item = removal?.otherEmails?.find(entry => entry.id === other[1]); if (!removal || !item) return notFound();
    const did = body.outcome === 'PASSWORD_NOT_CHANGED' ? null : body.outcome as 'ARCHIVED';
    return json(withEmailsLeft({ ...removal, otherEmails: removal.otherEmails!.map(entry => entry === item ? { ...entry, done: did && { did, by: 'HAND' as const, byName: 'You (demo)', at: at(0) } } : entry),
      tasks: removal.tasks.map(task => task.key === 'GOOGLE_WORKSPACE' ? { ...task, status: 'IN_PROGRESS' as const, updatedAt: at(0) } : task),
      activity: [...removal.activity, { id: `${item.id}-recorded`, event: 'OTHER_EMAIL_CLOSED', createdAt: at(0), metadata: { key: 'GOOGLE_WORKSPACE', accountId: item.id, company: item.company, result: did ? 'DONE' : 'UNDONE', by: 'HAND', did } }], request: { ...removal.request, version: removal.request.version + 1 } })); }
  // Section 95: the same for a number at another company: every part now off.
  const numbered = match('it/removals/:id/numbers/:id', path);
  if (numbered) { const removal = removalDetail(numbered[0]), item = removal?.otherNumbers?.find(entry => entry.id === numbered[1]); if (!removal || !item) return notFound();
    const off = (Array.isArray(body.ringCentralOff) ? body.ringCentralOff : []) as typeof item.off, numbers = removal.otherNumbers!.map(entry => entry === item ? { ...entry, off, done: off.length ? { byName: 'You (demo)', at: at(0) } : null } : entry);
    return json({ ...removal, otherNumbers: numbers, numbersLeft: { main: removal.numbersLeft!.main, others: numbers.filter(entry => !entry.kept && entry.off.length < 4).map(entry => entry.id) },
      activity: [...removal.activity, { id: `${item.id}-number`, event: 'OTHER_NUMBER_OFF', createdAt: at(0), byName: 'You (demo)', metadata: { key: 'RINGCENTRAL', accountId: item.id, company: item.company, ringCentralOff: off.join(',') } }], request: { ...removal.request, version: removal.request.version + 1 } }); }
  if (match('google/actions/removal/:id/accounts/:id/close', path)) return json({ email: 'demo', company: 'demo', done: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS', 'ARCHIVED'], emailDone: 'ARCHIVED', skipped: [], recorded: true, ...(body.group === true ? { group: { done: 'REMOVED', group: 'the Dispatch group (demo)', recorded: true } } : {}) });
  // Slice 2: the same for an account request, whose task is then completed with its own route below.
  if (match('google/actions/account/:id/close', path)) return json({ email: 'demo', done: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS', 'SUSPENDED'], emailDone: 'SUSPENDED', forward: false, skipped: [], recorded: true });
  const requestTask = match('it/accounts/:id/tasks/:id', path), requested = requestTask && accountRequest(requestTask[0]);
  if (requestTask) return requested ? json({ ...requested, request: { ...requested.request, version: requested.request.version + 1, status: 'IN_PROGRESS', ...(Array.isArray(body.ringCentralOff) ? { ringCentralOff: body.ringCentralOff as [] } : {}) }, tasks: requested.tasks.map(task => task.key === requestTask[1] ? { ...task, status: body.status, notes: body.notes ?? task.notes, updatedAt: at(0) } : task) }) : notFound();
  if (path === 'ringcentral/read') return json(body.account === 'all' ? rcReadAll() : rcRead(String(body.account)));
  // Section 92 slice 4: the demo takes any 6 digits but 000000, so the refusal can be shown too.
  if (path.startsWith('users') && body.code === '000000') return json({ message: 'That code didn’t work. Wait for the next one in your app, then enter it.', reason: 'CODE_WRONG' }, 400);
  if (path === 'users' || (match('users/:id', path) && body.generatePassword === true)) return json({ generatedPassword: 'DEMO-NOTA-REAL-PASS' });
  // Section 92: Secure account, Sign out everywhere and Reset two-step answer as the API would, with a made-up password; nothing changes.
  const secured = match('users/:id/secure', path) ?? match('users/:id/sign-out', path) ?? match('users/:id/mfa/reset', path);
  if (secured) { const person = staffSecurity().people.find(item => item.id === secured[0]), ways = waysIn(secured[0]), keep = (body.keep ?? {}) as Record<string, string>;
    if (!person || !ways) return notFound();
    if (path.endsWith('/sign-out')) return json({ devices: person.devices });
    if (path.endsWith('/mfa/reset')) return json({ mfaEnabled: false, generatedPassword: 'DEMO-NOTA-REAL-PASS', email: person.email, done: { devices: person.devices, twoStep: true, signature: ways.signature } });
    return json({ generatedPassword: 'DEMO-NOTA-REAL-PASS', email: person.email, done: { devices: person.devices, google: !!ways.google && !keep.google, telegram: !!ways.telegram && !keep.telegram, twoStep: !!ways.twoStep && !keep.twoStep, signature: ways.signature } }); }
  const rcRecheck = match('ringcentral/checks/:id/:id', path);
  if (rcRecheck) return rcCheck(rcRecheck[0], rcRecheck[1]) ? json(rcCheck(rcRecheck[0], rcRecheck[1])) : notFound();
  const recheck = match('google/checks/:id/:id', path);
  if (recheck) return googleCheck(recheck[0], recheck[1]) ? json(googleCheck(recheck[0], recheck[1])) : notFound();
  // Section 76 slice 2: a Co-driver question answers fixed fictional words; Useful and Save as a note keep nothing.
  // Section 81 slice 1: a streamed question plays its answer back as JSON lines, part by part (all at once here).
  if (path === 'co-driver/ask') return body.stream === true ? new Response(coDriverLines(coDriverAnswer(body)), { headers: { 'content-type': 'application/x-ndjson' } }) : json(coDriverAnswer(body));
  // Section 81 slice 5: a fixed draft in the person's language (or the one picked), claiming nothing IT hasn't done.
  if (path === 'co-driver/reply') return json(coDriverReply(body));
  if (path === 'co-driver/note') return json(typeof body.ticketId === 'string' ? { version: (typeof body.version === 'number' ? body.version : 1) + 1 } : { saved: true });
  if (match('co-driver/uses/:id/useful', path)) return json({ useful: body.useful === true, reason: body.useful === true ? null : typeof body.reason === 'string' ? body.reason : null, note: body.useful === true ? null : typeof body.note === 'string' ? body.note : null });
  // Section 100: Add existing dispatchers checks and adds the rows sent; nothing is kept.
  if (path === 'dispatch/existing/check') return json(existingCheck(body));
  if (path === 'dispatch/existing/add') return json(existingAdd(body), 201);
  // Section 98: the form's warnings, and a new one opens a recovery that is there.
  if (path === 'load-recoveries/check') return json(LOAD_RECOVERY_READERS.includes(role) ? readerLoadRecoveryCheck(body, role) : loadRecoveryCheck(body));
  if (path === 'load-recoveries/report') return json(reportedLoad(), 201);
  if (path === 'load-recoveries') return json(startedLoadRecovery(), 201);
  const typedAmounts = match('load-recoveries/:id/amounts/calculate', path);
  if (typedAmounts) { const found = loadRecoveryAmounts(typedAmounts[0], body); return found ? json(found) : notFound(); }
  const measured = match('load-recoveries/:id/estimates', path);
  if (measured) { const found = loadRecoveryEstimate(measured[0], body); return found ? json(found) : notFound(); }
  const worked = match('load-recoveries/:id/calculate', path);
  if (worked) { const found = loadRecoveryCalculation(worked[0], body); return found ? json(found) : notFound(); }
  // Section 80: a claims question answers fixed fictional words; a report already handled is refused as the API does.
  // Section 100: Start claim opens a claim that is there; nothing is kept.
  if (path === 'claims') { const [first] = claims(new URLSearchParams()).items; return json({ id: first.id, number: `C-${String(first.number).padStart(4, '0')}` }, 201); }
  if (path === 'claims-co-driver/ask') {
    const answer = claimsCoDriverAnswer(body, role);
    if ('refused' in answer) return 'reason' in answer ? json({ message: 'This claim is in suit or on hold: Co-driver doesn’t read it. Nothing was sent.', reason: 'ON_HOLD' }, 409)
      : json({ message: 'This report is already in a claim, so Co-driver won’t fill in a new claim from it. Nothing was sent.', reason: 'IN_CLAIM' }, 409);
    return json(answer);
  }
  if (match('claims-co-driver/uses/:id/useful', path)) return json({ useful: body.useful === true });
  // Section 81 slice 6: Co-driver for staff answers from the demo's guides for staff, or no guide; Send to IT answers H-0031 (nothing is kept).
  if (path === 'co-driver/staff/ask') return json(staffCoDriverAnswer(body));
  if (path === 'co-driver/staff/send') return json(staffCoDriverSend());
  if (match('co-driver/staff/uses/:id/useful', path)) return json({ useful: body.useful === true });
  if (path === 'claude-settings/staff-co-driver') return json({ version: (typeof body.version === 'number' ? body.version : 1) + 1 });
  // Slice 2: Save as a note answers saved; nothing is kept.
  if (path === 'claims-co-driver/note') return json({ version: (typeof body.version === 'number' ? body.version : 1) + 1 });
  // Section 68 parts 1 and 2: the morning plan and the note and vendor drafts, with made-up words (the demo doesn't ask Claude).
  if (path === 'it/morning-plan') return json(morningPlan(role));
  if (path === 'it/drafts') return json(body.kind === 'VENDOR'
    ? { draft: 'Hello, demo: we still can’t assign a number to a new user because the extension range on our account is locked. Could you unlock it or tell us what you need from us? Thank you.', sent: 'Step: RingCentral (setting up a new staff member)\nWhat IT typed: demo, with numbers masked as [number 1]', cost: 0.01 }
    : { draft: 'Demo: waiting on RingCentral support: the number can’t be assigned until they unlock the extension range. Call them back Wednesday.', sent: 'Step: RingCentral (setting up a new staff member)\nWhat IT typed: demo, with numbers masked as [number 1]', cost: 0.01 });
  // Section 68 part 3: Draft with Claude on an IT guide, with made-up steps (the demo doesn't ask Claude).
  if (path === 'it/guides/draft') return json({ text: '1. Demo: open the admin console for this step.\n2. Demo: do what the step asks.\n3. Back here: mark the step Completed.', sent: 'Demo: the step’s words and the manager’s choice', shortened: false });
  // Section 66: Draft with Claude, with made-up words (the demo doesn't ask Claude).
  if (path === 'claim-reports/settings/draft') { const ask = (body ?? {}) as { field?: string; language?: string }, russian = ask.language === 'ru';
    return json({ text: ask.field === 'pinText' ? (russian ? '📸 Повреждение, авария или страховой случай? (демо)' : '📸 Зыян, кырсык же камсыздандыруу окуясы? (демо)')
      : russian ? 'Демо: список фото' : 'Демо: сүрөттөрдүн тизмеси' }); }
  // Section 72: a video upload in the demo goes through the pieces route (as in development); nothing is kept.
  if (match('claims/:id/videos/uploads', path)) return json({ uploadId: uid(98, Date.now() % 1e8), url: null, pieceBytes: 3 * 1024 * 1024, local: true });
  if (match('claims/:id/videos/uploads/:id/piece', path)) { const data = typeof body.data === 'string' ? body.data : ''; return json({ received: (typeof body.offset === 'number' ? body.offset : 0) + Math.floor(data.length * 3 / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0) }); }
  const finished = match('claims/:id/videos/uploads/:id/done', path);
  if (finished) return json({ id: finished[0], version: 2, fileId: uid(97, Date.now() % 1e8) });
  if (match('claims/:id/videos/uploads/:id/cancel', path)) return json({ cancelled: true });
  if (match('claims/:id/videos/uploads/:id/alive', path)) return json({ alive: true });
  const separated = match('claim-reports/groups/:id/separate', path) ?? match('claim-reports/groups/:id/continue', path) ?? match('claim-reports/groups/:id/not-same', path);
  if (separated) return json({ id: separated[0], version: typeof body.version === 'number' ? body.version + 1 : 1 });
  // Owen's closed account had an owner before him: opening it again asks for IT's confirmation, as the API does.
  if (path === `company-accounts/${uid(88, 20)}` && body.status === 'ACTIVE' && !body.previousOwnerConfirmed) return json({ message: 'This company email was Mia Torres’s. Check with IT, then tick “IT confirmed it’s Owen’s now” to save it.', reason: 'PREVIOUS_OWNER' }, 409);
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
    return written(path, parsed, chosen.role);
  }
  // requirePage: the page is open to this role when its menu has the key, as the API decides from the same menu.
  const access = match('access/:id', path);
  if (access) return identityFor(chosen.role).navigation.some(item => item.key === access[0]) ? json({ ok: true }) : json({ message: 'Forbidden' }, 403);
  for (const [pattern, roles, handler] of GETS) {
    const params = match(pattern, path);
    if (!params) continue;
    if (roles && !roles.includes(chosen.role)) return json({ message: 'Forbidden' }, 403);
    const data = handler({ role: chosen.role, userId, query: new URLSearchParams(search), params, body: {} });
    return data instanceof Response ? data : data === null || data === undefined ? missing(path) : json(data);
  }
  return missing(path);
}
// The visual check (scripts/check-visual.mjs) counts the reads the demo has no record for; it reads this line from the server output.
function missing(path: string) {
  if (process.env.DEMO_REPORT_MISSING === '1') console.warn(`[demo-missing] GET ${path}`);
  return notFound();
}
