// Safety answers (phase 2): drivers in every status with their profiles, units and truck owners, expiring documents,
// forms and letters, from fictional records typed with the web's own types.
import type { DriverProfile, DriverRow, DriverStatus, DriverType, LicenseType, SafetyPeople, SafetyPerson, ClearanceItemRow, TestRow } from '@/features/safety/types';
import type { ExpiringList, DueList } from '@/features/safety/expiring-documents';
import type { ConsentList } from '@/features/safety/consent-forms';
import type { ExistingDriverOptions } from '@/features/safety/existing-drivers';
import type { OwnerDetail, OwnerRow, PermitKind, PermitsYear, UnitDetail, UnitKind, UnitList, UnitRow } from '@/features/safety/units-types';
import type { RoadReady } from '@/features/safety/road-ready';
import { DRIVERS, MCS, PEOPLE, STAFF, at, byId, day, fullName, midday, placeOf, uid } from './world.ts';

const person = (id: string, name: string): SafetyPerson => ({ id, name, active: true });
/** Safety staff besides the two switcher accounts: another Safety Manager and a Safety lead. */
const QUINN = person(STAFF.safetyManager.id, fullName(STAFF.safetyManager)), DEVON = person(uid(3, 9), 'Devon Park'), JESSE = person(uid(3, 10), 'Jesse Ward'), MORGAN = person(STAFF.safetyDirector.id, fullName(STAFF.safetyDirector));
export const safetyPeople = (): SafetyPeople => ({ leads: [{ ...JESSE, role: 'SAFETY_LEAD' }, { ...MORGAN, role: 'SAFETY_MANAGER' }], staff: [{ ...QUINN, role: 'SAFETY_STAFF' }, { ...DEVON, role: 'SAFETY_STAFF' }] });

interface Driver { id: string; firstName: string; lastName: string; phone: string; email: string; driverType: DriverType; licenseType: LicenseType; licenseState: string; status: DriverStatus;
  created: number; owner?: SafetyPerson; cleared?: number; closed?: number; reason?: string; dispatcherId?: string | null; truck?: string | null; existing?: boolean; ready?: number; onHold?: 'DOCUMENT' | 'TEST'; failedResult?: boolean }
const fromWorld = (n: number, owner: SafetyPerson, extra: Partial<Driver> = {}): Driver => {
  const driver = DRIVERS[n - 1];
  return { id: driver.id, firstName: driver.firstName, lastName: driver.lastName, phone: driver.phone, email: `${driver.firstName.toLowerCase()}.${driver.lastName[0].toLowerCase()}@example.test`, driverType: driver.driverType as DriverType,
    licenseType: driver.licenseType as LicenseType, licenseState: 'TX', status: 'CLEARED', created: driver.since - 25, owner, cleared: driver.since - 3, dispatcherId: driver.dispatcherId, truck: driver.truck, ...extra };
};
const lead = (n: number, first: string, last: string, status: DriverStatus, created: number, extra: Partial<Driver> = {}): Driver => ({ id: uid(6, n), firstName: first, lastName: last, phone: `+1202555${String(150 + n).padStart(4, '0')}`,
  email: `${first.toLowerCase()}.${last[0].toLowerCase()}@example.test`, driverType: 'COMPANY', licenseType: 'CDL_A', licenseState: 'IL', status, created, ...extra });
const SAFETY_DRIVERS: Driver[] = [
  fromWorld(1, QUINN), fromWorld(2, QUINN), fromWorld(3, DEVON), fromWorld(4, QUINN, { licenseState: 'OK' }), fromWorld(5, DEVON), fromWorld(6, DEVON),
  fromWorld(7, QUINN, { ready: 5 }), fromWorld(8, DEVON, { onHold: 'DOCUMENT', ready: 8 }), fromWorld(9, QUINN, { existing: true, created: -40, cleared: -40 }),
  lead(10, 'Paul', 'Reyes', 'LEAD', -1), lead(11, 'Sara', 'Lindqvist', 'APPLYING', -4), lead(12, 'Tomas', 'Ortega', 'SCREENING', -9),
  lead(13, 'Wendy', 'Cho', 'AWAITING_DECISION', -14, { licenseType: 'DL', licenseState: 'GA' }), lead(14, 'Yusuf', 'Demir', 'PRE_ADVERSE', -20),
  lead(15, 'Bianca', 'Russo', 'APPROVED', -18, { owner: QUINN, driverType: 'OWNER_OPERATOR' }), lead(16, 'Hector', 'Ruiz', 'WITHDRAWN', -30, { closed: -25, reason: 'Took a local job closer to home.' }),
  lead(17, 'Kim', 'Larsen', 'REJECTED', -45, { closed: -33, reason: 'MVR showed a suspension in the last 3 years.' }), lead(18, 'Olga', 'Ivanova', 'LEFT', -400, { owner: DEVON, cleared: -380, closed: -12, reason: 'Moved to a local route.' }),
];
const READY_KEYS = ['UNIT', 'ACKNOWLEDGEMENT', 'PERMITS', 'BINDER', 'SAMSARA', 'DECALS', 'ORIENTATION', 'TELEGRAM_GROUP'] as const;
/** Results are seen by the Safety Director, administrators, the GM and the driver's own Safety Manager (49 CFR 40.321). */
const seesResults = (driver: Driver, role: string, userId: string) => ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'GENERAL_MANAGER'].includes(role) || driver.owner?.id === userId;

function row(driver: Driver): DriverRow {
  return { id: driver.id, firstName: driver.firstName, lastName: driver.lastName, phone: driver.phone, email: driver.email, driverType: driver.driverType, licenseType: driver.licenseType, licenseState: driver.licenseState,
    status: driver.status, version: 4, createdAt: midday(driver.created), closedAt: driver.closed !== undefined ? midday(driver.closed) : null, safetyLead: driver.existing ? null : JESSE, owner: driver.owner ?? null,
    // Section 62's filters: cleared, and on this step since (a fictional few days after they were added).
    clearedAt: driver.cleared !== undefined ? midday(driver.cleared) : null, stepSince: midday(driver.cleared ?? driver.created + 2),
    existing: driver.existing ? { addedAt: midday(driver.created), paperDone: 6, paperOpen: 1, paperTotal: 8, paperOnly: 3, toCheck: 1, reviewed: false, linkSentAt: null, catchUpSentAt: at(-6) } : null,
    readySummary: driver.ready !== undefined ? { done: driver.ready, total: 8, next: driver.ready < 8 ? READY_KEYS[driver.ready] : null, unit: driver.truck ?? 'T-1104' } : undefined, groupChanges: driver.ready === 8 ? 3 : 0 };
}
/** GET safety/drivers: for someone with the sidebar's Drivers count, each row says whether it counts (Waiting for you), by waitingFor. */
export const driverList = (role: string, userId: string) => ({ items: SAFETY_DRIVERS.map(driver => ({ ...row(driver), ...(DECIDERS.includes(role) || role === 'SAFETY_LEAD' ? { waiting: waitingFor(driver, role, userId) } : {}) })) });

const passed = ['CLEARED', 'APPROVED', 'LEFT'];
/** GET safety/drivers/:id as this role sees it. */
export function driverProfile(id: string, role: string, userId: string): DriverProfile | null {
  const driver = SAFETY_DRIVERS.find(item => item.id === id);
  if (!driver) return null;
  const sees = seesResults(driver, role, userId), applied = !['LEAD', 'APPLYING'].includes(driver.status) && !driver.existing, decided = passed.includes(driver.status);
  const dispatcher = byId(driver.dispatcherId ?? ''), place = dispatcher ? placeOf(dispatcher) : null;
  const doc = (kind: 'LICENSE' | 'MEDICAL_CARD' | 'WORK_AUTHORIZATION', expires: number | null, subtype: string | null = null) => ({ id: `${driver.id}-${kind}`, kind, subtype, pageCount: kind === 'LICENSE' ? 2 : 1, createdAt: midday(driver.created + 1),
    fromPaper: !!driver.existing, verifiedAt: applied || driver.existing ? midday(driver.created + 3) : null, number: null, expiresOn: expires === null ? null : day(expires), verifiedBy: applied || driver.existing ? QUINN.name : null, version: 1, uploadedBySafety: false, unreadableAt: null });
  const medical = driver.onHold === 'DOCUMENT' ? -3 : driver.id === uid(6, 2) ? 21 : 300;
  const clearanceItem = (key: ClearanceItemRow['key'], status: string, result: string | null, doneOn: number | null): ClearanceItemRow =>
    (key === 'DRUG_TEST' || key === 'CLEARINGHOUSE') && !sees ? { key, status: '', result: null, doneOn: null, note: null, updatedAt: '', updatedBy: null, hidden: true }
      : { key, status, result, doneOn: doneOn === null ? null : day(doneOn), note: null, updatedAt: midday(doneOn ?? driver.created), updatedBy: QUINN.name };
  const clearedOn = driver.cleared ?? -1, bianca = driver.status === 'APPROVED';
  const tests: TestRow[] = decided && driver.status !== 'APPROVED' ? [{ id: `${driver.id}-t1`, kind: 'DRUG', reason: 'RANDOM', testedOn: day(-60), result: 'NEGATIVE', note: null, recordedBy: QUINN.name, voidedAt: null, voidReason: null }] : [];
  const roadReady: RoadReady | null = driver.ready !== undefined ? { steps: READY_KEYS.map((key, index) => ({ key, status: index < driver.ready! ? 'COMPLETED' : index === driver.ready ? 'IN_PROGRESS' : 'PENDING', note: null, updatedAt: index < driver.ready! ? at(-1) : null, updatedBy: index < driver.ready! ? QUINN.name : null })),
    done: driver.ready, total: 8, ready: driver.ready === 8, unit: { id: uid(15, 4), number: driver.truck ?? '1104', kind: 'SEMI', owner: 'UGEM fleet', ownerId: null, operatorId: null, fromDispatch: !!dispatcher },
    // A driver on the road whose dispatcher changed: their truck's group needs updating (shows the group change card).
    groupChanges: driver.ready === 8 ? [{ id: uid(40, 1), reason: 'DISPATCHER_CHANGED' as const, unit: driver.truck ?? '1104', newUnit: null, createdAt: at(-1), doneAt: null, doneBy: null, remove: 'Blake Chen', add: dispatcher ? fullName(dispatcher) : 'Riley Santos' },
      // A move to another truck and back: the net card leaves them out (section 59).
      { id: uid(40, 2), reason: 'TRUCK_CHANGED' as const, unit: driver.truck ?? '1104', newUnit: '1105', createdAt: at(-3), doneAt: null, doneBy: null, remove: null, add: null },
      { id: uid(40, 3), reason: 'TRUCK_CHANGED' as const, unit: '1105', newUnit: driver.truck ?? '1104', createdAt: at(-2), doneAt: null, doneBy: null, remove: null, add: null }] : [],
    sharing: [], choices: [] } : null;
  return {
    ...row(driver), experienceYears: 6, source: driver.existing ? 'Paper file' : 'Referral', notes: null, statusReason: driver.reason ?? null, updatedAt: at(-1), addedBy: driver.existing ? MORGAN : JESSE,
    owners: driver.owner ? [{ id: `${driver.id}-o1`, startedAt: midday(clearedOn - 2), endedAt: driver.status === 'LEFT' ? midday(driver.closed!) : null, reason: null, owner: driver.owner, assignedBy: MORGAN.name }] : [],
    activity: [
      { id: `${driver.id}-e1`, event: driver.existing ? 'EXISTING_ADDED' : 'CREATED', metadata: {}, createdAt: midday(driver.created), actor: driver.existing ? MORGAN.name : JESSE.name },
      ...(applied ? [{ id: `${driver.id}-e2`, event: 'APPLICATION_SUBMITTED', metadata: {}, createdAt: midday(driver.created + 2), actor: null }] : []),
      ...(driver.cleared !== undefined && !driver.existing ? [{ id: `${driver.id}-e3`, event: 'CLEARED', metadata: {}, createdAt: midday(driver.cleared), actor: QUINN.name }] : []),
      ...(driver.ready !== undefined ? [{ id: `${driver.id}-e4`, event: 'DISPATCH_ASSIGNED', metadata: { first: true, truck: true }, createdAt: midday(clearedOn + 1), actor: MORGAN.name },
        { id: `${driver.id}-e5`, event: 'CONTRACT_SIGNED', metadata: {}, createdAt: midday(clearedOn + 1), actor: null },
        { id: `${driver.id}-e6`, event: 'ROAD_READY_RECORDED', metadata: { step: 'BINDER', status: 'COMPLETED' }, createdAt: at(-1), actor: QUINN.name },
        { id: `${driver.id}-e7`, event: 'DISPATCH_ASSIGNED', metadata: { first: false, truck: true, dispatcherChanged: true }, createdAt: at(-1), actor: MORGAN.name }] : []),
    ].reverse(),
    link: driver.status === 'APPLYING' ? { email: driver.email, createdAt: at(-4), expiresAt: at(10), openedAt: at(-3), expired: false } : null,
    application: driver.status === 'LEAD' || driver.existing ? null : { status: driver.status === 'APPLYING' ? 'DRAFT' : 'SUBMITTED', ssnLast4: driver.status === 'APPLYING' ? null : '4821', version: 6,
      submittedAt: driver.status === 'APPLYING' ? null : midday(driver.created + 2), updatedAt: midday(driver.created + 2),
      fields: { legalFirstName: driver.firstName, legalLastName: driver.lastName, dateOfBirth: '1988-04-12', phone: driver.phone, addressLine: '1200 Example Ave', city: 'Springfield', state: driver.licenseState, zip: '62701',
        licenseClass: driver.licenseType === 'DL' ? 'DL' : 'A', licenseState: driver.licenseState, licenseNumber: 'D000-0000-0000', licenseExpiresOn: day(700), englishOk: 'YES', everHeldCdl: driver.licenseType === 'DL' ? 'NO' : 'YES',
        examinerName: 'Dr. Lee Example', examinerRegistry: '0000000000', emergencyName: 'Pat Example', emergencyRelationship: 'Sibling', emergencyPhone: '+12025550199', dotPositive: 'NO', dotFollowUp: 'NO' },
      history: { currentSince: day(-900).slice(0, 7), addresses: [{ id: 'a1', line1: '1200 Example Ave', city: 'Springfield', state: driver.licenseState, zip: '62701', fromMonth: day(-1200).slice(0, 7), toMonth: day(-900).slice(0, 7) }],
        jobs: [{ id: 'j1', company: 'Prairie Haul Co.', city: 'Peoria', state: 'IL', phone: '+12025550188', position: 'Driver', fromMonth: day(-1400).slice(0, 7), toMonth: day(-30).slice(0, 7), drove: 'YES', fmcsr: 'YES', dotTesting: 'YES', reasonLeft: 'Looking for longer routes' }],
        gaps: [], accidents: 'NO', tickets: 'NO', otherLicenses: 'NO', licenseTrouble: 'NO' } },
    documents: driver.status === 'LEAD' ? [] : [doc('LICENSE', 700), doc('MEDICAL_CARD', medical), doc('WORK_AUTHORIZATION', null, 'US_PASSPORT')],
    paperFile: driver.existing ? { hiredOn: day(-900), sourceName: 'paper-files.csv', createdAt: midday(driver.created), addedBy: MORGAN.name, keys: ['APPLICATION', 'MVR_AT_HIRE', 'ROAD_TEST', 'PREVIOUS_EMPLOYERS', 'DRUG_TEST', 'CLEARINGHOUSE', 'MEDICAL_REGISTRY'],
      // The drug test and Clearinghouse items come as { key, hidden } to someone who may not see results.
      paper: [...['APPLICATION', 'MVR_AT_HIRE', 'ROAD_TEST', 'MEDICAL_REGISTRY', ...(sees ? ['DRUG_TEST', 'CLEARINGHOUSE'] : [])].map(key => ({ key, status: 'ON_FILE' as const, doneOn: day(-900), updatedAt: at(-30), updatedBy: MORGAN.name })),
        { key: 'PREVIOUS_EMPLOYERS' }, ...(sees ? [] : [{ key: 'DRUG_TEST', hidden: true }, { key: 'CLEARINGHOUSE', hidden: true }])],
      catchUp: { link: { createdAt: at(-6), expiresAt: at(8), openedAt: at(-5), expired: false }, sentAt: at(-6) } } : null,
    roadReady, contracts: [],
    renewals: decided ? [{ kind: 'LICENSE', checked: { id: `${driver.id}-LICENSE`, expiresOn: day(700), current: true }, link: null, scan: null },
      { kind: 'MEDICAL_CARD', checked: { id: `${driver.id}-MEDICAL_CARD`, expiresOn: day(medical), current: true }, link: driver.onHold === 'DOCUMENT' ? { createdAt: at(-2), expiresAt: at(5), openedAt: null, expired: false, fromReminder: true } : null, scan: null }] : [],
    screening: applied && !['APPLYING'].includes(driver.status) ? {
      checks: (['IDENTITY', 'PHONE_SCREEN', 'EXPERIENCE', 'HISTORY', 'MVR'] as const).slice(0, driver.status === 'SCREENING' ? 3 : 5).map(key => ({ key, result: key === 'MVR' && driver.status === 'PRE_ADVERSE' ? 'CONCERN' as const : 'PASS' as const,
        note: key === 'MVR' && driver.status === 'PRE_ADVERSE' ? 'Two speeding tickets in the last year.' : null, checkedAt: midday(driver.created + 4), checkedBy: JESSE.name })),
      mvr: driver.status === 'SCREENING' ? null : { id: `${driver.id}-mvr`, pulledOn: day(driver.created + 4), pageCount: 2, createdAt: midday(driver.created + 4), uploadedBy: JESSE.name, authorization: 'SIGNED' },
      psp: null,
      reviews: [...(driver.status !== 'SCREENING' ? [{ id: `${driver.id}-r1`, action: 'SENT_FOR_DECISION', note: null, conditions: null, noticeSentOn: null, previousStatus: 'SCREENING', newStatus: 'AWAITING_DECISION', createdAt: midday(driver.created + 6), actor: JESSE.name }] : []),
        ...(driver.status === 'PRE_ADVERSE' ? [{ id: `${driver.id}-r2`, action: 'PRE_ADVERSE', note: 'Speeding tickets on the MVR.', conditions: null, noticeSentOn: day(-3), previousStatus: 'AWAITING_DECISION', newStatus: 'PRE_ADVERSE', createdAt: at(-3), actor: MORGAN.name }] : []),
        ...(decided ? [{ id: `${driver.id}-r3`, action: 'APPROVED', note: null, conditions: null, noticeSentOn: null, previousStatus: 'AWAITING_DECISION', newStatus: 'APPROVED', createdAt: midday(clearedOn - 2), actor: MORGAN.name }] : [])].reverse(),
      missing: driver.status === 'SCREENING' ? ['check:HISTORY', 'check:MVR', 'mvr'] : [], finalRejectionFrom: driver.status === 'PRE_ADVERSE' ? day(4) : null } : undefined,
    consents: applied ? { signatures: [['BACKGROUND_DISCLOSURE', 'Background check disclosure'], ['BACKGROUND_AUTHORIZATION', 'Background check authorization'], ['CLEARINGHOUSE_CONSENT', 'Clearinghouse consent']].map(([kind, title], index) => ({
      documentId: uid(17, index + 1), kind, title, version: 1, typedName: fullName(driver), signedAt: midday(driver.created + 2), hasSignature: index > 0 })), missing: [], authorizationSigned: true } : undefined,
    clearedAt: driver.cleared !== undefined ? midday(driver.cleared) : null, clearedBy: driver.cleared !== undefined ? QUINN : null,
    clearance: decided && !driver.existing ? { items: [clearanceItem('DRUG_TEST', 'COMPLETED', 'NEGATIVE', clearedOn - 4), clearanceItem('CLEARINGHOUSE', 'COMPLETED', 'NO_VIOLATIONS', clearedOn - 4),
      clearanceItem('PREVIOUS_EMPLOYERS', bianca ? 'IN_PROGRESS' : 'COMPLETED', null, bianca ? null : clearedOn - 3), clearanceItem('MEDICAL_REGISTRY', 'COMPLETED', null, clearedOn - 3),
      ...(bianca ? [] : [clearanceItem('ROAD_TEST', 'COMPLETED', null, clearedOn - 3)]), ...(driver.driverType === 'COMPANY' ? [clearanceItem('E_VERIFY', 'COMPLETED', 'EMPLOYMENT_AUTHORIZED', clearedOn)] : [])],
      employers: [{ id: `${driver.id}-emp`, name: 'Prairie Haul Co.', fromMonth: day(-1400).slice(0, 7), toMonth: day(-30).slice(0, 7), requestedOn: day(clearedOn - 5), answeredOn: bianca ? null : day(clearedOn - 4), source: 'APPLICATION', location: 'Peoria, IL', phone: '+12025550188' }],
      missing: bianca ? ['clearance:PREVIOUS_EMPLOYERS', 'employers'] : [], roadTest: null } : undefined,
    assignments: dispatcher && place?.mc ? [{ id: `${driver.id}-as`, startedAt: midday(clearedOn + 1), endedAt: null, truck: driver.truck ?? null, trailer: null, mc: place.mc.name, team: place.team?.name ?? null, dispatcher: fullName(dispatcher) }] : [],
    license: { cdl: driver.licenseType !== 'DL', clearinghouse: driver.licenseType !== 'DL', psp: driver.licenseType !== 'DL', dotTesting: driver.licenseType !== 'DL', roadTestAccepted: driver.licenseType !== 'DL' },
    annualReviews: decided ? { items: driver.existing ? [] : [{ id: `${driver.id}-ar`, reviewedOn: day(-200), outcome: 'QUALIFIED', note: null, reviewer: QUINN.name, mvr: { id: `${driver.id}-amvr`, pulledOn: day(-205), pageCount: 2 } }],
      dueOn: day(driver.existing ? 10 : 165), notQualified: false, storageEnabled: false } : undefined,
    testing: sees ? { items: tests } : { hidden: true },
    hold: { onHold: !!driver.onHold, test: sees ? false : null, review: false, documents: driver.onHold === 'DOCUMENT' },
    incidents: { items: driver.id === uid(6, 5) ? [{ id: `${driver.id}-i1`, kind: 'INSPECTION', occurredOn: day(-14), state: 'MO', summary: 'Level 2 inspection, clean.', note: null, preventable: null, injuries: null, fatalities: null, towAway: null,
      disposition: null, outOfService: false, violationCount: 0, recordedBy: QUINN.name, voidedAt: null, voidReason: null }] : [],
      // Section 56: the claims team asked Safety to record an accident (claim C-0003 in the insurance demo).
      toRecord: driver.id === uid(6, 5) ? [{ claimId: uid(27, 3), claimNumber: 'C-0003', occurredOn: day(-48), location: 'Joliet, IL', summary: 'Trailer door hinge broken while loading', askedAt: at(-45), askedBy: 'Drew Sutton' }] : [] },
    trucks: { items: driver.driverType === 'OWNER_OPERATOR' && driver.truck ? [{ id: `${driver.id}-truck`, unit: driver.truck, vin: '1XKAD49X0EJ000001', year: 2019, make: 'Kenworth', plate: 'EX-1234', plateState: 'TX', archivedAt: null,
      documents: [{ id: `${driver.id}-ins`, kind: 'INSURANCE', expiresOn: day(45), pageCount: 3 }, { id: `${driver.id}-lease`, kind: 'LEASE', expiresOn: null, pageCount: 4 }] }] : [] },
    noticeLetters: ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'GENERAL_MANAGER'].includes(role) ? { PRE_ADVERSE: { version: 1, pageCount: 1 }, FINAL: { version: 1, pageCount: 1 } } : undefined,
    reminders: decided ? { telegramAvailable: true, emailAvailable: true, telegramConnected: driver.id === uid(6, 1), telegramLinkedAt: driver.id === uid(6, 1) ? at(-50) : null,
      items: driver.onHold === 'DOCUMENT' ? [{ kind: 'MEDICAL_CARD', step: 0, dueOn: day(-3), createdAt: at(-3), channel: 'EMAIL', status: 'SENT', failureCode: null, sentAt: at(-3) }] : [] } : undefined,
  };
}

/** GET safety/expiring and safety/due */
export function expiring(): ExpiringList {
  const item = (driverN: number, kind: string, expires: number, extra: Partial<ExpiringList['items'][number]> = {}) => {
    const driver = SAFETY_DRIVERS.find(entry => entry.id === uid(6, driverN))!;
    return { documentId: `${driver.id}-${kind}`, driverId: driver.id, kind, expiresOn: day(expires), firstName: driver.firstName, lastName: driver.lastName, status: driver.status, truck: driver.truck ?? null,
      owner: driver.owner ? { id: driver.owner.id, name: driver.owner.name } : null, expired: expires < 0, version: 4, email: driver.email, renewal: { link: null, scan: null }, reminded: null, ...extra };
  };
  return { today: day(0), warningDays: 60, items: [
    item(8, 'MEDICAL_CARD', -3, { renewal: { link: { createdAt: at(-2), expiresAt: at(5), openedAt: null, expired: false, fromReminder: true }, scan: null }, reminded: { channel: 'EMAIL', status: 'SENT', at: at(-3) } }),
    item(2, 'MEDICAL_CARD', 21, { reminded: { channel: 'TELEGRAM', status: 'SENT', at: at(-9) } }),
    item(6, 'LICENSE', 44), item(5, 'INSURANCE', 45),
  ], scans: [{ id: uid(18, 1), kind: 'LICENSE', version: 1, pageCount: 2, createdAt: at(-1), driverId: uid(6, 9), firstName: 'Noah', lastName: 'Bennett', driverVersion: 4, email: 'noah.b@example.test', owner: { id: QUINN.id, name: QUINN.name }, replacesExpiresOn: day(30), link: null }],
    units: { items: [{ unitId: uid(15, 2), number: '1051', kind: 'SEMI', document: 'REGISTRATION', dueOn: day(12), expired: false, responsibleId: QUINN.id, responsible: QUINN.name, owner: 'UGEM fleet', driverNow: 'Femi Adeyemi', version: 3 },
      { unitId: uid(15, 6), number: 'T-2', kind: 'TRAILER', document: 'INSPECTION', dueOn: day(-6), expired: true, responsibleId: DEVON.id, responsible: DEVON.name, owner: 'UGEM fleet', driverNow: null, version: 2 }],
      yearEnd: { on: `${day(0).slice(0, 4)}-12-31`, due: 9, units: UNITS.filter(unit => unit.kind !== 'TRAILER').length } } };
}
export function due(role: string, userId: string): DueList {
  const sees = ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'GENERAL_MANAGER'].includes(role);
  return { today: day(0), warningDays: 60, items: [{ driverId: uid(6, 9), firstName: 'Noah', lastName: 'Bennett', owner: QUINN.name, lastReviewedOn: null, dueOn: day(10), notQualified: false, overdue: false }],
    tests: sees || userId === QUINN.id ? [] : [], incidents: [{ incidentId: `${uid(6, 5)}-i1`, driverId: uid(6, 5), firstName: 'Ivan', lastName: 'Petrov', kind: 'INSPECTION', occurredOn: day(-14), owner: DEVON.name }],
    accidentsToRecord: [{ driverId: uid(6, 5), firstName: 'Ivan', lastName: 'Petrov', occurredOn: day(-48), askedAt: at(-45), ownerId: DEVON.id }] };
}

const PERMITS_FOR: Record<UnitKind, PermitKind[]> = { SEMI: ['NY_HUT', 'KYU', 'NM', 'OR', 'IFTA'], PICKUP: ['NM'], TRAILER: [] };
const yearEnd = () => `${day(0).slice(0, 4)}-12-31`;
const unit = (n: number, number: string, kind: UnitKind, ownerKind: UnitRow['ownerKind'], owner: string | null, driverN: number | null, extra: Partial<UnitRow> = {}): UnitRow => {
  const driver = driverN ? DRIVERS[driverN - 1] : null;
  return { id: uid(15, n), number, kind, trailerType: kind === 'TRAILER' ? 'Dry van 53 ft' : null, year: 2018 + (n % 6), make: kind === 'TRAILER' ? 'Utility' : kind === 'PICKUP' ? 'Ram' : 'Freightliner', vin: `1FUJGLDR0${String(n).padStart(8, '0')}`,
    plate: `EX${1000 + n}`, plateState: 'TX', version: 2, ownerKind, ownerId: ownerKind === 'OWNER' ? uid(16, 1) : null, driverId: ownerKind === 'DRIVER' && driver ? driver.id : null, owner,
    registrationExpiresOn: day(120 + n * 20), inspectedOn: day(-200 + n * 10), outOfServiceAt: null, archivedAt: null, responsibleId: n % 2 ? QUINN.id : DEVON.id, responsible: n % 2 ? QUINN.name : DEVON.name,
    permits: PERMITS_FOR[kind].map(permit => ({ kind: permit, expiresOn: yearEnd() })), driverNow: driver ? fullName(driver) : null, ...extra };
};
const UNITS: UnitRow[] = [
  unit(1, '1042', 'SEMI', 'OWNER', 'Ridgeway Leasing LLC', 1), unit(2, '1051', 'SEMI', 'OWNER', 'Ridgeway Leasing LLC', 3, { registrationExpiresOn: day(12) }), unit(3, '1077', 'SEMI', 'DRIVER', 'Dana Whitfield', 2),
  unit(4, '1104', 'SEMI', 'OWNER', 'Ridgeway Leasing LLC', 7), unit(5, '2210', 'SEMI', 'DRIVER', 'Ivan Petrov', 5), unit(7, 'P-12', 'PICKUP', 'OWNER', 'Lone Oak Rentals', 4),
  unit(6, 'T-2', 'TRAILER', 'COMPANY', null, null, { inspectedOn: day(-371) }), unit(8, 'T-3', 'TRAILER', 'COMPANY', null, null), unit(9, '1088', 'SEMI', 'OWNER', 'Ridgeway Leasing LLC', 6, { outOfServiceAt: at(-2) }),
];
export const unitList = (): UnitList => ({ today: day(0), items: UNITS, next: { truck: '1105', trailer: 'T-4' }, permitsFor: PERMITS_FOR,
  choices: { owners: OWNERS.filter(owner => owner.kind === 'OWNER').map(owner => ({ id: owner.id, name: owner.name })), operators: OWNERS.filter(owner => owner.kind === 'DRIVER').map(owner => ({ id: owner.id, name: owner.name })), staff: [QUINN, DEVON].map(({ id, name }) => ({ id, name })) } });
export function unitDetail(id: string): UnitDetail | null {
  const found = UNITS.find(entry => entry.id === id);
  if (!found) return null;
  const { permits, driverNow, ...rest } = found, driver = DRIVERS.find(entry => fullName(entry) === driverNow), dispatcher = byId(driver?.dispatcherId ?? '');
  return { ...rest, company: found.ownerKind === 'COMPANY', createdAt: midday(-500), today: day(0), permitsNeeded: PERMITS_FOR[found.kind], permits, storageEnabled: false,
    files: [{ id: `${id}-f1`, kind: 'REGISTRATION', pageCount: 1, createdAt: midday(-100), uploadedBy: QUINN.name }],
    drivers: driver && dispatcher ? [{ id: `${id}-d1`, driverId: driver.id, driver: fullName(driver), startedAt: midday(driver.since), endedAt: null, dispatcher: fullName(dispatcher), mc: placeOf(dispatcher).mc?.name ?? MCS[0].name }] : [],
    trailerNow: found.kind === 'SEMI' && found.number === '1042' ? [{ id: uid(15, 8), number: 'T-3', trailerType: 'Dry van 53 ft' }] : [],
    events: [{ id: `${id}-e1`, event: 'ADDED', metadata: {}, createdAt: midday(-500), actor: MORGAN.name }, { id: `${id}-e2`, event: 'PERMITS_RENEWED', metadata: {}, createdAt: midday(-340), actor: QUINN.name }].reverse(),
    ownerDocuments: found.ownerKind === 'DRIVER' ? [{ id: `${id}-od`, kind: 'INSURANCE', expiresOn: day(45), pageCount: 3, createdAt: midday(-320) }] : [] };
}
export const permitsYear = (): PermitsYear => ({ today: day(0), yearEnd: yearEnd(), permitsFor: PERMITS_FOR,
  items: UNITS.filter(entry => entry.kind !== 'TRAILER').map(entry => ({ id: entry.id, number: entry.number, kind: entry.kind, owner: entry.owner, responsibleId: entry.responsibleId, permits: entry.permits })) });

const OWNERS: OwnerRow[] = [
  { id: uid(16, 1), name: 'Ridgeway Leasing LLC', kind: 'OWNER', signerName: 'Dale Ridgeway', email: 'office@ridgeway.example.test', phone: '+12025550171', archivedAt: null, version: 2, trucks: 4, drivers: 4 },
  { id: uid(16, 2), name: 'Lone Oak Rentals', kind: 'OWNER', signerName: 'Ana Oak', email: 'rentals@loneoak.example.test', phone: '+12025550172', archivedAt: null, version: 1, trucks: 1, drivers: 1 },
  // An owner-operator is the driver's own record, as the API answers it.
  { id: uid(6, 2), name: 'Dana Whitfield', kind: 'DRIVER', archivedAt: null, version: 1, trucks: 1, drivers: 1 },
  { id: uid(6, 5), name: 'Ivan Petrov', kind: 'DRIVER', archivedAt: null, version: 1, trucks: 1, drivers: 1 },
];
export const ownerList = () => ({ items: OWNERS });
export function ownerDetail(id: string): OwnerDetail | null {
  const owner = OWNERS.find(entry => entry.id === id);
  if (!owner) return null;
  return { id: owner.id, name: owner.name, signerName: owner.signerName ?? null, signerTitle: owner.kind === 'OWNER' ? 'Owner' : null, email: owner.email ?? null, phone: owner.phone ?? null, archivedAt: null, version: owner.version ?? 1, createdAt: midday(-600),
    trucks: UNITS.filter(entry => entry.ownerId === id).map(entry => ({ id: entry.id, number: entry.number, kind: entry.kind, year: entry.year, make: entry.make, archivedAt: null, driverNow: entry.driverNow, acknowledgement: owner.kind === 'OWNER' ? 'SIGNED' as const : null })),
    events: [{ id: `${id}-e1`, event: 'OWNER_ADDED', metadata: {}, createdAt: midday(-600), actor: MORGAN.name }],
    contracts: owner.kind === 'OWNER' ? [{ id: `${id}-c1`, kind: 'IC_AGREEMENT', title: 'Independent contractor agreement', signedOn: day(-590), pageCount: 6, createdAt: midday(-590), unit: null, uploadedBy: MORGAN.name }] : [], storageEnabled: false };
}

/** GET safety/consents: the forms drivers sign, and the notice letters. */
export function consents(role: string): ConsentList {
  const version = (kind: string, title: string, n: number, days: number) => ({ id: uid(17, n), kind, version: 1, title, sha256: `${'ab'.repeat(31)}${String(n).padStart(2, '0')}`, pageCount: 1, createdAt: midday(days), uploader: MORGAN.name, fields: [] });
  const kinds: [string, string, boolean][] = [['BACKGROUND_DISCLOSURE', 'Background check disclosure', false], ['BACKGROUND_AUTHORIZATION', 'Background check authorization', true], ['CLEARINGHOUSE_CONSENT', 'Clearinghouse consent', true],
    ['PSP_AUTHORIZATION', 'PSP disclosure and authorization', true], ['DOT_TESTING_AUTHORIZATION', 'DOT drug and alcohol testing authorization', true], ['APPLICATION_CERTIFICATION', 'Application certification', true], ['CONTRACTOR_ACKNOWLEDGEMENT', 'Driver and Contractor Acknowledgement', true]];
  return { storageEnabled: false, canPublish: ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'GENERAL_MANAGER'].includes(role),
    kinds: kinds.map(([kind, label, signature], index) => ({ kind, label, signature, versions: [version(kind, label, index + 1, -300 + index * 10)] })),
    letters: [{ kind: 'PRE_ADVERSE', label: 'Pre-adverse notice letter', versions: [version('PRE_ADVERSE', 'Pre-adverse action notice', 20, -200)] }, { kind: 'FINAL', label: 'Final notice letter', versions: [version('FINAL', 'Adverse action notice', 21, -200)] }] };
}
export const existingDriverOptions = (): ExistingDriverOptions => ({ staff: [QUINN, DEVON].map(({ id, name }) => ({ id, name })),
  units: UNITS.filter(entry => entry.kind !== 'TRAILER').map(entry => ({ id: entry.id, number: entry.number, kind: entry.kind, ownerOperator: entry.ownerKind === 'DRIVER', owner: entry.owner ?? 'UGEM fleet' })),
  mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, dispatchers: PEOPLE.filter(item => item.position === 'DISPATCHER' && item.status === 'ACTIVE' && item.mc?.id === mc.id).map(item => ({ id: item.id, name: fullName(item), team: item.team?.name ?? null })) })) });
const DECIDERS = ['SYSTEM_ADMIN', 'SAFETY_MANAGER', 'GENERAL_MANAGER'];
/** The demo's pre-adverse driver may get the final notice from day(4) (finalRejectionFrom), so their wait isn't over yet. */
const PRE_ADVERSE_WAIT_OVER = false;
/**
 * The API's waitingDriverIds (safety/waiting.ts): for deciders, drivers awaiting a decision, pre-adverse drivers whose wait is
 * over and approved drivers with a failed clearance result; for a Safety lead, the drivers they lead in screening.
 */
function waitingFor(driver: Driver, role: string, userId: string) {
  if (DECIDERS.includes(role)) return driver.status === 'AWAITING_DECISION' || (driver.status === 'PRE_ADVERSE' && PRE_ADVERSE_WAIT_OVER) || (driver.status === 'APPROVED' && !!driver.failedResult);
  return role === 'SAFETY_LEAD' && driver.status === 'SCREENING' && !driver.existing && JESSE.id === userId;
}
/** The sidebar's Drivers count: the same drivers. */
export const deciding = (role: string, userId: string) => SAFETY_DRIVERS.filter(driver => waitingFor(driver, role, userId)).length;
