// The live demo's fictional world (AGENTS.md "Live demo"). Every name, email and number here is made up: emails use
// example.test and phone numbers the 555-01xx range. Never copy anything from production, staging or an .env file here.

const DAY = 86_400_000;
/** A US Eastern calendar day this many days from today, as YYYY-MM-DD, so the demo always reads as current. */
export function day(offset = 0): string {
  return new Date(Date.now() + offset * DAY).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}
/** A moment this many days (and hours) from now, as an ISO time. */
export function at(offset = 0, hours = 0): string { return new Date(Date.now() + offset * DAY + hours * 3_600_000).toISOString(); }
/** A picked day stored at midday UTC, as the API stores dates chosen in forms. */
export const midday = (offset: number) => `${day(offset)}T12:00:00.000Z`;
/** A stable UUID-shaped id, since pages check ids with a UUID pattern. */
export const uid = (group: number, n: number) => `00000000-0000-4000-8000-${String(group).padStart(4, '0')}${String(n).padStart(8, '0')}`;

export const MCS = [
  { id: uid(1, 1), name: 'Northwind Freight', number: '700101', dot: '3100101' },
  { id: uid(1, 2), name: 'Bluebird Logistics', number: '700202', dot: '3100202' },
  { id: uid(1, 3), name: 'Cedar Line Carriers', number: '700303', dot: '3100303' },
];
export const [NORTHWIND, BLUEBIRD, CEDAR] = MCS;
export const JOB_TITLES = [
  { id: uid(2, 1), name: 'Dispatcher' }, { id: uid(2, 2), name: 'Senior dispatcher' }, { id: uid(2, 3), name: 'Night dispatcher' },
];
export const [DISPATCHER, SENIOR, NIGHT] = JOB_TITLES;

/** Staff accounts (sign-ins). The demo's chosen role signs in as one of them. */
export const STAFF = {
  admin: { id: uid(3, 1), firstName: 'Alex', lastName: 'Morgan', email: 'alex.morgan@example.test', role: 'SYSTEM_ADMIN' },
  gm: { id: uid(3, 2), firstName: 'Jamie', lastName: 'Ellis', email: 'jamie.ellis@example.test', role: 'GENERAL_MANAGER' },
  manager: { id: uid(3, 3), firstName: 'Casey', lastName: 'Nguyen', email: 'casey.nguyen@example.test', role: 'DISPATCHER_MANAGER' },
  manager2: { id: uid(3, 4), firstName: 'Robin', lastName: 'Hayes', email: 'robin.hayes@example.test', role: 'DISPATCHER_MANAGER' },
  it: { id: uid(3, 5), firstName: 'Taylor', lastName: 'Brooks', email: 'taylor.brooks@example.test', role: 'IT_SPECIALIST' },
  safetyDirector: { id: uid(3, 6), firstName: 'Morgan', lastName: 'Diaz', email: 'morgan.diaz@example.test', role: 'SAFETY_MANAGER' },
  safetyManager: { id: uid(3, 7), firstName: 'Quinn', lastName: 'Foster', email: 'quinn.foster@example.test', role: 'SAFETY_STAFF' },
  claims: { id: uid(3, 12), firstName: 'Drew', lastName: 'Sutton', email: 'drew.sutton@example.test', role: 'INSURANCE_CLAIMS_MANAGER' },
  recovery: { id: uid(3, 14), firstName: 'Riley', lastName: 'Stone', email: 'riley.stone@example.test', role: 'RECOVERY_MANAGER' },
  teamLead: { id: uid(3, 8), firstName: 'Sam', lastName: 'Rivera', email: 'sam.rivera@northwind.example.test', role: 'TEAM_LEAD' },
};
export type StaffKey = keyof typeof STAFF;
export const staffName = (key: StaffKey) => `${STAFF[key].firstName} ${STAFF[key].lastName}`;

export const TEAMS = [
  { id: uid(4, 1), name: 'Falcon', mc: NORTHWIND, leadId: uid(5, 1), telegram: 'Falcon team · Northwind' },
  { id: uid(4, 2), name: 'Harbor', mc: NORTHWIND, leadId: uid(5, 4), telegram: 'Harbor team' },
  { id: uid(4, 3), name: 'Summit', mc: BLUEBIRD, leadId: uid(5, 7), telegram: 'Summit dispatch' },
  { id: uid(4, 4), name: 'Pine', mc: CEDAR, leadId: null, telegram: null },
];
export const [FALCON, HARBOR, SUMMIT, PINE] = TEAMS;
export type Team = typeof TEAMS[number];

export type Status = 'ONBOARDING' | 'ACTIVE' | 'LEFT';
/** One dispatch member record: a dispatcher, support or updater. Supports name whom they assist instead of an MC and team. */
export interface Person {
  id: string; firstName: string; lastName: string; position: 'DISPATCHER' | 'SUPPORT'; supportType?: 'SUPPORT' | 'UPDATER'; status: Status;
  joined: number; left?: number; leftReason?: string; jobTitle?: typeof JOB_TITLES[number]; mc?: typeof MCS[number] | null; team?: Team | null;
  assists?: { dispatcherId?: string; teamId?: string }; drivers?: number; addedByHand?: boolean; startKnown?: boolean; paperwork?: 'REVIEW' | 'SENT' | 'TIME_ENDED' | null;
  companyEmail?: string; ringCentral?: string; extension?: string; telegram?: string; personalEmail: string; personalPhone: string;
  lastDay?: number; leave?: { firstDay: number; backOn: number; reason: string }; otherName?: string; loadBoards?: string[]; legalFirstName?: string; legalLastName?: string;
  applicationId?: string; managerKey?: StaffKey;
}
const person = (n: number, value: Omit<Person, 'id'>): Person => ({ id: uid(5, n), ...value });
export const PEOPLE: Person[] = [
  person(1, { firstName: 'Sam', lastName: 'Rivera', legalFirstName: 'Samir', legalLastName: 'Rizaev', position: 'DISPATCHER', status: 'ACTIVE', joined: -720, jobTitle: SENIOR, mc: NORTHWIND, team: FALCON, drivers: 6,
    companyEmail: 'sam.rivera@northwind.example.test', ringCentral: '+12025550101', extension: '101', telegram: 'samrivera', personalEmail: 'sam.r@example.test', personalPhone: '+12025550111', loadBoards: ['DAT', 'Truckstop'], applicationId: uid(7, 1), managerKey: 'manager' }),
  person(2, { firstName: 'Jordan', lastName: 'Lee', legalFirstName: 'Jurabek', legalLastName: 'Latipov', position: 'DISPATCHER', status: 'ACTIVE', joined: -400, jobTitle: DISPATCHER, mc: NORTHWIND, team: FALCON, drivers: 4,
    companyEmail: 'jordan.lee@northwind.example.test', ringCentral: '+12025550102', extension: '102', telegram: 'jordanlee', personalEmail: 'jordan.l@example.test', personalPhone: '+12025550112', loadBoards: ['DAT'], applicationId: uid(7, 2), managerKey: 'manager' }),
  person(3, { firstName: 'Avery', lastName: 'Chen', position: 'DISPATCHER', status: 'ACTIVE', joined: -300, jobTitle: NIGHT, mc: NORTHWIND, team: FALCON, drivers: 3,
    companyEmail: 'avery.chen@northwind.example.test', ringCentral: '+12025550103', extension: '103', telegram: 'averychen', personalEmail: 'avery.c@example.test', personalPhone: '+12025550113',
    leave: { firstDay: -5, backOn: 16, reason: 'Family leave' }, applicationId: uid(7, 3), managerKey: 'manager' }),
  person(4, { firstName: 'Priya', lastName: 'Shah', position: 'DISPATCHER', status: 'ACTIVE', joined: -650, jobTitle: SENIOR, mc: NORTHWIND, team: HARBOR, drivers: 5,
    companyEmail: 'priya.shah@northwind.example.test', ringCentral: '+12025550104', extension: '104', telegram: 'priyashah', personalEmail: 'priya.s@example.test', personalPhone: '+12025550114', loadBoards: ['DAT'], applicationId: uid(7, 4), managerKey: 'manager2' }),
  person(5, { firstName: 'Marcus', lastName: 'Bell', position: 'DISPATCHER', status: 'ACTIVE', joined: -500, jobTitle: DISPATCHER, mc: NORTHWIND, team: HARBOR, drivers: 2,
    companyEmail: 'marcus.bell@northwind.example.test', ringCentral: '+12025550105', extension: '105', telegram: 'marcusbell', personalEmail: 'marcus.b@example.test', personalPhone: '+12025550115',
    lastDay: 9, applicationId: uid(7, 5), managerKey: 'manager2' }),
  person(6, { firstName: 'Nina', lastName: 'Okafor', position: 'DISPATCHER', status: 'ONBOARDING', joined: -3, jobTitle: DISPATCHER, mc: NORTHWIND, team: HARBOR, drivers: 0,
    personalEmail: 'nina.o@example.test', personalPhone: '+12025550116', telegram: 'ninaokafor', applicationId: uid(7, 6), managerKey: 'manager' }),
  person(7, { firstName: 'Diego', lastName: 'Alvarez', position: 'DISPATCHER', status: 'ACTIVE', joined: -900, jobTitle: SENIOR, mc: BLUEBIRD, team: SUMMIT, drivers: 7,
    companyEmail: 'diego.alvarez@bluebird.example.test', ringCentral: '+12025550107', extension: '201', telegram: 'diegoalvarez', personalEmail: 'diego.a@example.test', personalPhone: '+12025550117', loadBoards: ['DAT', 'Truckstop'], applicationId: uid(7, 7), managerKey: 'manager' }),
  person(8, { firstName: 'Hannah', lastName: 'Kim', position: 'DISPATCHER', status: 'ACTIVE', joined: -1200, jobTitle: DISPATCHER, mc: BLUEBIRD, team: SUMMIT, drivers: 3, addedByHand: true, paperwork: 'REVIEW',
    companyEmail: 'hannah.kim@bluebird.example.test', ringCentral: '+12025550108', extension: '202', personalEmail: 'hannah.k@example.test', personalPhone: '+12025550118', otherName: 'Hana Kimura' }),
  person(9, { firstName: 'Leo', lastName: 'Novak', position: 'DISPATCHER', status: 'ACTIVE', joined: -200, jobTitle: DISPATCHER, mc: BLUEBIRD, team: null, drivers: 2,
    companyEmail: 'leo.novak@bluebird.example.test', ringCentral: '+12025550109', extension: '203', telegram: 'leonovak', personalEmail: 'leo.n@example.test', personalPhone: '+12025550119', applicationId: uid(7, 9), managerKey: 'manager2' }),
  person(10, { firstName: 'Riley', lastName: 'Santos', position: 'SUPPORT', supportType: 'SUPPORT', status: 'ACTIVE', joined: -150, assists: { dispatcherId: uid(5, 1) },
    telegram: 'rileysantos', personalEmail: 'riley.s@example.test', personalPhone: '+12025550120', applicationId: uid(7, 10), managerKey: 'manager' }),
  person(11, { firstName: 'Mia', lastName: 'Torres', position: 'SUPPORT', supportType: 'UPDATER', status: 'ACTIVE', joined: -120, assists: { teamId: HARBOR.id },
    companyEmail: 'mia.torres@northwind.example.test', personalEmail: 'mia.t@example.test', personalPhone: '+12025550121', applicationId: uid(7, 11), managerKey: 'manager2' }),
  person(12, { firstName: 'Owen', lastName: 'Price', position: 'DISPATCHER', status: 'LEFT', joined: -800, left: -40, leftReason: 'Moved to another company', jobTitle: DISPATCHER, mc: CEDAR, team: PINE, drivers: 0,
    companyEmail: 'owen.price@cedarline.example.test', ringCentral: '+12025550122', personalEmail: 'owen.p@example.test', personalPhone: '+12025550122', applicationId: uid(7, 12), managerKey: 'manager' }),
  person(13, { firstName: 'Tessa', lastName: 'Grant', position: 'DISPATCHER', status: 'ACTIVE', joined: -10, jobTitle: DISPATCHER, mc: null, team: null, drivers: 0, addedByHand: true, startKnown: false, paperwork: 'SENT',
    personalEmail: 'tessa.g@example.test', personalPhone: '+12025550123' }),
  person(14, { firstName: 'Ethan', lastName: 'Brooks', position: 'DISPATCHER', status: 'ACTIVE', joined: -350, jobTitle: NIGHT, mc: CEDAR, team: PINE, drivers: 3,
    companyEmail: 'ethan.brooks@cedarline.example.test', ringCentral: '+12025550124', extension: '301', telegram: 'ethanbrooks', personalEmail: 'ethan.b@example.test', personalPhone: '+12025550124', loadBoards: ['DAT', 'Truckstop'], applicationId: uid(7, 14), managerKey: 'manager2' }),
  person(15, { firstName: 'Zoe', lastName: 'Patel', position: 'SUPPORT', supportType: 'SUPPORT', status: 'ACTIVE', joined: -260, assists: { dispatcherId: uid(5, 7) },
    companyEmail: 'zoe.patel@bluebird.example.test', telegram: 'zoepatel', personalEmail: 'zoe.p@example.test', personalPhone: '+12025550125', applicationId: uid(7, 15), managerKey: 'manager' }),
  person(16, { firstName: 'Kai', lastName: 'Morales', position: 'SUPPORT', supportType: 'SUPPORT', status: 'ACTIVE', joined: -90, assists: { dispatcherId: uid(5, 2) },
    personalEmail: 'kai.m@example.test', personalPhone: '+12025550126', applicationId: uid(7, 16), managerKey: 'manager' }),
];
export const byId = (id: string) => PEOPLE.find(item => item.id === id);
export const fullName = (item: { firstName: string; lastName: string }) => `${item.firstName} ${item.lastName}`;
/** Where someone works now: their own MC and team, or, for a support, those of whoever they assist. */
export function placeOf(item: Person): { mc: typeof MCS[number] | null; team: Team | null } {
  if (item.position === 'DISPATCHER') return { mc: item.mc ?? null, team: item.team ?? null };
  if (item.assists?.teamId) { const team = TEAMS.find(entry => entry.id === item.assists!.teamId)!; return { mc: team.mc, team }; }
  const dispatcher = byId(item.assists?.dispatcherId ?? '');
  return dispatcher ? placeOf(dispatcher) : { mc: null, team: null };
}
export const leads = (item: Person) => TEAMS.some(team => team.leadId === item.id);
export const onLeave = (item: Person) => !!item.leave && item.leave.firstDay <= 0;

export const DRIVERS = [
  { id: uid(6, 1), firstName: 'Carlos', lastName: 'Mendes', phone: '+12025550131', driverType: 'COMPANY', licenseType: 'CDL_A', dispatcherId: uid(5, 1), truck: '1042', since: -120 },
  { id: uid(6, 2), firstName: 'Dana', lastName: 'Whitfield', phone: '+12025550132', driverType: 'OWNER_OPERATOR', licenseType: 'CDL_A', dispatcherId: uid(5, 1), truck: '1077', since: -60 },
  { id: uid(6, 3), firstName: 'Femi', lastName: 'Adeyemi', phone: '+12025550133', driverType: 'COMPANY', licenseType: 'CDL_A', dispatcherId: uid(5, 2), truck: '1051', since: -200 },
  { id: uid(6, 4), firstName: 'Grace', lastName: 'Holloway', phone: '+12025550134', driverType: 'COMPANY', licenseType: 'DL', dispatcherId: uid(5, 3), truck: 'P-12', since: -30, coveredBy: uid(5, 2) },
  { id: uid(6, 5), firstName: 'Ivan', lastName: 'Petrov', phone: '+12025550135', driverType: 'OWNER_OPERATOR', licenseType: 'CDL_A', dispatcherId: uid(5, 7), truck: '2210', since: -300 },
  { id: uid(6, 6), firstName: 'June', lastName: 'Okonkwo', phone: '+12025550136', driverType: 'COMPANY', licenseType: 'CDL_A', dispatcherId: uid(5, 5), truck: '1088', since: -90 },
  { id: uid(6, 7), firstName: 'Luis', lastName: 'Ferreira', phone: '+12025550137', driverType: 'COMPANY', licenseType: 'CDL_A', dispatcherId: null, truck: null, since: -2 },
  { id: uid(6, 8), firstName: 'Marta', lastName: 'Kowalski', phone: '+12025550138', driverType: 'COMPANY', licenseType: 'CDL_A', dispatcherId: null, truck: null, since: -1, onHold: true },
  { id: uid(6, 9), firstName: 'Noah', lastName: 'Bennett', phone: '+12025550139', driverType: 'OWNER_OPERATOR', licenseType: 'CDL_A', dispatcherId: uid(5, 14), truck: '3105', since: -150 },
];
