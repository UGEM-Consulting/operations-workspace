// The live demo's records must read as the real API's answers: each is checked with the schema its page uses, so a field
// a page newly requires fails here (and the records' web types fail typecheck) until the demo records gain it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { z } from 'zod';
import { announcementDetailSchema, announcementListSchema, announcementOptionsSchema, dispatchDriverListSchema, dispatchDriverOptionsSchema, identitySchema, invitationListSchema, loadBoardAccountsSchema,
  existingOptionsSchema, managedListSchema, memberListSchema, memberProfileSchema, paperworkSchema, promotionListSchema, returningStatusSchema, reviewDetailSchema, teamDetailSchema, teamListSchema, teamViewSchema, workspaceCountsSchema,
  itTasksSchema, itGuidesSchema, helpTicketSchema, helpSettingsSchema, itDetailSchema, itRemovalSchema, itLeaveSchema, itAccountRequestSchema, seatRequestDetailSchema, loadBoardAccountSchema, seatPeopleSchema, staffSecuritySchema, securityHistorySchema, waysInSchema, needsYouJobsSchema, systemHealthSchema, accountsNeedYouSchema, accountsRegisterSchema, registerSaysSchema, turningOffSchema, itTargetsSchema, itCoverSchema,
  consentListSchema, driverListSchema, driverProfileSchema, dueReviewsSchema, existingDriverOptionsSchema, expiringSchema, ownerDetailSchema, ownerListSchema, permitsYearSchema, safetyPeopleSchema, unitDetailSchema, unitListSchema,
  companyDocsListSchema, mcDocumentsSchema, policyListSchema, claimListSchema, claimDetailSchema, chargeListSchema, claimReportListSchema, claimGroupsSchema, claudeSettingsSchema, claudeResultsSchema, coDriverResultsSchema, keywordResultsSchema } from '../lib/api-schemas.ts';
import type { Calculation, Estimate, RecoveryDetail } from '@/features/load-recovery/types';
import { loadRecoveryDetailSchema, loadRecoveryListSchema, loadRecoveryListsSchema, loadRecoveryReaderDetailSchema, loadRecoveryReaderListSchema, loadRecoveryDetailsSchema, loadRecoveryOptionsSchema } from '../lib/api-schemas.ts';
import { DEMO_ROLE_CHOICES } from '../lib/demo-roles.ts';
import type { SecurityHistory, StaffSecurity } from '../lib/api-schemas.ts';
import { googleCheckSchema, googleCompareSchema, googleConnectionSchema, googleConnectionsSchema, googleSettingsSchema, googleSetupSchema, googleStatusSchema, rcCheckSchema, rcCompareSchema, rcConnectionSchema, rcConnectionsSchema, rcStatusSchema } from '../lib/api-schemas.ts';
import { dispatchReportSchema, insuranceReportSchema, lossRunSchema, itReportSchema, overviewReportSchema, safetyReportSchema } from '../lib/api-schemas.ts';
import { taskHref } from '../features/it/task-href.ts';
import { demoResponse } from './router.ts';
import { DEMO_HISTORY_TABS } from './security.ts';
import { lockOf } from '../features/users/lock-words.ts';
import { peopleEntries, peopleFound } from '../features/it/people-words.ts';
import { peopleFilters, peopleShown } from '../features/users/people-list.ts';
import { HELP_ID } from './it.ts';
import { CEDAR, DRIVERS, PEOPLE, TEAMS, uid } from './world.ts';

async function read(path: string, role = 'SYSTEM_ADMIN') {
  const response = await demoResponse('GET', path, role);
  assert.equal(response.status, 200, `${path} as ${role}`);
  return response.json() as Promise<unknown>;
}
function valid(schema: z.ZodType, data: unknown, what: string) {
  const result = schema.safeParse(data);
  assert.ok(result.success, `${what}: ${result.success ? '' : JSON.stringify(result.error.issues.slice(0, 3))}`);
}

/** Section 94: every kind the API knows is there, on the API's own tab, and every page of it reads. */
async function checkSecurityHistory() {
  const source = readFileSync(new URL('../../../api/src/modules/auth/security-history.ts', import.meta.url), 'utf8');
  const api = [...source.matchAll(/\[Kind\.(\w+)\]: row\((\w+)/g)].map(([, kind, tab]) => [kind, tab]).sort();
  assert.ok(api.length > 40);
  assert.deepEqual(Object.entries(DEMO_HISTORY_TABS).flatMap(([tab, kinds]) => kinds.map(kind => [kind, tab])).sort(), api);
  const all: SecurityHistory[] = [];
  for (let page = 1; page <= (all[0]?.pageCount ?? 1); page++) { const answer = await read(`security/history?devices=true&page=${page}`); valid(securityHistorySchema, answer, 'security history'); all.push(securityHistorySchema.parse(answer)); }
  const events = all.flatMap(page => page.events);
  assert.ok(all.length >= 3 && new Set(events.map(event => event.id)).size === all[0].total);
  for (const [kind] of api) assert.ok(events.some(event => event.type === kind), `no ${kind} in the demo`);
  // Lee Carter, View only now, was an administrator.
  const lee = securityHistorySchema.parse(await read(`security/history?person=${uid(3, 11)}`)).person!;
  assert.deepEqual([lee.role, lee.workedAs], ['VIEWER', 'SYSTEM_ADMIN']);
  assert.equal((await demoResponse('GET', `security/history?person=${uid(99, 1)}`, 'SYSTEM_ADMIN')).status, 400);
}

/** Section 94 slice 2: one person for each reason to need attention, both Google states, and no Google column from an older API (never Not linked). */
function checkSecurityPeople(security: StaffSecurity) {
  const { shown } = peopleShown(security.people, peopleFilters({ status: 'NEEDS' }, security.people));
  assert.deepEqual(shown.map(person => lockOf(person, 0)?.kind ?? 'two-step'), ['codes', 'passwords', 'many', 'two-step']);
  assert.deepEqual(new Set(security.people.map(person => person.googleLinked)), new Set([true, false]));
  assert.ok(security.people.some(person => person.emergency) && security.people.some(person => person.status === 'INACTIVE'));
  const older = staffSecuritySchema.parse({ ...security, people: security.people.map(({ googleLinked: _, ...person }) => person) });
  assert.ok(older.people.every(person => person.googleLinked === undefined));
}

describe('live demo records', () => {
  it('signs in as every switcher role with the menu and landing page the API gives it', async () => {
    for (const { role } of DEMO_ROLE_CHOICES) {
      const identity = await read('auth/me', role) as { user: { role: string }; landingPage: string; navigation: { href: string }[] };
      valid(identitySchema, identity, `auth/me as ${role}`);
      assert.equal(identity.user.role, role);
      assert.ok(identity.navigation.some(item => identity.landingPage.startsWith(item.href)), `${role} lands on a page in its menu`);
      valid(workspaceCountsSchema, await read('workspace/counts', role), `counts as ${role}`);
    }
  });
  it('opens every application a notification names, for the roles it tells', async () => {
    for (const role of ['SYSTEM_ADMIN', 'DISPATCHER_MANAGER']) {
      const { items } = await read('notifications', role) as { items: { applicationId: string | null }[] }, named = items.filter(item => item.applicationId);
      assert.ok(named.length, `${role} has some`);
      for (const item of named) valid(reviewDetailSchema, await read(`onboarding/applications/${item.applicationId}`, role), `application ${item.applicationId} as ${role}`);
    }
  });
  it('opens a page only for roles whose menu has it', async () => {
    assert.equal((await demoResponse('GET', 'access/dispatchers', 'DISPATCHER_MANAGER')).status, 200);
    assert.equal((await demoResponse('GET', 'access/dispatchers', 'IT_SPECIALIST')).status, 403);
    assert.equal((await demoResponse('GET', 'dispatch/members', 'TEAM_LEAD')).status, 403);
  });
  it('reads every Reports answer with its page’s schema, for the roles that have each tab (section 62)', async () => {
    const period = '?from=2026-10-01&to=2026-12-08&compareFrom=2026-07-01&compareTo=2026-09-08', year = '?from=2026-01-01&to=2026-12-08';
    for (const query of [period, year]) {
      valid(overviewReportSchema, await read(`reports/overview${query}`, 'GENERAL_MANAGER'), 'overview');
      for (const role of ['DISPATCHER_MANAGER', 'TEAM_LEAD']) valid(dispatchReportSchema, await read(`reports/dispatch${query}`, role), `dispatch as ${role}`);
      for (const role of ['SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF']) valid(safetyReportSchema, await read(`reports/safety${query}`, role), `safety as ${role}`);
      valid(itReportSchema, await read(`reports/it${query}`, 'IT_SPECIALIST'), 'IT');
      valid(insuranceReportSchema, await read(`reports/insurance${query}`, 'INSURANCE_CLAIMS_MANAGER'), 'insurance');
    }
    assert.equal((await demoResponse('GET', `reports/safety${period}`, 'DISPATCHER_MANAGER')).status, 403);
    assert.equal((await demoResponse('GET', `reports/dispatch${period}`, 'IT_SPECIALIST')).status, 403);
  });
  it('reads every Dispatch answer with its page’s schema', async () => {
    valid(teamListSchema, await read('dispatch/teams'), 'teams');
    for (const team of TEAMS) valid(teamDetailSchema, await read(`dispatch/teams/${team.id}`), `team ${team.name}`);
    for (const tab of ['ONBOARDING', 'ACTIVE', 'ON_LEAVE', 'LEAVING', 'LEFT', 'MISSING', 'ALL']) {
      const list = await read(`dispatch/members?status=${tab}&page=1&pageSize=20`) as { items: unknown[] };
      valid(memberListSchema, list, `dispatchers ${tab}`);
      assert.ok(list.items.length > 0, `the ${tab} tab has someone on it`);
    }
    valid(memberListSchema, await read('dispatch/members'), 'the whole list');
    for (const person of PEOPLE) valid(memberProfileSchema, await read(`dispatch/members/${person.id}`), `profile of ${person.firstName}`);
    valid(paperworkSchema, await read('dispatch/paperwork'), 'paperwork');
    valid(existingOptionsSchema, await read('dispatch/existing/options'), 'add one person options');
    // Section 100: a file with an MC the lists don't have asks what it means; once chosen, the row is added and the wrong date is left out.
    const upload = async (path: string, mc: string) => (await demoResponse('POST', path, 'DISPATCHER_MANAGER', JSON.stringify({ rows: [{ row: 2, firstName: 'Casey', lastName: 'Example', mc }, { row: 3, firstName: 'Riley', lastName: 'Example', startedOn: 'soon' }] }))).json();
    const checked = await upload('dispatch/existing/check', 'Northwind Frieght');
    assert.deepEqual(checked.counts, { ready: 0, choice: 1, problem: 1, already: 0 });
    assert.deepEqual(checked.choices, [{ field: 'mc', text: 'Northwind Frieght', rows: [2] }]);
    const added = await upload('dispatch/existing/add', 'Northwind Freight');
    assert.equal(added.added, 1); assert.deepEqual(added.left.map((row: { row: number }) => row.row), [3]);
    valid(promotionListSchema, await read('dispatch/promotions'), 'promotions');
    valid(dispatchDriverListSchema, await read('dispatch/drivers'), 'drivers');
    valid(dispatchDriverOptionsSchema, await read('dispatch/drivers/options'), 'driver options');
    valid(managedListSchema, await read('lists/mcs'), 'MCs');
    valid(managedListSchema, await read('lists/job-titles'), 'job titles');
    valid(loadBoardAccountsSchema, await read('lists/load-board-accounts'), 'load board accounts');
    valid(teamViewSchema, await read('team', 'TEAM_LEAD'), 'the team lead’s team');
  });
  it('reads every Onboarding and Announcements answer with its page’s schema', async () => {
    valid(invitationListSchema, await read('onboarding/invitations'), 'invitations');
    const queue = await read('onboarding/review-queue?status=ALL&pageSize=100') as { items: { id: string; submittedAt: string | null }[] };
    const submitted = queue.items.filter(item => item.submittedAt);
    assert.ok(submitted.length && submitted.length < queue.items.length, 'Applications shows a submitted and an unsubmitted row');
    assert.ok(queue.items.length >= 5);
    for (const item of submitted) valid(reviewDetailSchema, await read(`onboarding/applications/${item.id}`), `application ${item.id}`);
    // Someone filling in the form: the review page is refused (409) and shows whether they can return instead.
    const open = (await read('onboarding/invitations') as { applicationReference?: string | null; status: string }[]).filter(item => item.applicationReference && item.status !== 'COMPLETED');
    assert.ok(open.length);
    for (const { applicationReference } of open) {
      assert.equal((await demoResponse('GET', `onboarding/applications/${applicationReference}`, 'SYSTEM_ADMIN')).status, 409);
      const returning = await read(`onboarding/applications/${applicationReference}/returning`) as { canGiveTime: boolean; canReset: boolean };
      valid(returningStatusSchema, returning, `returning ${applicationReference}`);
      assert.ok(returning.canGiveTime && returning.canReset, 'an administrator can give more time and reset the code limit');
    }
    const announcements = await read('announcements') as { items: { id: string }[] };
    valid(announcementListSchema, announcements, 'announcements');
    valid(announcementOptionsSchema, await read('announcements/options'), 'announcement options');
    for (const item of announcements.items) valid(announcementDetailSchema, await read(`announcements/${item.id}`), `announcement ${item.id}`);
  });
  it('reads every Safety answer with its page’s schema, as every Safety role', async () => {
    for (const role of ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'SAFETY_MANAGER', 'SAFETY_STAFF']) {
      const drivers = await read('safety/drivers', role) as { items: { id: string }[] };
      valid(driverListSchema, drivers, `drivers as ${role}`);
      valid(safetyPeopleSchema, await read('safety/people', role), 'Safety people');
      for (const driver of drivers.items) valid(driverProfileSchema, await read(`safety/drivers/${driver.id}`, role), `driver ${driver.id} as ${role}`);
      valid(expiringSchema, await read('safety/expiring', role), 'expiring documents');
      valid(dueReviewsSchema, await read('safety/due', role), 'due reviews');
      valid(consentListSchema, await read('safety/consents', role), 'forms and letters');
    }
    const units = await read('safety/units') as { items: { id: string }[] };
    valid(unitListSchema, units, 'units');
    for (const unit of units.items) valid(unitDetailSchema, await read(`safety/units/${unit.id}`), `unit ${unit.id}`);
    const owners = await read('safety/owners') as { items: { id: string; kind: string }[] };
    valid(ownerListSchema, owners, 'truck owners');
    for (const owner of owners.items) valid(ownerDetailSchema, await read(`safety/owners/${owner.id}`), `owner ${owner.id}`);
    // An owner-operator's row opens their driver page, so its id is the driver's.
    for (const owner of owners.items.filter(item => item.kind === 'DRIVER')) valid(driverProfileSchema, await read(`safety/drivers/${owner.id}`), `owner-operator ${owner.id}`);
    valid(permitsYearSchema, await read('safety/units/permits'), 'permits');
    valid(existingDriverOptionsSchema, await read('safety/drivers/existing/options'), 'existing driver options');
  });
  it('shows test results only to the Safety Director, administrators, the GM and the driver’s own Safety Manager', async () => {
    const own = DRIVERS[0].id, other = DRIVERS[2].id;
    type Profile = { testing: { hidden?: boolean }; clearance: { items: { key: string; hidden?: boolean }[] } };
    assert.equal((await read(`safety/drivers/${own}`, 'SAFETY_STAFF') as Profile).testing.hidden, undefined);
    const hidden = await read(`safety/drivers/${other}`, 'SAFETY_STAFF') as Profile;
    assert.equal(hidden.testing.hidden, true);
    assert.ok(hidden.clearance.items.filter(item => ['DRUG_TEST', 'CLEARINGHOUSE'].includes(item.key)).every(item => item.hidden));
    assert.equal((await read(`safety/drivers/${other}`, 'SAFETY_MANAGER') as Profile).testing.hidden, undefined);
  });
  it('reads every IT, Lists and admin answer with its page’s schema', async () => {
    // Section 68 part 3: IT guides for IT and the GM (read only), and at least one checked guide on a checklist.
    const guides = itGuidesSchema.parse(await read('it/guides'));
    assert.ok(guides.items.some(step => step.guide?.checked) && guides.items.some(step => step.guide && !step.guide.checked) && guides.items.some(step => !step.guide), 'every guide state');
    // Section 81 slice 2: a guide for each of the six kinds of help request, one with a mark still to replace.
    assert.equal(guides.help?.length, 6);
    assert.ok(guides.help?.some(step => step.guide?.body.includes('[the person]') && !step.guide.checked), 'a kept guide with a mark');
    assert.equal(itGuidesSchema.parse(await (await demoResponse('GET', 'it/guides', 'GENERAL_MANAGER')).json()).canEdit, false);
    for (const [role, can] of [['GENERAL_MANAGER', false], ['IT_SPECIALIST', true]] as const) assert.equal(helpTicketSchema.parse(await (await demoResponse('GET', 'it/help/00000000-0000-4000-8000-000000069001', role)).json()).canWrite, can);
    assert.equal((await demoResponse('GET', 'it/guides', 'DISPATCHER_MANAGER')).status, 403);
    // Section 81 slice 6: five checked guides for staff and what staff asked with no guide; Co-driver for staff for the Dispatch manager only,
    // one question answered from a guide, one with no guide, and Send to IT answering H-0031.
    assert.deepEqual([guides.staff?.length, guides.staffChecked, guides.staff?.every(step => step.guide?.checked)], [5, 5, true]);
    assert.ok(guides.staffGaps?.length);
    assert.equal(identitySchema.parse(await (await demoResponse('GET', 'auth/me', 'DISPATCHER_MANAGER')).json()).staffCoDriver, true);
    for (const role of ['SYSTEM_ADMIN', 'IT_SPECIALIST', 'GENERAL_MANAGER', 'INSURANCE_CLAIMS_MANAGER']) assert.equal(identitySchema.parse(await (await demoResponse('GET', 'auth/me', role)).json()).staffCoDriver, false, role);
    assert.equal((await demoResponse('GET', 'co-driver/staff', 'DISPATCHER_MANAGER')).status, 200);
    assert.equal((await demoResponse('GET', 'co-driver/staff', 'IT_SPECIALIST')).status, 403);
    const staffAsk = async (question: string) => await (await demoResponse('POST', 'co-driver/staff/ask', 'DISPATCHER_MANAGER', JSON.stringify({ question, history: [] }))).json() as { outcome: string; answer?: { guide: string } };
    assert.deepEqual(await staffAsk('как настроить RingCentral на новом телефоне?').then(answer => [answer.outcome, answer.answer?.guide]), ['ANSWERED', 'RingCentral на телефоне']);
    assert.equal((await staffAsk('it asks for a code I don’t have')).outcome, 'NO_GUIDE');
    assert.equal((await (await demoResponse('POST', 'co-driver/staff/send', 'DISPATCHER_MANAGER', JSON.stringify({ key: '00000000-0000-4000-8000-000000000001', question: 'x' }))).json() as { number: string }).number, 'H-0031');
    // Section 76 slice 2: the Co-driver button for IT and everyday administrators only, the panel with a ticket's chip, and an answer.
    assert.equal(identitySchema.parse(await (await demoResponse('GET', 'auth/me', 'IT_SPECIALIST')).json()).coDriver, true);
    assert.equal(identitySchema.parse(await (await demoResponse('GET', 'auth/me', 'GENERAL_MANAGER')).json()).coDriver, false);
    assert.equal((await demoResponse('GET', 'co-driver', 'GENERAL_MANAGER')).status, 403);
    const panel = await (await demoResponse('GET', `co-driver?ticketId=${HELP_ID}`, 'IT_SPECIALIST')).json() as { ticket: { number: string; about: string } | null };
    assert.deepEqual([panel.ticket?.number, panel.ticket?.about], ['H-0012', 'Email']);
    const answer = await (await demoResponse('POST', 'co-driver/ask', 'IT_SPECIALIST', JSON.stringify({ question: 'What might be wrong?', ticketId: HELP_ID, history: [] }))).json() as { outcome: string; checkWho: boolean; answer: { causes: unknown[] } };
    assert.equal(answer.outcome, 'ANSWERED'); assert.equal(answer.checkWho, true); assert.ok(answer.answer.causes.length > 0);
    // Section 81 slice 1: streamed, the same answer comes as JSON lines: start, each complete part, then done.
    const streamed = await demoResponse('POST', 'co-driver/ask', 'IT_SPECIALIST', JSON.stringify({ question: 'What might be wrong?', ticketId: HELP_ID, history: [], stream: true }));
    assert.equal(streamed.headers.get('content-type'), 'application/x-ndjson');
    const lines = (await streamed.text()).trim().split('\n').map(line => JSON.parse(line) as { type: string; outcome?: string });
    assert.equal(lines[0].type, 'start'); assert.ok(lines.some(line => line.type === 'part')); assert.deepEqual([lines.at(-1)?.type, lines.at(-1)?.outcome], ['done', 'ANSWERED']);
    const detail: Record<string, [string, z.ZodType]> = { SETUP: ['it/onboarding', itDetailSchema], REMOVAL: ['it/removals', itRemovalSchema], SUSPEND: ['it/leave', itLeaveSchema], RESTORE: ['it/leave', itLeaveSchema],
      CLOSE_ACCOUNT: ['it/accounts', itAccountRequestSchema], MOVE_ACCOUNTS: ['it/accounts', itAccountRequestSchema], SEAT: ['load-board-requests', seatRequestDetailSchema], HELP: ['it/help', helpTicketSchema] };
    for (const role of ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'IT_SPECIALIST']) {
      for (const view of ['open', 'setup', 'signin', 'removal', 'scheduled', 'leave', 'accounts', 'seats', 'finished', 'all']) valid(itTasksSchema, await read(`it/tasks?view=${view}&signIns=1&leave=1&accounts=1&seats=1`, role), `IT tasks ${view} as ${role}`);
      const all = await read('it/tasks?view=all', role) as { items: { kind: string; id: string; completedAt: string | null }[] };
      assert.ok(all.items.length >= 6);
      // Team lead sign-ins have no page of their own (task-href.ts): two wait (one to turn off, section 102) and one is done, so the board shows both.
      const signIns = all.items.filter(item => item.kind === 'SIGN_IN');
      assert.deepEqual(signIns.map(item => !!item.completedAt).sort(), [false, false, true]);
      for (const item of signIns) { const list = await read(`it/tasks${taskHref(item).slice('/it/tasks'.length)}`, role) as { items: { id: string }[] }; assert.ok(list.items.some(entry => entry.id === item.id), `the list ${taskHref(item)} shows sign-in ${item.id}`); }
      for (const item of all.items.filter(item => item.kind !== 'SIGN_IN')) { const [path, schema] = detail[item.kind]; valid(schema, await read(`${path}/${item.id}`, role), `${item.kind} ${item.id} as ${role}`); }
      valid(loadBoardAccountsSchema, await read('lists/load-board-accounts', role), 'load board accounts');
    }
    // A leave step saved answers the checklist with that step as sent.
    const back = ((await read('it/tasks?view=leave&leave=1')) as { items: { kind: string; id: string }[] }).items.find(item => item.kind === 'RESTORE')!;
    const saved = await (await demoResponse('PATCH', `it/leave/${back.id}/tasks/GOOGLE_WORKSPACE`, 'IT_SPECIALIST', JSON.stringify({ version: 1, status: 'COMPLETED', notes: '' }))).json() as { request: { version: number }; tasks: { key: string; status: string }[] };
    valid(itLeaveSchema, saved, 'a saved leave step');
    assert.deepEqual([saved.request.version, ...saved.tasks.map(task => `${task.key} ${task.status}`)], [2, 'GOOGLE_WORKSPACE COMPLETED', 'RINGCENTRAL PENDING']);
    const accounts = await read('lists/load-board-accounts') as { items: { id: string }[] };
    for (const account of accounts.items) valid(loadBoardAccountSchema, await read(`lists/load-board-accounts/${account.id}`), `account ${account.id}`);
    // Section 86: read as the page reads them, since a missing or malformed optional field would only be dropped. A DAT account's
    // number of seats is for IT and administrators; Truckstop bills per seat; every state has an account.
    const boards = accountsRegisterSchema.parse(await read('accounts-register')).boards;
    for (const board of boards) {
      const page = async (role: string) => loadBoardAccountSchema.parse(await read(`lists/load-board-accounts/${board.id}`, role)).seatCount;
      assert.equal(board.billing, board.provider === 'TRUCKSTOP' ? 'PER_SEAT' : 'FIXED');
      if (board.billing === 'PER_SEAT') assert.equal(board.paidSeats, null);
      for (const role of ['IT_SPECIALIST', 'SYSTEM_ADMIN']) assert.deepEqual((await page(role)) && { seats: (await page(role))!.seats, used: (await page(role))!.used }, board.provider === 'DAT' && !board.placeholder ? { seats: board.paidSeats, used: board.used } : undefined);
      for (const role of ['DISPATCHER_MANAGER', 'GENERAL_MANAGER']) assert.equal(await page(role), undefined);
    }
    const free = boards.filter(board => board.paidSeats !== null).map(board => Math.sign(board.paidSeats! - board.used));
    assert.ok([-1, 0, 1].every(state => free.includes(state)), 'an account over, one full and one with free seats');
    assert.ok(boards.some(board => board.placeholder) && boards.some(board => board.billing === 'FIXED' && !board.placeholder && board.paidSeats === null));
    // Section 86, slice 2: the pool behind each seat line is what the register counts, and never sent to a manager.
    const pools = async (role: string) => loadBoardAccountsSchema.parse(await read('lists/load-board-accounts', role)).items.map(item => item.pool);
    assert.deepEqual((await pools('IT_SPECIALIST')).filter(Boolean).map(pool => pool!.used), boards.filter(board => !board.placeholder).map(board => board.used));
    assert.ok((await pools('DISPATCHER_MANAGER')).every(pool => !pool));
    // Read as the pages read them, since a pool that is missing or malformed would only be dropped: every waiting request has the
    // accounts it changes, every seat still to record on a real account has its own, and the GM's request has none.
    const seatQueue = (await read('it/tasks?view=all&signIns=1&leave=1&accounts=1&seats=1') as { items: { kind: string; id: string; signIn?: string }[] }).items;
    const asks = seatQueue.filter(item => item.kind === 'SEAT');
    assert.ok(asks.length >= 5);
    for (const item of asks) {
      const { pools } = seatRequestDetailSchema.parse(await read(`load-board-requests/${item.id}`));
      assert.deepEqual([!!pools?.from, !!pools?.to], [item.signIn !== 'ADD', item.signIn !== 'END'], `pools of ${item.id}`);
      assert.equal(seatRequestDetailSchema.parse(await read(`load-board-requests/${item.id}`, 'GENERAL_MANAGER')).pools, undefined);
    }
    let toRecord = 0;
    for (const item of seatQueue.filter(entry => entry.kind === 'REMOVAL'))
      for (const seat of itRemovalSchema.parse(await read(`it/removals/${item.id}`)).seats ?? [])
        if (seat.record === 'ENDED' && seat.status !== 'ENDED' && !seat.placeholder) { toRecord++; assert.ok(seat.pool, `pool of ${seat.account}`); }
    assert.ok(toRecord > 0);
    valid(seatPeopleSchema, await read('load-board-seats/people'), 'seat people');
    valid(staffSecuritySchema, await read('security'), 'security');
    checkSecurityPeople(staffSecuritySchema.parse(await read('security')));
    await checkSecurityHistory();
    for (const person of staffSecuritySchema.parse(await read('security')).people) valid(waysInSchema, await read(`users/${person.id}/ways-in`), 'what is connected to an account');
    valid(systemHealthSchema, await read('system-health'), 'system health');
    valid(needsYouJobsSchema, await read('system-health/needs-you'), 'the jobs in Needs you');
    assert.deepEqual(needsYouJobsSchema.parse(await read('system-health/needs-you')).jobs.map(job => [job.job, job.state]), [['SAFETY_REMINDERS', 'LATE'], ['GOOGLE_READ', 'FAILING'], ['RC_READ', 'FAILING'], ['RC_READ', 'FAILING']]);
    // Section 93: a wrong value here would be dropped, not refused.
    assert.deepEqual(needsYouJobsSchema.parse(await read('system-health/needs-you')).waiting, [{ outbox: 'SAFETY', waiting: 4, inJobs: true }]);
    assert.deepEqual(systemHealthSchema.parse(await read('system-health')).counts.recent, { failed: 2, turnedOff: 0, stuck: 0, waiting: 4 });
    assert.deepEqual(systemHealthSchema.parse(await read('system-health')).reachedNobody?.map(line => [line.kind, line.count]), [['IT_REMOVAL_WAITING', 3], ['CLAIM_DUE', 2]]);
    valid(accountsRegisterSchema, await read('accounts-register'), 'accounts register');
    // Section 87: a row of each reason, each open removal opens, and only administrators can open people's pages.
    const register = async (role: string) => accountsRegisterSchema.parse(await read('accounts-register', role)), { accounts: listed, seats, canOpenMember } = await register('IT_SPECIALIST');
    for (const reason of ['ON_REMOVAL', 'NOT_ON_REMOVAL', 'MISSED_BY_REMOVAL', 'NO_REMOVAL', 'USED_HERE', 'NO_OWNER', 'CLOSED_BY_REMOVAL', 'CHECKED', 'CLOSED_ELSEWHERE', 'KEPT_FOR', 'KEPT_OPEN']) assert.ok(listed.some(account => account.reason === reason), reason);
    for (const { removalId } of [...listed, ...seats]) if (removalId) valid(itRemovalSchema, await read(`it/removals/${removalId}`), 'the open removal');
    // Confirm it’s off is offered on a leaver's open account that no open removal lists and nobody here uses, as the API does.
    for (const account of listed) assert.equal(!!account.closing, account.state === 'LEFT_OPEN' && !account.users.length && account.reason !== 'ON_REMOVAL', account.value);
    // Slice 3: a number two people hold for each place it is corrected, and the setup opens and is that person's.
    for (const fix of ['SETUP', 'RECORD', 'OTHER_COMPANY', 'IT']) assert.ok(listed.some(account => account.heldBy?.fix === fix && account.heldBy.people.length), fix);
    for (const item of listed.flatMap(account => account.heldBy?.people ?? [])) if (item.setupId) assert.equal(itDetailSchema.parse(await read(`it/onboarding/${item.setupId}`)).memberId, item.memberId);
    assert.deepEqual([canOpenMember, (await register('SYSTEM_ADMIN')).canOpenMember], [false, true]);
    // Section 71 part 2: Google read-only checks on every demo checklist, Compared with Google and the settings.
    valid(googleSettingsSchema, await read('google/settings'), 'Google settings');
    valid(googleStatusSchema, await read('auth/google'), 'Sign in with Google status');
    valid(googleSetupSchema, await read('auth/google/setup'), 'Linking Google while setting up');
    valid(googleCompareSchema, await read('google/compare'), 'Compared with Google');
    // Section 99, read as the page reads it: an account whose key was refused, with its last good read, and an account under another main address.
    const inGoogle = googleCompareSchema.parse(await read('google/compare'));
    assert.deepEqual(inGoogle.accounts?.filter(account => account.paused).map(account => [account.paused, !!account.lastGoodReadAt]), [['NEEDS_KEY', true]]);
    assert.ok(inGoogle.rows.some(row => row.google?.main));
    // Slice 2: the register with what both say: a row of every kind, each red one also red on its compare page, and the demo's own names for everything it links to.
    for (const role of ['IT_SPECIALIST', 'SYSTEM_ADMIN']) {
      const { says, ...list } = registerSaysSchema.parse(await read('accounts-register/says', role)), by = new Map(says.lines.map(line => [line.id, line]));
      assert.deepEqual(says.lists.map(entry => entry.key), ['STILL_ON', 'BY_HAND', 'FIX']);
      for (const state of ['ON', 'OFF', 'SUSPENDED', 'DISABLED', 'SOMEONE_ELSE']) assert.ok(says.lines.some(line => line.state === state), state);
      assert.ok(says.lines.some(line => line.known) && says.lines.some(line => line.openAt) && says.lines.some(line => line.read?.ownUser) && says.lines.some(line => line.read?.signedInAfter) && says.lines.some(line => line.read?.since));
      // Close the record: its window says how the read found it.
      const closes = says.lines.find(line => line.button === 'CLOSE_RECORD')!, own = list.accounts.find(account => `${account.kind}:${account.value}` === closes.id)!;
      assert.deepEqual(own.closing!.values.filter(value => value.value === own.value).map(value => [value.read, value.state]), [['OFF', 'SUSPENDED']]);
      const inRc = rcCompareSchema.parse(await read('ringcentral/compare', role)), red = inGoogle.rows.filter(row => row.kind === 'LEFT_ACTIVE').length + inRc.rows.filter(row => row.kind === 'LEFT_ENABLED').length;
      assert.equal(says.lists[0].rows.length, red); assert.equal(says.counts.stillOn + says.counts.marked, red);
      // Slice 8: one of someone who hasn't left yet, two replaced and on (Matching there; one listed in Records to correct, one IT keeps on), one replaced and off, and a sign-in with a leaver's email.
      assert.equal(says.counts.leaving, 1); assert.deepEqual(list.accounts.filter(account => account.aside).map(account => { const line = by.get(`${account.kind}:${account.kind === 'EMAIL' ? account.value : account.value.replace(/\D/g, '')}`)!; return [account.aside!.why, line.state, line.list]; }).sort(), [['REPLACED', 'ON', null], ['REPLACED', 'ON', 'FIX'], ['REPLACED', 'SUSPENDED', null], ['TURNED_OFF', 'ON', 'STILL_ON']]);
      assert.deepEqual(inRc.rows.filter(row => row.aside).map(row => [row.kind, row.aside, !!row.known]), [['MATCHING', 'REPLACED', false], ['MATCHING', 'REPLACED', true]]);
      // Slice 9: Keep it on is offered with what it sends back, and taken back only on the kept one, which says why.
      assert.deepEqual(says.lines.filter(line => line.menu.some(key => key.endsWith('KEEP_ON') || key === 'NOT_KEPT_ON')).map(line => [line.menu[0], !!line.keep, !!line.known?.at, line.list]), [['KEEP_ON', true, false, 'FIX'], ['NOT_KEPT_ON', false, true, null]]);
      assert.ok(says.signIns!.length === 1 && says.lists[2].rows.some(row => row.id === says.signIns![0].id));
      const ids = new Set([...list.accounts.map(account => `${account.kind}:${account.kind === 'EMAIL' ? account.value : account.value.replace(/\D/g, '').slice(-10)}`), ...says.extras.map(extra => extra.id), ...list.seats.map(seat => seat.id), ...list.boards.map(board => board.id)]);
      for (const row of says.lists.flatMap(entry => entry.rows)) assert.ok(ids.has(row.id), row.id);
      for (const id of says.lists[1].rows.filter(row => row.type === 'ACCOUNT').map(row => row.id)) assert.ok(by.get(id)?.unread, id);
      assert.equal(list.canOpenMember, role === 'SYSTEM_ADMIN');
      // Slice 5: these three are optional for an older API, so the schema alone would let a broken one pass.
      // Slice 6: every name on the register opens a window, someone who left, a support and an open setup among them.
      const people = new Map(says.people!.map(one => [one.memberId, one])), named = [...list.accounts.flatMap(account => [...account.holders, ...account.users, ...(account.keptFor ?? [])]), ...list.seats, ...says.extras];
      for (const one of named) assert.ok(people.has(one.memberId!), one.name);
      // Slice 7: everyone working here, two of them with an email or number to record.
      const tab = peopleFound(peopleEntries(list, says), says, '', 'all'); assert.equal(tab.missing.length, 2); assert.ok(tab.all.length > tab.missing.length && tab.all.every(entry => entry.email || entry.person.missing!.includes('EMAIL') || entry.person.setupId));
      // What the API says is missing is exactly what the row can't show.
      for (const { person: one, ...row } of tab.all) if (one.status !== 'LEFT' && !one.setupId) assert.deepEqual([!row.email, !row.number && one.position === 'DISPATCHER'], [one.missing!.includes('EMAIL'), one.missing!.includes('NUMBER')], one.name);
      assert.ok(says.people!.some(one => one.leftOn && one.removalId) && says.people!.some(one => one.position === 'SUPPORT' && one.company) && says.people!.some(one => one.setupId));
      const { companies, places, outside } = says; assert.ok(companies && places && outside);
      const keys = new Set(companies.map(company => company.key));
      for (const key of [...places.flatMap(place => place.companies), ...outside.map(one => one.company), ...says.people!.flatMap(one => one.companyKey ?? [])]) assert.ok(keys.has(key), key);
      assert.ok(places.some(place => place.extension) && places.some(place => !place.companies.length) && outside.some(one => one.former));
      for (const place of places) assert.ok(ids.has(place.id), place.id);
      const notHere = (rows: { kind: string; known: unknown }[]) => rows.filter(row => row.kind === 'NOBODY_HERE' && !row.known).length, open = (service: string) => outside.filter(one => one.service === service && !one.known).length;
      assert.deepEqual([open('GOOGLE'), open('RINGCENTRAL')], [notHere(inGoogle.rows), notHere(inRc.rows)]);
    }
    // Slice 3: what the window before checks go off says, for each connection: names, and no count the register doesn't have.
    const asked = async (path: string) => turningOffSchema.parse(await read(`accounts-register/turning-off/${path}`, 'SYSTEM_ADMIN'));
    const bluebird = inGoogle.accounts!.find(one => one.mcName?.startsWith('Bluebird'))!.key, northwind = rcCompareSchema.parse(await read('ringcentral/compare', 'SYSTEM_ADMIN')).accounts!.find(one => one.mcName.startsWith('Northwind'))!.key;
    for (const path of ['google/main/checks', `google/${bluebird}/checks`, `google/${bluebird}/remove`, `ringcentral/${northwind}/checks`, `ringcentral/${northwind}/remove`]) { const told = await asked(path); assert.ok(told.counts.stillOn > 0 && told.stillOn.every(row => row.people[0]?.name), path); assert.ok(told.counts.byHand <= told.counts.stillOn + told.counts.off + told.counts.someoneElse, path); }
    const queue = await read('it/tasks?view=all&signIns=1&leave=1&accounts=1&seats=1') as { items: { kind: string; id: string }[] };
    for (const item of queue.items) {
      const kind = item.kind === 'SETUP' ? 'setup' : item.kind === 'REMOVAL' ? 'removal' : item.kind === 'SUSPEND' || item.kind === 'RESTORE' ? 'leave' : null;
      if (item.kind === 'CLOSE_ACCOUNT') { valid(itAccountRequestSchema, await read(`it/accounts/${item.id}`), `account request ${item.id}`); valid(googleCheckSchema, await read(`google/checks/account/${item.id}`), `Google check account ${item.id}`); }
      if (kind) valid(googleCheckSchema, await read(`google/checks/${kind}/${item.id}`), `Google check ${kind} ${item.id}`);
      if (kind) valid(rcCheckSchema, await read(`ringcentral/checks/${kind}/${item.id}`), `RingCentral check ${kind} ${item.id}`);
    }
    // Section 88, read as the page reads them: a malformed row would only be dropped. Three emails at other companies (one with
    // its button, one by hand, one kept for a seat), and someone whose emails are all at other companies.
    for (const [id, companies, buttons, left] of [['00000000-0000-4000-8000-001900000020', 3, 1, 4], ['00000000-0000-4000-8000-001900000021', 2, 1, 1]] as const) {
      const removal = itRemovalSchema.parse(await read(`it/removals/${id}`)), check = googleCheckSchema.parse(await read(`google/checks/removal/${id}`));
      assert.deepEqual([removal.otherEmails?.length, removal.emailsLeft?.count, removal.emailAsked], [companies, left, true], id);
      assert.deepEqual(check.others?.map(other => other.accountId), removal.otherEmails?.map(item => item.id));
      assert.equal(check.others?.filter(other => other.action === 'ARCHIVE' && other.groupAlso?.group && other.member).length, buttons);
      // Slice 2: closed in Google, and still in that company's Dispatch group.
      assert.equal(removal.otherEmails?.filter(item => item.done && item.groupLeft).length, companies === 2 ? 1 : 0);
      assert.deepEqual(removal.otherEmails?.flatMap(item => item.keepers.map(keeper => keeper.why)), companies === 3 ? ['SEAT'] : []);
    }
    // Section 95: three numbers at other companies: one recorded, one to record, one kept for someone staying.
    const numbered = itRemovalSchema.parse(await read('it/removals/00000000-0000-4000-8000-001900000020'));
    assert.deepEqual(numbered.otherNumbers?.map(item => [item.off.length, item.kept]), [[4, false], [0, false], [0, true]]);
    assert.deepEqual(numbered.numbersLeft, { main: true, others: [numbered.otherNumbers![1].id] });
    assert.equal((await demoResponse('GET', 'google/settings', 'IT_SPECIALIST')).status, 403);
    // Section 89: MCs' own accounts, for administrators.
    const mcAccounts = await read('ringcentral/connections') as { connections: { id: string }[] };
    valid(rcConnectionsSchema, mcAccounts, 'RingCentral connections');
    for (const one of mcAccounts.connections) valid(rcConnectionSchema, await read(`ringcentral/connections/${one.id}`), `RingCentral connection ${one.id}`);
    assert.equal((await demoResponse('GET', 'ringcentral/connections', 'IT_SPECIALIST')).status, 403);
    // Slice 3: a row of every kind, and the count IT's home shows.
    const compared = await read('ringcentral/compare') as { rows: { kind: string }[] };
    valid(rcCompareSchema, compared, 'Compared with RingCentral'); valid(rcStatusSchema, await read('ringcentral/status'), 'RingCentral status');
    // Section 99 slice 4: both new rows on IT's home, and RingCentral's as its page counts it.
    const home = accountsNeedYouSchema.parse(await read('accounts-register/needs-you')); assert.ok(home.google > 0 && home.byHand > 0); assert.equal(home.ringcentral, rcStatusSchema.parse(await read('ringcentral/status')).leftEnabled);
    assert.equal(rcCompareSchema.parse(compared).rows.filter(row => row.ownUser).length, 1);
    assert.deepEqual([...new Set(compared.rows.map(row => row.kind))].sort(), ['DISABLED_WORKING', 'EXT_DIFFERS', 'LEFT_ENABLED', 'MATCHING', 'NOBODY_HERE', 'NOT_CHECKED', 'NOT_IN_RC', 'NOT_RECORDED', 'ON_OTHER_USER', 'TWO_ACCOUNTS']);
    assert.equal((await demoResponse('GET', 'ringcentral/compare', 'GENERAL_MANAGER')).status, 403);
    // Section 75: other MCs' own Google accounts, each with its page.
    const connections = await read('google/connections') as { connections: { id: string }[] };
    valid(googleConnectionsSchema, connections, 'Google connections');
    for (const connection of connections.connections) valid(googleConnectionSchema, await read(`google/connections/${connection.id}`), `Google connection ${connection.id}`);
    assert.equal((await demoResponse('GET', 'google/connections', 'IT_SPECIALIST')).status, 403);
    valid(itTargetsSchema, await read('settings/it-targets'), 'IT targets');
    valid(itCoverSchema, await read('settings/it-cover'), 'IT cover');
    valid(helpSettingsSchema, await read('settings/help'), 'help settings');
    for (const path of ['telegram/groups', 'users', 'settings/security', 'retention', 'retention/due', 'retention/runs']) assert.equal((await demoResponse('GET', path, 'SYSTEM_ADMIN')).status, 200, path);
    assert.equal((await demoResponse('GET', 'it/tasks', 'DISPATCHER_MANAGER')).status, 403);
  });
  it('reads every Load recovery answer with its page’s schema, for its own roles only', async () => {
    for (const role of ['RECOVERY_MANAGER', 'SYSTEM_ADMIN', 'GENERAL_MANAGER']) {
      valid(loadRecoveryOptionsSchema, await read('load-recoveries/options', role), 'options');
      const list = loadRecoveryListSchema.parse(await read('load-recoveries?status=ALL', role));
      assert.deepEqual([...new Set(list.items.map(item => item.status))].sort(), ['AMOUNTS', 'FINDING', 'FINISHED', 'NEW', 'NOT_NEEDED', 'ON_THE_WAY']);
      for (const item of list.items) valid(loadRecoveryDetailSchema, await read(`load-recoveries/${item.id}`, role), item.numberLabel);
      // An older API has no receipts, and ones that can't be read leave the page without them.
      const one = await read(`load-recoveries/${list.items[0].id}`, role) as Record<string, unknown>, { receipts, ...older } = one;
      assert.ok(receipts); assert.equal(loadRecoveryDetailSchema.parse(older).receipts, undefined); assert.equal(loadRecoveryDetailSchema.parse({ ...older, receipts: { items: 'x' } }).receipts, null);
      // Every receipt is on one of its costs, opens, and is for these roles only.
      const kept = (await Promise.all(list.items.map(async item => ((await read(`load-recoveries/${item.id}`, role)) as RecoveryDetail).receipts!.items.filter(one => !one.clearedAt).map(one => `load-recoveries/${item.id}/receipts/${one.id}/file`)))).flat();
      assert.ok(kept.length > 3); for (const path of kept) { const file = await demoResponse('GET', path, role); assert.deepEqual([file.status, file.headers.get('content-type')], [200, 'application/pdf']); assert.equal((await demoResponse('GET', path, 'DISPATCHER_MANAGER')).status, 403); }
      for (const item of list.items) assert.equal((await demoResponse('POST', `load-recoveries/${item.id}/amounts/calculate`, role, '{}')).status, 200, item.numberLabel);
      assert.equal((await demoResponse('GET', 'access/loadrecovery', role)).status, 200, role);
    }
    for (const role of ['IT_SPECIALIST', 'INSURANCE_CLAIMS_MANAGER']) for (const path of ['load-recoveries', 'access/loadrecovery']) assert.equal((await demoResponse('GET', path, role)).status, 403, `${path} as ${role}`);
    const check = async (body: object) => await (await demoResponse('POST', 'load-recoveries/check', 'RECOVERY_MANAGER', JSON.stringify(body))).json() as { busy: { numberLabel: string }[] };
    assert.deepEqual((await check({ truckNumber: '#112' })).busy.map(item => item.numberLabel), ['LR-0014']);
    // The driver who has a load is busy too, and a dialog's amounts are the example's own.
    assert.deepEqual((await check({ driverName: 'Drew Patel' })).busy.map(item => item.numberLabel), ['LR-0013']);
    const finding = loadRecoveryListSchema.parse(await read('load-recoveries', 'RECOVERY_MANAGER')).items.find(item => item.numberLabel === 'LR-0014');
    // Estimate miles: every split is of the miles that load has left, or of its whole trip, and fills in the pay for them.
    const post = async (path: string, body: object) => await (await demoResponse('POST', `load-recoveries/${path}`, 'RECOVERY_MANAGER', JSON.stringify(body))).json();
    for (const item of loadRecoveryListSchema.parse(await read('load-recoveries', 'RECOVERY_MANAGER')).items) {
      const page = loadRecoveryDetailSchema.parse(await read(`load-recoveries/${item.id}`, 'RECOVERY_MANAGER')) as unknown as RecoveryDetail, { given, offer, recovery } = page;
      // A route that can't be read is only left out, so the demo's own are named: each line begins where the one before it ends.
      assert.deepEqual(page.route?.legs.map(leg => leg.stop), { 14: ['Lincoln, NE'], 16: ['Lincoln, NE', 'Des Moines, IA'], 18: ['Lincoln, NE'] }[recovery.number], item.numberLabel);
      if (page.route) { // A line that can't be drawn, or an older API, leaves the page without its map.
        const raw = await read(`load-recoveries/${item.id}`, 'RECOVERY_MANAGER') as Record<string, unknown> & { route: { left: object } };
        for (const route of [{ ...raw.route, left: { ...raw.route.left, line: [[1, 2]] } }, undefined]) { const left = loadRecoveryDetailSchema.parse({ ...raw, route }); assert.ok(!left.route && left.recovery); }
      }
      if (page.route) assert.deepEqual([...page.route.legs.slice(1), page.route.left].map(next => next.line[0]), page.route.legs.map(leg => leg.line.at(-1)), item.numberLabel);
      if (recovery.status === 'FINDING') {
        const made = await post(`${item.id}/estimates`, { about: 'EMPTY', place: 'Omaha, NE' }) as Estimate; assert.deepEqual([made.from, made.stop, made.to], ['Omaha, NE', null, recovery.stoppedAt]);
      }
      if (recovery.status !== 'ON_THE_WAY') continue;
      const made = await post(`${item.id}/estimates`, { about: 'STOP', stoppedAt: 'Joplin, MO' }) as Estimate; assert.deepEqual([made.from, made.stop, made.to], [recovery.stoppedAt, 'Joplin, MO', recovery.deliversTo], item.numberLabel);
      const { split } = await post(`${item.id}/calculate`, { estimateId: made.id, about: 'STOP' }) as Calculation; assert.ok(split && offer, item.numberLabel);
      assert.deepEqual([split.total, split.driven + split.left, split.mapMiles], [offer.milesLeft, offer.milesLeft, made.drivenMiles + made.leftMiles], item.numberLabel);
      if (given) assert.equal((await post(`${item.id}/calculate`, { pay: String(given.agreedCents! / 100), miles: String(split.miles) }) as Calculation).partCents, Math.round(given.agreedCents! * split.driven / offer.milesLeft), item.numberLabel);
    }
    assert.deepEqual(await (await demoResponse('POST', `load-recoveries/${finding?.id}/calculate`, 'RECOVERY_MANAGER', JSON.stringify({ pay: '$3,000.00', emptyMiles: '80', emptyRate: '$5.00' }))).json(), { split: null, offer: { milesLeft: 500, payCents: 250_000, perMileCents: 500 }, milesLeft: 500, extraCents: 50_000, emptyCents: 40_000, partCents: null, keepsCents: null, driverCents: null });
  });
  it('answers Load recovery’s readers without amounts, phones or who was asked, and a team lead only their team’s', async () => {
    const counts: Record<string, number> = {};
    for (const role of ['DISPATCHER_MANAGER', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_STAFF']) {
      valid(loadRecoveryOptionsSchema, await read('load-recoveries/options', role), 'options');
      const list = loadRecoveryListsSchema.parse(await read('load-recoveries?status=ALL', role)); assert.ok('reader' in list); counts[role] = list.total;
      if (!role.startsWith('SAFETY_')) assert.doesNotMatch(JSON.stringify(list), /problemReason|firstStopReason|HOURS/, role);
      for (const item of list.items) {
        const page = loadRecoveryDetailsSchema.parse(await read(`load-recoveries/${item.id}`, role)); assert.ok('reader' in page);
        assert.doesNotMatch(JSON.stringify(page), /Cents|555-01|exactPlace|"phone|wholeMiles|Hotel|Medical|cancelled/, item.numberLabel);
        if (!role.startsWith('SAFETY_')) assert.doesNotMatch(JSON.stringify(page), /problemReason|firstStopReason|HOURS|safetyOk/, item.numberLabel);
        assert.ok(page.events.every(event => !/AMOUNTS|BROKER|APPROVED|REOPENED|TOLD|ASKED|ANSWER|PRICE/.test(event.kind)));
      }
      assert.equal((await demoResponse('GET', 'access/loadrecovery', role)).status, 200, role);
    }
    assert.ok(counts.TEAM_LEAD > 0 && counts.TEAM_LEAD < counts.DISPATCHER_MANAGER); assert.equal(counts.SAFETY_MANAGER, counts.DISPATCHER_MANAGER);
    const check = async (role: string, over: object = {}) => (await demoResponse('POST', 'load-recoveries/check', role, JSON.stringify({ driverName: 'Kai Lund', truckNumber: '61', loadNumber: '90455', mcId: CEDAR.id, ...over }))).json();
    assert.deepEqual(await check('DISPATCHER_MANAGER'), { reported: [{ id: uid(40, 12), numberLabel: 'LR-0012' }], busy: [], elsewhere: false });
    assert.deepEqual(await check('TEAM_LEAD', { dispatcherId: uid(5, 1) }), { reported: [], busy: [], elsewhere: true });
  });
  it('answers the view-only Load recovery for the IT specialist, with no note, reason or count of drivers asked', async () => {
    const list = loadRecoveryReaderListSchema.parse(await read('view/load-recoveries?status=ALL', 'IT_SPECIALIST')); assert.ok(list.total > 3);
    for (const item of list.items) {
      const page = loadRecoveryReaderDetailSchema.parse(await read(`view/load-recoveries/${item.id}`, 'IT_SPECIALIST'));
      assert.doesNotMatch(JSON.stringify([page, item]), /Cents|555-01|exactPlace|"phone|wholeMiles|"note"|"asked"|"kind":"NOTE|eason|HOURS/, item.numberLabel);
    }
    assert.equal((await demoResponse('GET', 'access/viewloadrecovery', 'IT_SPECIALIST')).status, 200);
    for (const role of ['INSURANCE_CLAIMS_MANAGER', 'TEAM_LEAD', 'SYSTEM_ADMIN']) assert.equal((await demoResponse('GET', 'view/load-recoveries', role)).status, 403, role);
    assert.equal((await demoResponse('GET', 'load-recoveries', 'IT_SPECIALIST')).status, 403);
  });
  it('reads every Insurance answer with its page’s schema, for the claims roles only', async () => {
    for (const role of ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'INSURANCE_CLAIMS_MANAGER']) {
      for (const status of ['ACTIVE', 'DUE', 'STALE', 'OPEN', 'FILED', 'SETTLED', 'CLOSED', 'DISMISSED', 'IN_SUIT', 'DENIED', 'RECOVERING', 'REOPENED', 'ALL']) valid(claimListSchema, await read(`claims?status=${status}`, role), `claims ${status} as ${role}`);
      valid(lossRunSchema, await read('reports/insurance/loss-run', role), `loss run as ${role}`);
      const list = await read('claims?status=ALL', role) as { items: { id: string }[] };
      assert.ok(list.items.length >= 5);
      for (const item of list.items) {
        const detail = await read(`claims/${item.id}`, role) as { claim: { id: string } };
        valid(claimDetailSchema, detail, `claim ${item.id} as ${role}`);
        assert.equal(detail.claim.id, item.id);
      }
      valid(chargeListSchema, await read('claims/charges', role), `driver charges as ${role}`);
      for (const tab of ['WAITING', 'POSSIBLE', 'DONE']) valid(claimReportListSchema, await read(`claim-reports?tab=${tab}`, role), `From Telegram ${tab} as ${role}`);
      for (const path of ['insurance/policies', 'insurance/policies?archived=1']) valid(policyListSchema, await read(path, role), `${path} as ${role}`);
      // The view-only Company documents pages read the same two answers.
      const docs = await read('company-documents', role) as { items: { id: string }[] };
      valid(companyDocsListSchema, docs, `company documents as ${role}`);
      assert.ok(docs.items.length > 0);
      for (const mc of docs.items) valid(mcDocumentsSchema, await read(`company-documents/mcs/${mc.id}`, role), `company documents of MC ${mc.id} as ${role}`);
      await read('claims/import/options', role);
      valid(claimGroupsSchema, await read('claim-reports/groups', role), `groups and keywords as ${role}`);
      valid(keywordResultsSchema, await read('claim-reports/keyword-results', role), `what each keyword found as ${role}`);
    }
    for (const role of ['DISPATCHER_MANAGER', 'SAFETY_MANAGER', 'IT_SPECIALIST']) assert.equal((await demoResponse('GET', 'claims', role)).status, 403, role);
    // Section 61: Claude's settings (administrators only) and Try a message.
    valid(claudeSettingsSchema, await read('claude-settings'), 'Claude settings');
    // Section 76 slice 1: the IT and admin card and Co-driver's card come with the settings.
    const settings = claudeSettingsSchema.parse(await read('claude-settings'));
    assert.ok(settings.itAdmin && settings.coDriver, 'IT and admin and Co-driver settings');
    assert.ok(settings.staffCoDriver, 'Co-driver for staff settings (section 81 slice 6)');
    assert.equal((await demoResponse('GET', 'claude-settings', 'INSURANCE_CLAIMS_MANAGER')).status, 403);
    // Section 64: Is Claude helping? for this month, a month by name and the last 3 months (administrators only).
    for (const period of ['', '?period=2026-11', '?period=last3']) valid(claudeResultsSchema, await read(`claude-settings/results${period}`), `Claude results ${period}`);
    assert.equal((await demoResponse('GET', 'claude-settings/results', 'INSURANCE_CLAIMS_MANAGER')).status, 403);
    // Section 81 slice 1: How Co-driver did, for administrators only.
    valid(coDriverResultsSchema, await read('claude-settings/co-driver-results'), 'How Co-driver did');
    // Section 81 slice 3: the Thinking test has Quick, Careful and Asked again apart.
    assert.equal(coDriverResultsSchema.parse(await read('claude-settings/co-driver-results')).thinking?.length, 3);
    assert.equal((await demoResponse('GET', 'claude-settings/co-driver-results', 'IT_SPECIALIST')).status, 403);
    const tried = await (await demoResponse('POST', 'claim-reports/keywords/try', 'INSURANCE_CLAIMS_MANAGER', JSON.stringify({ text: 'Попал в аварию', keywords: ['авари*'] }))).json() as { outcome: string; word: string };
    assert.equal(tried.outcome, 'POSSIBLE'); assert.equal(tried.word, 'аварию');
  });
  it('answers 404 for what it doesn’t know, and saves nothing on a write', async () => {
    assert.equal((await demoResponse('GET', 'insurance/nothing-here', 'SYSTEM_ADMIN')).status, 404);
    assert.equal((await demoResponse('GET', `dispatch/members/${uid(5, 999)}`, 'SYSTEM_ADMIN')).status, 404);
    const write = await demoResponse('POST', `dispatch/members/${PEOPLE[0].id}/start-date`, 'SYSTEM_ADMIN', JSON.stringify({ version: 3 }));
    assert.equal(((await write.json()) as { version: number }).version, 4);
    assert.equal((await read(`dispatch/members/${PEOPLE[0].id}`) as { version: number }).version, 3);
  });
  it('holds fictional contact details only', async () => {
    const drivers = (await read('safety/drivers') as { items: { id: string }[] }).items;
    const text = JSON.stringify([await read('dispatch/members'), await read('onboarding/invitations'), await read('safety/owners'), ...await Promise.all([...PEOPLE.map(person => read(`dispatch/members/${person.id}`)), ...drivers.map(driver => read(`safety/drivers/${driver.id}`))])]);
    for (const email of text.match(/[\w.+-]+@[\w.-]+/g) ?? []) assert.match(email, /\.example\.test$|@example\.test$/, email);
    for (const phone of text.match(/\+1\d{10}/g) ?? []) assert.match(phone, /^\+1\d{3}5550\d{3}$/, phone);
  });
});
