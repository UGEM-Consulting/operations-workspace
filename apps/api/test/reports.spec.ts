import { dispatchReport, starting, type DispatchData } from '../src/modules/reports/dispatch-report';
import { insuranceReport, type InsuranceData } from '../src/modules/reports/insurance-report';
import { itReport, type ItData } from '../src/modules/reports/it-report';
import { addDays, bucketKey, buckets, easternDay, easternStart, median, range } from '../src/modules/reports/period';
import { reportTabs } from '../src/modules/reports/reports.module';
import { safetyReport, type SafetyData } from '../src/modules/reports/safety-report';
import { readLeaving } from '../src/modules/dispatch/leaving-reasons';
import { Role } from '../src/modules/users/user.entity';

// Section 62: Reports count with fixed rules; these check the rules, with fictional rows only.
const at = (day: string, hour = 15) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
const today = easternDay(new Date());

describe('periods', () => {
 it('starts a US Eastern day at local midnight, in summer and winter time', () => {
  expect(easternStart('2026-07-01').toISOString()).toBe('2026-07-01T04:00:00.000Z');
  expect(easternStart('2026-12-01').toISOString()).toBe('2026-12-01T05:00:00.000Z');
  expect(easternStart('2026-03-08').toISOString()).toBe('2026-03-08T05:00:00.000Z');
  expect(easternDay(new Date('2026-12-01T03:00:00Z'))).toBe('2026-11-30');
 });
 it('splits up to 93 days (a quarter) into weeks from Monday, longer periods into months', () => {
  const weeks = buckets(range('2026-11-01', '2026-11-30'));
  expect(weeks.unit).toBe('week');
  expect(weeks.list[0]).toMatchObject({ key: '2026-10-26', from: '2026-11-01', to: '2026-11-01' });
  expect(weeks.list.at(-1)).toMatchObject({ key: '2026-11-30', from: '2026-11-30', to: '2026-11-30' });
  const months = buckets(range('2026-01-01', '2026-12-08'));
  expect(months.unit).toBe('month');
  expect(months.list.map(b => b.key)).toHaveLength(12);
  expect(months.list.at(-1)).toMatchObject({ key: '2026-12-01', to: '2026-12-08' });
  expect(bucketKey('2026-12-06', 'week')).toBe('2026-11-30');
 });
 it('takes the middle value as the median, to one decimal', () => {
  expect(median([])).toBeNull();
  expect(median([3, 1, 2])).toBe(2);
  expect(median([1, 2, 3, 10])).toBe(2.5);
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
 });
});

describe('who sees which tab', () => {
 it('gives the GM and administrators every tab, each department its own, and View only accounts none', () => {
  expect(reportTabs(Role.GENERAL_MANAGER)).toEqual(['overview', 'dispatch', 'safety', 'it', 'insurance']);
  expect(reportTabs(Role.SYSTEM_ADMIN)).toContain('overview');
  expect(reportTabs(Role.DISPATCHER_MANAGER)).toEqual(['dispatch']);
  expect(reportTabs(Role.TEAM_LEAD)).toEqual(['dispatch']);
  expect(reportTabs(Role.SAFETY_STAFF)).toEqual(['safety']);
  expect(reportTabs(Role.IT_SPECIALIST)).toEqual(['it']);
  expect(reportTabs(Role.INSURANCE_CLAIMS_MANAGER)).toEqual(['insurance']);
  expect(reportTabs(Role.VIEWER)).toEqual([]);
 });
});

const member = (id: string, extra: Partial<DispatchData['members'][number]> = {}): DispatchData['members'][number] => ({ id, position: 'DISPATCHER', supportType: 'SUPPORT', status: 'ACTIVE',
 joinedAt: at('2025-01-10'), leftAt: null, startKnown: true, setupDone: null, mcId: 'mc1', teamId: 'team1', leftDecision: null, leftCategory: null, ...extra });
const empty = (): DispatchData => ({ members: [], returns: [], decisions: [], invitations: [], approvals: [], promotions: [], setups: [], drivers: [], leaves: [], links: [], mcs: [{ id: 'mc1', name: 'Northwind Freight' }], teams: [{ id: 'team1', name: 'North' }, { id: 'team2', name: 'South' }] });

describe('Onboarding and Dispatch', () => {
 const r = range('2026-10-01', '2026-12-08'), compare = range('2026-07-01', '2026-09-08');
 it('counts people working from when they started working, never while they are starting', () => {
  const data = empty();
  data.members.push(member('a'), member('b', { status: 'ONBOARDING', joinedAt: at('2026-11-01') }), member('c', { mcId: null, teamId: null }),
   member('d', { joinedAt: at('2026-10-02'), setupDone: at('2026-10-06') }), member('e', { status: 'LEFT', leftAt: at('2026-11-20'), leftCategory: 'JOB', leftDecision: 'THEM' }));
  const report = dispatchReport(data, r, compare, { teamIds: null });
  if (report.scope !== 'ALL') throw new Error('scope');
  // a, c (No MC yet still counts) and d (from when IT finished); b is starting; e left.
  expect(report.people.working).toEqual({ value: 3, previous: 3 });
  expect(report.people.left.value).toBe(1);
  expect(report.people.reasons).toEqual([{ decision: 'THEM', category: 'JOB', count: 1 }]);
  expect(report.starting).toEqual({ total: 1, newHires: 1, rehires: 0, promoted: 0, firstDayAhead: 0 });
 });
 it('follows the invitations created in the period for the funnel, and counts the period’s approvals apart', () => {
  const data = empty();
  data.invitations.push({ createdAt: at('2026-10-05'), consumedAt: at('2026-10-06'), submittedAt: at('2026-10-08'), approved: true },
   { createdAt: at('2026-10-05'), consumedAt: null, submittedAt: null, approved: false });
  data.approvals.push({ at: at('2026-10-10'), memberId: null }, { at: at('2026-10-11'), memberId: null });
  data.decisions.push({ type: 'APPROVE', at: at('2026-10-10'), sent: at('2026-10-08'), cameBack: false }, { type: 'REQUEST_CHANGES', at: at('2026-10-12'), sent: at('2026-10-09'), cameBack: true });
  const report = dispatchReport(data, r, null, { teamIds: null });
  if (report.scope !== 'ALL') throw new Error('scope');
  expect(report.hiring.funnel).toEqual({ created: 2, claimed: 1, sent: 1, approved: 1, fromEarlier: 1 });
  expect(report.hiring.decisions).toEqual({ total: 2, approved: 1, changes: 1, cameBack: 1, rejected: 0 });
  expect(report.hiring.decisionDays).toEqual({ value: 2.5, previous: null });
 });
 it('gives a team lead their teams only, without hiring numbers, leaving reasons or time worked', () => {
  const data = empty();
  data.members.push(member('a'), member('b', { teamId: 'team2' }), member('s', { position: 'SUPPORT', teamId: null, mcId: null }));
  data.links.push({ supportId: 's', dispatcherId: 'a', teamId: null, endedAt: null });
  const report = dispatchReport(data, r, null, { teamIds: ['team1'] });
  expect(report.scope).toBe('TEAMS');
  expect(report.people.working.value).toBe(2);
  expect(report.people).not.toHaveProperty('reasons');
  expect(report.people).not.toHaveProperty('tenure');
  expect(report).not.toHaveProperty('hiring');
 });
 it('shows turnover only from 10 people working', () => {
  const data = empty();
  for (let i = 0; i < 4; i += 1) data.members.push(member(`m${i}`));
  data.members.push(member('gone', { status: 'LEFT', leftAt: at('2026-11-01') }));
  const report = dispatchReport(data, r, null, { teamIds: null });
  expect(report.people.turnover.value).toBeNull();
  expect(starting(data).total).toBe(0);
 });
});

describe('leaving reasons from a file', () => {
 it('reads the words on the page, ignoring capitals and apostrophes, and reports anything else', () => {
  expect(readLeaving('They chose to leave', 'Didn’t suit the role')).toEqual({ decision: 'THEM', category: 'ROLE', problems: [] });
  expect(readLeaving('', 'not known')).toEqual({ decision: null, category: 'UNKNOWN', problems: [] });
  expect(readLeaving('maybe', '').problems).toHaveLength(1);
 });
});

describe('Safety', () => {
 const driver = (id: string, extra: Partial<SafetyData['drivers'][number]> = {}): SafetyData['drivers'][number] => ({ id, status: 'CLEARED', createdAt: at('2026-09-01'), clearedAt: at('2026-10-20'),
  safetyLeadId: 'lead', ownerId: 'owner', fromPaper: false, approvedAt: at('2026-10-01'), sentAt: at('2026-09-25'), stepSince: at('2026-10-20'), onHold: false, waiting: null, ...extra });
 const data = (): SafetyData => ({ drivers: [driver('a'), driver('b', { ownerId: 'other' }), driver('p', { fromPaper: true })],
  documents: [{ driverId: 'a', kind: 'LICENSE', expiresOn: addDays(today, 400) }, { driverId: 'a', kind: 'MEDICAL_CARD', expiresOn: addDays(today, 10) }, { driverId: 'b', kind: 'LICENSE', expiresOn: addDays(today, -1) }],
  incidents: [], tests: [{ driverId: 'a', testedOn: '2026-10-05', result: 'NEGATIVE' }, { driverId: 'b', testedOn: '2026-10-06', result: 'NOT_NEGATIVE' }] });
 const r = range('2026-10-01', '2026-12-08');
 it('leaves drivers added from paper out of how long clearing took', () => {
  const report = safetyReport(data(), r, null, { kind: 'ALL' }, [], true);
  expect(report.cleared.value).toBe(2);
  expect(report.documents).toMatchObject({ upToDate: 1, expiring: 1, expired: 1, share: 33.3 });
 });
 it('shows a Safety Manager their own drivers’ test totals, and a Safety lead none', () => {
  const own = safetyReport(data(), r, null, { kind: 'OWN', userId: 'owner' }, [], true);
  expect(own.tests).toEqual({ recorded: 1, negative: 1, notNegative: 0, refused: 0, cancelled: 0 });
  const lead = safetyReport(data(), r, null, { kind: 'LEAD', userId: 'lead' }, [], false);
  expect(lead.tests).toBeNull();
 });
});

describe('IT', () => {
 it('counts a removal on time when it finished by its day, and a suspend checklist from the first day away', () => {
  const data: ItData = { blocked: { checklists: 0, tasks: 0 }, removals: [{ dueOn: '2026-11-10', removeNowAt: null, completedAt: at('2026-11-10', 20), cancelled: false }, { dueOn: '2026-11-10', removeNowAt: null, completedAt: at('2026-11-12'), cancelled: false }],
   checklists: [{ kind: 'LEAVE_SUSPEND', asked: easternStart('2026-11-20'), completedAt: at('2026-11-20', 17), cancelled: false }] };
  const report = itReport(data, range('2026-10-01', '2026-12-08'), null);
  expect(report.onTime).toMatchObject({ onTime: 1, late: 1, total: 2, share: 50 });
  expect(report.days.find(row => row.kind === 'LEAVE_SUSPEND')?.medianDays).toBeLessThan(1);
 });
});

describe('Insurance', () => {
 it('sets who paid against what was claimed, for claims that happened in the period', () => {
  const claim = (id: string, extra: Partial<InsuranceData['claims'][number]> = {}): InsuranceData['claims'][number] => ({ id, kind: 'CARGO', mcId: 'mc1', occurredOn: '2026-10-05', createdAt: at('2026-10-06'), status: 'OPEN',
   amountClaimed: '1000.00', chargeDecision: 'UNDECIDED', chargeAmount: null, chargeDecidedAt: null, driverKey: 'sam', lastChangeAt: new Date(), closedAt: null, settledAt: null, ...extra });
  const data: InsuranceData = { mcs: [{ id: 'mc1', name: 'Northwind Freight' }], expiries: [], claims: [claim('a'), claim('b', { occurredOn: '2026-11-01' }), claim('old', { occurredOn: '2026-01-01' })],
   payments: [{ claimId: 'a', payer: 'INSURANCE', amount: '600' }, { claimId: 'a', payer: 'DRIVER', amount: '100' }, { claimId: 'old', payer: 'INSURANCE', amount: '900' }] };
  const report = insuranceReport(data, range('2026-10-01', '2026-12-08'), null);
  expect(report.totals).toEqual({ claimed: 2000, paid: 700 });
  expect(report.byMc[0]).toMatchObject({ name: 'Northwind Freight', claimed: 2000, total: 700, paid: { INSURANCE: 600, DRIVER: 100, BROKER: 0, COMPANY: 0 } });
  expect(report.open.value).toBe(3);
  expect(report.repeatDrivers).toBe(1);
 });
});
