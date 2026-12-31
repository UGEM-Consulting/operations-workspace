// Insurance answers (phase 4): claims with their payments, files and timeline, driver charges, policies, each MC's company
// documents and the reports sent in drivers' Telegram groups. Every company, insurer and number here is made up.
import type { ChargeList, ClaudeResults, ClaudeSettings, KeywordResults, TryAnswer, ClaimDetail, ClaimKind, ClaimList, ClaimRow, ClaimStatus, CompanyDocsList, DocumentState, McDocumentKind, McDocumentSlot, McDocumentsDetail, Policy, PolicyKind, PolicyList } from '@/features/insurance/types';
import type { ClaimGroups, ClaimReport, ReportList } from '@/features/insurance/reports';
import { DRIVERS, MCS, at, day, fullName, midday, staffName, uid } from './world.ts';

const CLAIMS_MANAGER = staffName('claims');
const [NORTHWIND, BLUEBIRD, CEDAR] = MCS;

const policy = (n: number, mc: typeof MCS[number], kind: PolicyKind, insurer: string, expires: number, limit: number, deductible: number | null): Policy => ({
  id: uid(26, n), mcId: mc.id, mc: mc.name, kind, otherKind: null, insurer, policyNumber: `EX-${kind.slice(0, 2)}-${String(4000 + n)}`, effectiveOn: day(expires - 365), expiresOn: day(expires),
  limitAmount: limit, deductible, hasFile: n % 2 === 1, filePages: n % 2 === 1 ? 4 : null, archivedAt: null, version: 1, state: expires < 0 ? 'EXPIRED' : expires <= 30 ? 'EXPIRING' : 'OK' });
const POLICIES: Policy[] = [
  policy(1, NORTHWIND, 'AUTO_LIABILITY', 'Harborline Mutual', 200, 1_000_000, 2_500), policy(2, NORTHWIND, 'CARGO', 'Harborline Mutual', 200, 100_000, 1_000),
  policy(3, NORTHWIND, 'PHYSICAL_DAMAGE', 'Summit Fleet Insurance', 22, 150_000, 2_500), policy(4, BLUEBIRD, 'AUTO_LIABILITY', 'Summit Fleet Insurance', 310, 1_000_000, 2_500),
  policy(5, BLUEBIRD, 'CARGO', 'Prairie Cargo Underwriters', 310, 100_000, 1_000), policy(6, CEDAR, 'AUTO_LIABILITY', 'Harborline Mutual', 95, 1_000_000, 5_000),
];
export const policies = (): PolicyList => ({ storageEnabled: false, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })), items: POLICIES });

interface Claim { n: number; kind: ClaimKind; mc: typeof MCS[number]; driver: number; occurred: number; status: ClaimStatus; amount: number | null; description: string; location: string; broker: string | null;
  load: string | null; insurerNumber?: string; decision: ClaimRow['chargeDecision']; charge?: number; reason?: string; lastChange: number; paid?: [string, number][] }
const CLAIMS: Claim[] = [
  { n: 1, kind: 'CARGO', mc: NORTHWIND, driver: 1, occurred: -3, status: 'OPEN', amount: 4_850, description: 'Two pallets of tiles arrived cracked; the receiver noted it on the BOL.', location: 'Memphis, TN', broker: 'Riverbend Logistics', load: 'L-58213', decision: 'UNDECIDED', lastChange: -1 },
  { n: 2, kind: 'AUTO_LIABILITY', mc: NORTHWIND, driver: 3, occurred: -21, status: 'IN_SUIT', amount: 7_200, description: 'Backed into a parked car at a truck stop. No injuries.', location: 'Amarillo, TX', broker: null, load: null, insurerNumber: 'HM-778120', decision: 'CHARGE', charge: 2_500, lastChange: -6 },
  { n: 3, kind: 'OWN_EQUIPMENT', mc: BLUEBIRD, driver: 5, occurred: -48, status: 'OPEN', amount: 3_100, description: 'Trailer door hinge broken while loading.', location: 'Joliet, IL', broker: null, load: 'L-57001', decision: 'UNDECIDED', lastChange: -40 },
  { n: 4, kind: 'CARGO', mc: BLUEBIRD, driver: 5, occurred: -90, status: 'SETTLED', amount: 12_400, description: 'Reefer failed overnight; produce rejected at delivery.', location: 'Laredo, TX', broker: 'Sunline Freight', load: 'L-55120', insurerNumber: 'PC-20931', decision: 'CHARGE', charge: 1_000, lastChange: -30,
    paid: [['INSURANCE', 11_400], ['DRIVER', 400], ['COMPANY', 1_000]] },
  { n: 5, kind: 'CARGO', mc: NORTHWIND, driver: 2, occurred: -120, status: 'DISMISSED', amount: 900, description: 'Short one carton; found in the trailer after the claim.', location: 'Atlanta, GA', broker: 'Riverbend Logistics', load: 'L-53302', decision: 'NO_CHARGE', reason: 'Nothing was lost.', lastChange: -110 },
  { n: 6, kind: 'AUTO_LIABILITY', mc: CEDAR, driver: 9, occurred: -200, status: 'CLOSED', amount: 2_300, description: 'Mirror clipped a delivery van in a narrow street.', location: 'Denver, CO', broker: null, load: null, insurerNumber: 'HM-701455', decision: 'CHARGE', charge: 500, lastChange: -150,
    paid: [['INSURANCE', 1_800], ['DRIVER', 500]] },
];
function row(claim: Claim): ClaimRow {
  const driver = DRIVERS[claim.driver - 1], policyId = POLICIES.find(entry => entry.mcId === claim.mc.id && (claim.kind === 'CARGO' ? entry.kind === 'CARGO' : claim.kind === 'AUTO_LIABILITY' ? entry.kind === 'AUTO_LIABILITY' : entry.kind === 'PHYSICAL_DAMAGE'))?.id ?? null;
  return { id: uid(27, claim.n), number: claim.n, kind: claim.kind, mcId: claim.mc.id, mc: claim.mc.name, occurredOn: day(claim.occurred), location: claim.location, description: claim.description,
    driverName: fullName(driver), truckNumber: driver.truck, driverId: driver.id, unitId: null, dispatcherName: 'Sam Rivera', loadNumber: claim.load, broker: claim.broker, brokerContact: claim.broker ? 'claims@broker.example.test' : null,
    amountClaimed: claim.amount, policyId, insurerClaimNumber: claim.insurerNumber ?? null, adjuster: claim.insurerNumber ? 'Pat Adjuster' : null, status: claim.status, chargeDecision: claim.decision, chargeAmount: claim.charge ?? null, chargeReason: claim.reason ?? null,
    evidenceNotNeeded: [], source: claim.n === 1 ? 'TELEGRAM' : 'FORM', lastChangeAt: at(claim.lastChange), version: 3, stale: OPEN.includes(claim.status) && claim.lastChange <= -30,
    companyCost: (claim.paid ?? []).filter(([payer]) => payer === 'COMPANY').reduce((sum, [, amount]) => sum + amount, 0),
    // Section 56: key dates, the footage, the reserve, why the driver is charged, Safety's incident and a hold, on the claims that show them.
    receivedOn: claim.n === 1 ? day(-1) : claim.n === 2 ? day(-18) : null, insurerNotifiedOn: claim.n === 2 ? day(-20) : null, insurerNotifiedHow: claim.n === 2 ? 'By phone' : null,
    respondBy: claim.n === 1 ? day(13) : claim.n === 2 ? day(2) : null, respondWhat: claim.n === 1 ? 'Acknowledge the claim in writing' : claim.n === 2 ? 'Answer to the suit, per the attorney' : null,
    nextRespondBy: claim.n === 1 ? day(119) : null, nextRespondWhat: claim.n === 1 ? 'Pay or decline the claim' : null,
    footageSavedAt: claim.n === 2 ? at(-21) : null, footageNote: claim.n === 2 ? 'Samsara event, the day of the accident' : null, footageDue: claim.n === 3, dueOn: claim.n === 1 ? day(13) : claim.n === 2 ? day(2) : claim.n === 3 ? day(-47) : null,
    reserveAmount: claim.n === 2 ? 18_000 : null, reserveOn: claim.n === 2 ? day(-9) : null, reserveSource: claim.n === 2 ? 'Adjuster’s email' : null,
    chargeBasis: claim.decision === 'CHARGE' ? (claim.n === 2 ? 'PREVENTABLE' : 'LEASE') : null, chargeBasisDetail: claim.decision === 'CHARGE' && claim.n !== 2 ? 'Clause 7.2' : null,
    driverToldOn: claim.decision === 'CHARGE' && claim.n !== 6 ? day(claim.lastChange) : null, driverToldHow: claim.decision === 'CHARGE' && claim.n !== 6 ? 'IN_PERSON' : null,
    disputed: claim.n === 2 && claim.decision === 'CHARGE', disputeNote: claim.n === 2 && claim.decision === 'CHARGE' ? 'Says the car pulled out behind him.' : null,
    incidentId: claim.n === 2 ? uid(30, 2) : null, incidentAskedAt: claim.n === 3 ? at(-45) : null, holdAt: claim.n === 2 ? at(-5) : null, holdReason: claim.n === 2 ? 'Suit filed by the other driver.' : null,
    evidenceVersion: ['OPEN', 'IN_SUIT'].includes(claim.status) ? 2 : 1 };
}
const OPEN: string[] = ['OPEN', 'FILED', 'IN_SUIT', 'RECOVERING', 'REOPENED'];
const V2: Record<ClaimKind, string[]> = { CARGO: [...['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE'], 'SEAL_NUMBERS', 'REEFER_DOWNLOAD'], AUTO_LIABILITY: ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT', 'STATEMENT', 'FOOTAGE', 'TOW_BILL', 'OTHER_ESTIMATE'],
  OWN_EQUIPMENT: ['PHOTOS', 'REPAIR_QUOTE', 'STATEMENT', 'FOOTAGE', 'FINAL_INVOICE', 'TOW_BILL'] };
const V1: Record<ClaimKind, string[]> = { CARGO: ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE'], AUTO_LIABILITY: ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT'], OWN_EQUIPMENT: ['PHOTOS', 'REPAIR_QUOTE'] };
/** GET claims?status=&search= */
export function claims(query: URLSearchParams): ClaimList {
  const rows = CLAIMS.map(row), status = query.get('status') ?? 'ACTIVE', search = (query.get('search') ?? '').trim().toLowerCase();
  const dueBy = day(14), due = (item: ClaimRow) => !!item.dueOn && item.dueOn <= dueBy;
  const counts: Record<string, number> = { STALE: rows.filter(item => item.stale).length, DUE: rows.filter(due).length };
  for (const item of rows) counts[item.status] = (counts[item.status] ?? 0) + 1;
  counts.ALL = rows.length;
  const items = rows.filter(item => status === 'ALL' || (status === 'ACTIVE' ? OPEN.includes(item.status) : status === 'STALE' ? item.stale : status === 'DUE' ? due(item) : item.status === status))
    .filter(item => !search || [item.driverName ?? '', item.truckNumber ?? '', item.broker ?? '', item.loadNumber ?? '', `C-${String(item.number).padStart(4, '0')}`].some(value => value.toLowerCase().includes(search)));
  if (status === 'DUE') items.sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? ''));
  return { items, counts, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })), staleDays: 30, dueDays: 14 };
}
/** GET claims/:id */
export function claim(id: string): ClaimDetail | null {
  const found = CLAIMS.find(entry => uid(27, entry.n) === id);
  if (!found) return null;
  const base = row(found), driver = DRIVERS[found.driver - 1];
  const evidence = base.evidenceVersion === 1 ? V1[found.kind] : V2[found.kind];
  return { storageEnabled: true, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })),
    claim: { ...base, numberLabel: `C-${String(found.n).padStart(4, '0')}`, createdByName: CLAIMS_MANAGER, linkedDriver: fullName(driver), linkedUnit: null, linkedDriverStatus: 'CLEARED',
      footageSavedBy: found.n === 2 ? CLAIMS_MANAGER : null, holdBy: found.n === 2 ? CLAIMS_MANAGER : null },
    // Section 56.
    correspondence: found.n === 2 ? [
      { id: `${id}-k1`, direction: 'RECEIVED' as const, on: day(-5), party: 'ATTORNEY', what: 'COURT', amount: null, note: null, fileId: null, fileName: null, createdAt: at(-5), by: CLAIMS_MANAGER },
      { id: `${id}-k2`, direction: 'SENT' as const, on: day(-16), party: 'OTHER_INSURER', what: 'ACKNOWLEDGEMENT', amount: null, note: null, fileId: null, fileName: null, createdAt: at(-16), by: CLAIMS_MANAGER },
      { id: `${id}-k3`, direction: 'RECEIVED' as const, on: day(-18), party: 'OTHER_INSURER', what: 'FORMAL_CLAIM', amount: 7_200, note: null, fileId: null, fileName: null, createdAt: at(-18), by: CLAIMS_MANAGER }] : [],
    incident: found.n === 2 ? { id: uid(30, 2), kind: 'ACCIDENT', occurredOn: day(-21), state: 'TX', summary: 'Backed into a parked car at a truck stop', preventable: 'YES' } : null,
    policyInForce: true,
    payments: (found.paid ?? []).map(([payer, amount], index) => ({ id: `${id}-p${index}`, payer, amount, paidOn: day(found.lastChange), note: null, createdAt: at(found.lastChange), by: CLAIMS_MANAGER })),
    files: [{ id: uid(28, found.n * 10 + 1), item: 'PHOTOS', contentType: 'image/jpeg', name: null, pageCount: null, source: found.n === 1 ? 'TELEGRAM' : 'UPLOAD', createdAt: at(found.occurred + 1), by: found.n === 1 ? null : CLAIMS_MANAGER },
      { id: uid(28, found.n * 10 + 2), item: 'PHOTOS', contentType: 'image/jpeg', name: null, pageCount: null, source: found.n === 1 ? 'TELEGRAM' : 'UPLOAD', createdAt: at(found.occurred + 1), by: found.n === 1 ? null : CLAIMS_MANAGER },
      // Section 72: a video added from the page, and a rate confirmation, on the second claim.
      ...(found.n === 2 ? [{ id: uid(28, found.n * 10 + 3), item: 'PHOTOS', contentType: 'video/mp4', name: 'Unloading at the dock', pageCount: null, source: 'UPLOAD', createdAt: at(found.occurred + 2), by: CLAIMS_MANAGER, durationSeconds: 84, byteSize: 184 * 1024 * 1024 },
        { id: uid(28, found.n * 10 + 4), item: 'RATE_CONFIRMATION', contentType: 'application/pdf', name: 'Rate con, load 448172', pageCount: 2, source: 'UPLOAD', createdAt: at(found.occurred + 2), by: CLAIMS_MANAGER }] : [])],
    events: [{ id: `${id}-e1`, event: 'CREATED', note: null, metadata: { fromReport: found.n === 1 }, createdAt: at(found.occurred + 1), by: CLAIMS_MANAGER },
      ...(found.insurerNumber ? [{ id: `${id}-e2`, event: 'STATUS_CHANGED', note: null, metadata: { from: 'OPEN', to: 'FILED' }, createdAt: at(found.occurred + 4), by: CLAIMS_MANAGER }] : []),
      { id: `${id}-e3`, event: 'NOTE', note: 'Called the broker; they’ll send the formal claim this week.', metadata: {}, createdAt: at(found.lastChange), by: CLAIMS_MANAGER }].reverse(),
    policies: POLICIES.filter(entry => entry.mcId === found.mc.id).map(entry => ({ id: entry.id, kind: entry.kind, otherKind: null, insurer: entry.insurer, policyNumber: entry.policyNumber, deductible: entry.deductible, effectiveOn: entry.effectiveOn, expiresOn: entry.expiresOn, mcId: entry.mcId })),
    suggestions: { drivers: [], units: [] },
    videoUpload: { maxBytes: 250 * 1024 * 1024, maxVideos: 10, added: found.n === 2 ? 1 : 0 },
    evidence: evidence.map((item, index) => ({ item, state: item === 'PHOTOS' || (item === 'FOOTAGE' && !!base.footageSavedAt) ? 'HAVE' as const : index === 1 && found.status !== 'OPEN' ? 'HAVE' as const : 'NEEDED' as const, files: item === 'PHOTOS' ? 2 : 0 })) };
}
/** GET claims/charges: each claim's driver charge decision, with this year's total. */
export function charges(): ChargeList {
  const items = CLAIMS.map(entry => { const base = row(entry), deductible = POLICIES.find(item => item.id === base.policyId)?.deductible ?? null;
    return { id: base.id, number: base.number, kind: base.kind, mc: base.mc, occurredOn: base.occurredOn, driverName: base.driverName, truckNumber: base.truckNumber, linkedDriver: base.driverName,
      chargeBasis: base.chargeBasis, chargeBasisDetail: base.chargeBasisDetail, driverToldOn: base.driverToldOn, driverToldHow: base.driverToldHow, disputed: base.disputed, disputeNote: base.disputeNote,
      chargeDecision: base.chargeDecision, chargeAmount: base.chargeAmount, chargeReason: base.chargeReason, status: base.status, driverPaid: (entry.paid ?? []).filter(([payer]) => payer === 'DRIVER').reduce((sum, [, amount]) => sum + amount, 0), deductible }; });
  const charged = items.filter(item => item.chargeDecision === 'CHARGE');
  return { items, year: day(0).slice(0, 4), chargedThisYear: charged.reduce((sum, item) => sum + (item.chargeAmount ?? 0), 0), chargedCount: charged.length, undecided: items.filter(item => item.chargeDecision === 'UNDECIDED').length,
    notTold: charged.filter(item => !item.driverToldOn).length, disputed: charged.filter(item => item.disputed).length };
}
/** GET claims/:id/incidents (section 56): Safety's accidents near the claim's day. */
export function claimIncidents(id: string) {
  const found = CLAIMS.find(entry => uid(27, entry.n) === id);
  return { items: found?.n === 2 ? [{ id: uid(30, 2), kind: 'ACCIDENT', occurredOn: day(-21), state: 'TX', summary: 'Backed into a parked car at a truck stop', preventable: 'YES' }] : [], canAsk: found?.n === 3 ? false : !!found && found.n !== 2 };
}
/** GET claims/duplicates (section 56): a possible duplicate by driver, truck or load. */
export function duplicates(query: URLSearchParams) {
  const driver = (query.get('driverName') ?? '').trim().toLowerCase(), truck = (query.get('truckNumber') ?? '').trim().toLowerCase(), load = (query.get('loadNumber') ?? '').trim().toLowerCase();
  const items = CLAIMS.map(row).filter(item => (load && item.loadNumber?.toLowerCase() === load) || (driver && item.driverName?.toLowerCase() === driver) || (truck && item.truckNumber?.toLowerCase() === truck))
    .slice(0, 5).map(item => ({ id: item.id, number: item.number, numberLabel: `C-${String(item.number).padStart(4, '0')}`, kind: item.kind, status: item.status, occurredOn: item.occurredOn, driverName: item.driverName, truckNumber: item.truckNumber, loadNumber: item.loadNumber, sameLoad: !!load && item.loadNumber?.toLowerCase() === load }));
  return { items };
}
/** GET reports/insurance/loss-run (section 56): one MC's policy year, from the claims above. */
export function lossRun(query: URLSearchParams) {
  const mc = MCS.find(item => item.id === query.get('mcId')) ?? NORTHWIND;
  const periods = [...new Map(POLICIES.filter(item => item.mcId === mc.id).map(item => [item.effectiveOn, { from: item.effectiveOn, to: item.expiresOn }])).values()].sort((a, b) => b.from.localeCompare(a.from));
  const period = periods.find(item => item.from === query.get('from')) ?? periods[0] ?? null, kind = query.get('kind');
  const items = CLAIMS.filter(entry => entry.mc.id === mc.id && (!kind || entry.kind === kind)).map(entry => { const base = row(entry), open = OPEN.includes(base.status);
    return { id: base.id, number: `C-${String(base.number).padStart(4, '0')}`, kind: base.kind, occurredOn: base.occurredOn, status: base.status, open, reserve: open ? base.reserveAmount ?? null : null,
      paid: Object.fromEntries(['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'].map(payer => [payer, (entry.paid ?? []).filter(([who]) => who === payer).reduce((sum, [, amount]) => sum + amount, 0)])) }; });
  const sum = (pick: (item: typeof items[number]) => number) => items.reduce((total, item) => total + pick(item), 0);
  return { mcs: MCS.map(item => ({ id: item.id, name: item.name })), mcId: mc.id, periods, period, kind, items,
    totals: { claims: items.length, open: items.filter(item => item.open).length, closed: items.filter(item => !item.open).length,
      paid: Object.fromEntries(['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'].map(payer => [payer, sum(item => item.paid[payer])])), openReserves: sum(item => item.reserve ?? 0) } };
}

const KINDS: McDocumentKind[] = ['MC_CERTIFICATE', 'W9', 'COI', 'NOA'];
function slots(mc: typeof MCS[number], index: number): McDocumentSlot[] {
  return KINDS.map(kind => {
    const missing = index === 2 && kind === 'NOA', expires = kind === 'COI' ? [200, 18, -4][index] : null;
    const state: DocumentState = missing ? 'MISSING' : expires === null ? 'OK' : expires < 0 ? 'EXPIRED' : expires <= 30 ? 'EXPIRING' : 'OK';
    return { kind, state, current: missing ? null : { id: uid(29, index * 10 + KINDS.indexOf(kind)), kind, expiresOn: expires === null ? null : day(expires), insurer: kind === 'COI' ? 'Harborline Mutual' : null,
      factoringCompany: kind === 'NOA' ? 'Keystone Factoring' : null, pageCount: kind === 'COI' ? 2 : 1, createdAt: at(-60 - index * 30), replacedAt: null, uploadedBy: CLAIMS_MANAGER }, earlier: [] };
  });
}
export const companyDocs = (): CompanyDocsList => ({ canChange: true, storageEnabled: false, expiringDays: 30,
  items: MCS.map((mc, index) => ({ id: mc.id, name: mc.name, mcNumber: mc.number, accountsOnly: false, documents: slots(mc, index) })) });
export function mcDocuments(mcId: string): McDocumentsDetail | null {
  const index = MCS.findIndex(mc => mc.id === mcId);
  if (index < 0) return null;
  const mc = MCS[index];
  return { mc: { id: mc.id, name: mc.name, mcNumber: mc.number, dotNumber: mc.dot, accountsOnly: false, archivedAt: null }, canChange: true, storageEnabled: false, documents: slots(mc, index),
    history: [{ id: `${mc.id}-h1`, event: 'UPLOADED', metadata: { kind: 'COI' }, createdAt: at(-60 - index * 30), by: CLAIMS_MANAGER, role: 'INSURANCE_CLAIMS_MANAGER' },
      { id: `${mc.id}-h2`, event: 'PACKET_DOWNLOADED', metadata: {}, createdAt: at(-5), by: staffName('manager'), role: 'DISPATCHER_MANAGER' }].reverse() };
}

const report = (n: number, how: ClaimReport['how'], status: ClaimReport['status'], driver: number, hours: number, texts: string[], extra: Partial<ClaimReport> = {}): ClaimReport => {
  const person = DRIVERS[driver - 1];
  return { id: uid(30, n), number: n, numberLabel: `R-${String(n).padStart(4, '0')}`, how, possible: how === 'KEYWORD', status, claimId: status === 'CLAIMED' ? uid(27, 1) : null, claimNumber: status === 'CLAIMED' ? 1 : null,
    reason: status === 'NOT_A_CLAIM' ? 'Just a scratch the driver wanted on record.' : null, senderName: fullName(person), senderUsername: null, senderStaff: null, driverName: fullName(person), truckNumber: person.truck,
    groupTitle: `Truck ${person.truck} · ${fullName(person)}`, groupPurpose: 'DRIVER', mc: 'Northwind Freight', createdAt: at(0, -hours), lastMessageAt: at(0, -hours + 1), version: 2,
    decidedBy: status === 'WAITING' ? null : CLAIMS_MANAGER, decidedAt: status === 'WAITING' ? null : at(0, -hours + 2),
    messages: texts.map((text, index) => ({ id: `${n}-m${index}`, text, senderName: fullName(person), sentAt: at(0, -hours + index * 0.2) })), photos: [uid(31, n * 10 + 1), uid(31, n * 10 + 2)], pdfs: [], videos: [], looksLike: null, ...extra };
};
/** What found a possible claim, and Claude's answer about it (section 61), with the masked text it read. */
const claudeRead = (keyword: string, word: string, answer: Partial<ClaimReport>, sent: string): Partial<ClaimReport> => ({ foundKeyword: keyword, foundWord: word, aiVerdict: null, aiKind: null, aiSure: null,
  aiSummary: null, aiLanguage: null, aiFallback: null, aiSentText: sent, aiAskedAt: at(0, -2), aiAt: answer.aiFallback ? null : at(0, -2), ...answer });
const REPORTS: ClaimReport[] = [
  // Section 80: a report in Russian that Co-driver fills a new claim from (our truck backed into a pole; the load number in the message).
  report(37, 'COMMAND', 'WAITING', 2, 0.5, [], { kind: null, language: 'ru', messages: [
    { id: '37-m0', text: '/claim Задел столб задом на заправке Love’s в Амарилло, разбил фонарь трейлера. Груз 447655 в порядке.', senderName: fullName(DRIVERS[1]), sentAt: at(0, -0.5), english: 'Backed into a pole at the Love’s fuel stop in Amarillo, broke the trailer light. Load 447655 is fine.', englishSent: '/claim Задел столб задом на заправке Love’s в Амарилло, разбил фонарь трейлера. Груз [number] в порядке.' }] }),
  // Section 66: a driver who writes Russian; the bot answered in Russian and Claude's English is under each message.
  report(36, 'COMMAND', 'WAITING', 4, 1, [], { kind: 'CARGO', kindBy: 'Arman Seitov', language: 'ru', messages: [
    { id: '36-m0', text: 'груз повредили на выгрузке, 2 паллеты раздавлены', senderName: 'Arman Seitov', sentAt: at(0, -1), english: 'Cargo damaged at unloading, 2 pallets crushed.', englishSent: 'груз повредили на выгрузке, 2 паллеты раздавлены' },
    { id: '36-m1', text: 'вот BOL, получатель написал damaged', senderName: 'Arman Seitov', sentAt: at(0, -0.8), english: 'Here is the BOL, the receiver wrote “damaged”.', englishSent: 'вот BOL, получатель написал damaged' },
    { id: '36-m2', text: 'Seal number is on the second photo', senderName: 'Riley Santos', sentAt: at(0, -0.6) }] }),
  report(31, 'COMMAND', 'WAITING', 2, 3, ['/claim Rear bumper hit by a forklift at the dock in Dallas.', 'Photos attached. Receiver signed the damage note.'], { kind: 'OWN_EQUIPMENT', kindBy: 'Dana Whitfield' }),
  report(32, 'KEYWORD', 'WAITING', 6, 20, ['The pallet shifted, some boxes look damaged, should I refuse?'], claudeRead('damage*', 'damaged', { aiVerdict: 'UNSURE', aiKind: 'CARGO', aiSure: 'LOW', aiLanguage: 'English',
    aiSummary: 'The load shifted and some boxes may be damaged; the driver asks whether to refuse it.' }, 'The pallet shifted, some boxes look damaged, should I refuse?')),
  // Sections 60 and 61: possible claims with what found them and what Claude answered (one it thinks isn't a claim, one it couldn't answer).
  report(33, 'KEYWORD', 'WAITING', 4, 2, ['Попал в аварию на трассе, легковушка въехала в прицеп. Позвони 555-0142'], claudeRead('авари*', 'аварию', { aiVerdict: 'CLAIM', aiKind: 'AUTO_LIABILITY', aiSure: 'HIGH', aiLanguage: 'Russian',
    aiSummary: 'Was in an accident on the highway; a car hit the trailer. Call [number].' }, 'Попал в аварию на трассе, легковушка въехала в прицеп. Позвони [number]')),
  report(34, 'KEYWORD', 'WAITING', 7, 26, ['damaged pallet at the dock'], claudeRead('damage*', 'damaged', { aiFallback: 'TIMEOUT' }, 'damaged pallet at the dock')),
  report(35, 'KEYWORD', 'WAITING', 1, 30, ['No damage, delivered clean'], claudeRead('damage*', 'damage', { aiVerdict: 'NOT', aiKind: null, aiSure: 'MEDIUM', aiLanguage: 'English',
    aiSummary: 'The driver says there was no damage and the load was delivered.' }, 'No damage, delivered clean')),
  report(30, 'HASHTAG', 'CLAIMED', 1, 80, ['#claim cracked tiles on two pallets, receiver wrote it on the BOL.']),
  report(29, 'COMMAND', 'NOT_A_CLAIM', 3, 150, ['/claim small scratch on the door, just for the record.']),
];
export function reports(tab: string): ReportList {
  const waiting = REPORTS.filter(item => item.status === 'WAITING' && !item.possible), possible = REPORTS.filter(item => item.status === 'WAITING' && item.possible).sort((a, b) => Number(a.aiVerdict === 'NOT') - Number(b.aiVerdict === 'NOT')), done = REPORTS.filter(item => item.status !== 'WAITING');
  return { counts: { waiting: waiting.length, possible: possible.length, done: done.length }, telegramEnabled: true,
    items: tab === 'POSSIBLE' ? possible : tab === 'DONE' ? done : waiting };
}
/** A report someone took, or marked Not a claim here, starts nothing: the API's 409. One marked Not a claim in its group still can. */
export const reportHandled = (id: string) => REPORTS.some(item => item.id === id && (item.status === 'CLAIMED' || (item.status === 'NOT_A_CLAIM' && !!item.decidedBy)));
export const reportStart = (id: string) => { const found = REPORTS.find(item => item.id === id); return found ? { reportId: found.id, driverName: found.driverName, truckNumber: found.truckNumber, mcId: NORTHWIND.id, description: found.messages[0]?.text?.replace(/^\/claim\s*/, '') ?? '', kind: found.kind ?? null } : null; };
export const claimGroups = (): ClaimGroups => ({ telegramEnabled: true, botUsername: 'ugem_demo_bot', mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })),
  claude: { on: true, connected: true, askOnlyClaims: true, translateOn: true },
  settings: { keywords: ['damage*', 'accident', 'cracked', 'refuse', 'авари*', 'дтп'], keywordsOn: true, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>', version: 2,
    // Section 53's helper and section 66's words in Russian and Kyrgyz (a Kyrgyz list drafted by Claude, not checked yet).
    askKeyword: true, askKind: true, askFollowUp: true, showStatus: true, pinOn: true, accidentSteps: 'If anyone is hurt, call 911 first. Stay at the scene. Don’t argue about who was at fault. Call your dispatcher.',
    pinText: '📸 Damage, accident or a claim?\nWrite /claim and what happened, with photos in the same message. The bot answers with a report number like R-0012.\nTo add more later, reply to the bot’s message.\nNothing else in this chat is saved.',
    photoLists: { CARGO: ['The damage, close up and from further away', 'The BOL with the receiver’s notes', 'The seal and its number'], AUTO_LIABILITY: ['Every vehicle, from all sides', 'License plates'], OWN_EQUIPMENT: [] },
    languageWords: { ru: { pinText: '📸 Повреждение, авария или страховой случай?\nНапишите /claim и что случилось, с фото в том же сообщении.', photoLists: { CARGO: ['Повреждение крупно и издалека', 'BOL с отметками получателя', 'Пломба и её номер'] } },
      ky: { photoLists: { CARGO: ['Зыян, жакындан жана алыстан', 'Алуучунун белгилери бар BOL', 'Пломба жана анын номери'] }, unchecked: ['CARGO'] } }, kyrgyzChecked: false },
  chats: [...DRIVERS.filter(driver => driver.truck).slice(0, 6).map((driver, index) => ({ id: uid(32, index + 1), title: `Truck ${driver.truck} · ${fullName(driver)}`, enabled: true, purpose: 'DRIVER' as const, driverName: fullName(driver), truckNumber: driver.truck,
    mcId: NORTHWIND.id, mc: NORTHWIND.name, autoEnabled: true, confirmedAt: index === 5 ? null : midday(-30 + index), addedAt: midday(-40 + index), leftAt: null, version: 1, reports: REPORTS.filter(item => item.driverName === fullName(driver)).length, pinState: 'PINNED' as const,
    // Section 65: the first group came back yesterday and continues the earlier one with its name.
    ...(index === 0 ? { continuedAt: midday(-1), earlierLeftAt: midday(-2) } : index === 1 ? { looksLikeLeftAt: midday(-3) } : {}),
    // Section 66: the language learned from each driver (one not known yet).
    language: (['ru', 'ky', 'en', 'ru', null, 'ru'] as const)[index], languageAt: index === 4 ? null : midday(-7 + index) })),
    ...LEFT_GROUPS()] });
/** Section 65: groups the bot left, folded at the end of Groups and keywords. Fictional. */
const LEFT_GROUPS = (): ClaimGroups['chats'] => [
  { id: uid(32, 41), title: 'Truck 61 · Kai Lund', enabled: true, purpose: 'DRIVER', driverName: 'Kai Lund', truckNumber: '61', mcId: NORTHWIND.id, mc: NORTHWIND.name, autoEnabled: true,
    confirmedAt: midday(-60), addedAt: midday(-70), leftAt: midday(-9), version: 3, reports: 2, pinState: null },
  { id: uid(32, 42), title: 'Weekend chat', enabled: false, purpose: 'OTHER', driverName: null, truckNumber: null, mcId: null, mc: null, autoEnabled: false,
    confirmedAt: null, addedAt: midday(-90), leftAt: midday(-37), version: 1, reports: 0, pinState: null },
];
/** For the sidebar: reports waiting, claims with no change in 30 days, and expiring or expired COIs and policies. */
export const insuranceCounts = () => ({ claims: CLAIMS.map(row).filter(item => item.stale).length, claimreports: REPORTS.filter(item => item.status === 'WAITING').length,
  companydocs: companyDocs().items.flatMap(item => item.documents).filter(slot => slot.kind === 'COI' && (slot.state === 'EXPIRED' || slot.state === 'EXPIRING')).length,
  policies: POLICIES.filter(entry => entry.state !== 'OK').length });
export const importOptions = () => ({ mcs: MCS.map(mc => ({ id: mc.id, name: mc.name, archived: false })) });

/** Admin › Settings › Claude (section 61): on, with this month's use. */
export const claudeSettings = (): ClaudeSettings => ({ on: true, askOnlyClaims: true, monthlyLimit: 2000, version: 3, used: 143, fellBack: 2, ignored: 19, connected: true, model: 'Claude Opus 5.5', costPerMessage: 0.005,
  translate: { on: true, limit: 3000, version: 1, translated: 1286, drafted: 4, costPerTranslation: 0.002, costPerDraft: 0.01 },
  // Section 68 and section 76: IT guide drafts under the IT and admin limit.
  itAdmin: { guidesOn: true, limit: 200, version: 2, guidesDrafted: 6, costPerGuide: 0.03, planOn: true, draftsOn: true, plansWritten: 4, notesDrafted: 9, costPerPlan: 0.02, costPerNote: 0.01 },
  // Section 76 slice 2: Co-driver on, with this month's questions, failures and Useful marks.
  coDriver: { on: true, images: true, limit: 300, daily: 40, version: 2, used: 112, failed: 3, useful: 61, notUseful: 9, costPerQuestion: 0.05, cost: 4.87, results: true, effort: 'LOW', thinking: true, replies: true, repliesDrafted: 7 },
  // Section 80: Co-driver for claims, with its own limits.
  claimsCoDriver: { on: true, limit: 400, daily: 60, version: 2, used: 86, failed: 2, useful: 51, notUseful: 6, costPerQuestion: 0.05, cost: 5.12 },
  // Section 81 slice 6: Co-driver for staff, on with the five checked guides for staff.
  staffCoDriver: { on: true, limit: 200, daily: 10, version: 1, checkedGuides: 5, needed: 5, used: 23, failed: 0, useful: 14, notUseful: 2, costPerQuestion: 0.02, cost: 0.41 } });
/** Section 80: the claims Co-driver's panel; on New claim from a report, that report's chip. */
export function claimsCoDriverPanel(reportId: string | null, role: string, claimId: string | null = null) {
  const found = reportId ? REPORTS.find(item => item.id === reportId) : undefined;
  // Slice 2: the claim on the page; C-0002 is in suit and on hold, so Co-driver doesn't read it.
  const onPage = claimId ? CLAIMS.find(entry => uid(27, entry.n) === claimId) : undefined;
  return { connected: true, usedToday: 3, daily: 60, monthFull: false, monthLimit: 400, perConversation: 10, canSettings: role === 'SYSTEM_ADMIN',
    report: found ? { id: found.id, number: found.numberLabel, status: found.status, claimId: found.claimId, claimNumber: found.claimNumber ? `C-${String(found.claimNumber).padStart(4, '0')}` : null, hasWords: found.messages.some(message => !!message.text?.trim()) } : null,
    claim: onPage ? { id: uid(27, onPage.n), number: `C-${String(onPage.n).padStart(4, '0')}`, kind: onPage.kind, status: onPage.status, held: onPage.n === 2 || onPage.status === 'IN_SUIT', inSuit: onPage.status === 'IN_SUIT', version: 3, open: OPEN.includes(onPage.status) } : null };
}
/** Section 80: fixed fictional answers (the demo never calls Claude). R-0037 fills in every field Co-driver may fill. */
export function claimsCoDriverAnswer(body: Record<string, unknown>, role: string) {
  const found = typeof body.reportId === 'string' ? REPORTS.find(item => item.id === body.reportId) : undefined;
  const base = { useId: uid(60, 1), outcome: 'ANSWERED', usedToday: 4, daily: 60, ...(role === 'SYSTEM_ADMIN' ? { cost: 0.04 } : {}) };
  if (found && found.status !== 'WAITING') return { refused: true as const };
  if (found?.number === 37) return { ...base,
    answer: { answer: 'Our truck, backing into a fixed object; no other party was mentioned. Ready for you to check.', steps: ['Ask the driver for photos of the pole and the light, if the 4 photos don’t show them.', 'Note whether the trailer is still safe to drive.'] },
    fill: [{ field: 'kind', value: 'OWN_EQUIPMENT' }, { field: 'location', value: 'Love’s fuel stop, Amarillo TX' },
      { field: 'description', value: 'Backed into a pole at a fuel stop; the trailer’s rear light is broken. Cargo not damaged.' },
      { field: 'loadNumber', value: '447655', from: 'From “…Амарилло, разбил фонарь трейлера. Груз 447655 в порядке.”, 7:05 AM' }],
    sent: ['Report R-0037 from a truck’s Telegram group, started Dec 17, 7:05 AM (US Eastern).', 'Kind chosen in the group: not chosen.', 'The manager is on New claim, started from this report. Its messages, oldest first:',
      '- the driver (or someone the bot doesn’t know) (7:05 AM) [4 photos; never sent]: /claim Задел столб задом на заправке Love’s в Амарилло, разбил фонарь трейлера. Груз [number 1] в порядке.', '', 'Question: Fill in the form from R-0037'].join('\n'),
    read: ['R-0037’s 1 message, masked'] };
  // Slice 2: on a claim (C-0001, cargo): where it stands, or Fill in details with what each field had.
  const onClaim = typeof body.claimId === 'string' ? CLAIMS.find(entry => uid(27, entry.n) === body.claimId) : undefined;
  if (onClaim && (onClaim.n === 2 || onClaim.status === 'IN_SUIT')) return { refused: true as const, reason: 'ON_HOLD' as const };
  if (onClaim) {
    const label = `C-${String(onClaim.n).padStart(4, '0')}`, details = /fill|detail/i.test(String(body.question ?? ''));
    return { ...base, claim: { id: uid(27, onClaim.n), number: label, version: 3 },
      answer: details ? { answer: 'The driver’s messages say more than the claim does. Ready for you to check in Edit details.', steps: [] }
        : { answer: `${label} is open. The broker’s formal claim isn’t recorded yet, so the 49 CFR 370 dates can’t be counted. It can’t be filed with the insurer yet.`, steps: ['Ask the broker for the formal claim and record the day it came in Key dates.', 'Ask the driver for the BOL with the receiver’s note.', 'Call the insurer for a claim number and an adjuster.'] },
      fill: details ? [{ field: 'description', value: 'Two pallets of tiles arrived cracked; the receiver wrote the damage on the BOL and refused them.', was: onClaim.description },
        { field: 'location', value: 'Receiver’s dock, Memphis TN', was: onClaim.location }] : [],
      sent: [`Claim ${label}: ${onClaim.kind.toLowerCase().replace(/_/g, ' ')} · status ${onClaim.status.toLowerCase()}.`, `Where: ${onClaim.location}`, 'Parties: driver [name 1] · broker Riverbend Logistics · load [code 1]', `Amounts (USD): claimed ${onClaim.amount}`, '', `Question: ${String(body.question ?? '')}`].join('\n'),
      read: [`${label}’s fields, names as placeholders`] };
  }
  if (found) return { ...base, answer: { answer: `${found.numberLabel} reads as ${found.kind === 'CARGO' ? 'a cargo claim' : 'a claim'}. Check what happened against the photos before you start it.`, steps: [] },
    fill: [...(found.kind ? [{ field: 'kind', value: found.kind }] : []), { field: 'description', value: found.messages.map(message => message.english ?? message.text ?? '').join(' ').replace(/^\/claim\s*/, '').trim().slice(0, 300) }],
    sent: [`Report ${found.numberLabel} from a truck’s Telegram group.`, 'Its messages, masked.', '', `Question: ${String(body.question ?? '')}`].join('\n'), read: [`${found.numberLabel}’s ${found.messages.length} messages, masked`] };
  return { ...base, answer: { answer: 'For a cargo claim, a broker’s formal claim must be acknowledged in writing within 30 days of receiving it, and paid, declined or answered with an offer within 120 days (49 CFR 370). Key dates on the claim counts both for you.', steps: ['Open the claim and set the received date in Key dates.', 'Ask the broker for the cargo invoice if it isn’t on file.'] },
    fill: [], sent: `Question: ${String(body.question ?? '')}`, read: ['your question'] };
}
/** POST claim-reports/keywords/try: the keywords as the API reads them (* finds every ending), and a made-up answer from Claude. */
export function tryKeywords(body: Record<string, unknown>): TryAnswer {
  const text = typeof body.text === 'string' ? body.text : '', keywords = Array.isArray(body.keywords) ? body.keywords.filter((word): word is string => typeof word === 'string') : [];
  if (/^\s*\/claim/i.test(text) || /#claim/i.test(text)) return { outcome: 'REPORT', keyword: null, word: null, claude: null };
  const words: string[] = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const keyword of keywords) {
    const wanted = keyword.toLowerCase(), prefix = wanted.endsWith('*') ? wanted.slice(0, -1) : null;
    const word = words.find(item => prefix ? item.startsWith(prefix) : item === wanted);
    if (word) return { outcome: 'POSSIBLE', keyword, word, claude: words.includes('no') || words.includes('без') ? { verdict: 'NOT', kind: null, sure: 'MEDIUM', summary: 'Says there was no damage.', language: 'Demo' }
      : { verdict: 'CLAIM', kind: 'CARGO', sure: 'MEDIUM', summary: 'Something was damaged (a made-up answer: the demo doesn’t ask Claude).', language: 'Demo' } };
  }
  return { outcome: 'NONE', keyword: null, word: null, claude: null };
}

/** GET claude-settings/results?period= (section 64): made-up counts for the month asked, or three months' worth for last3. */
export function claudeResults(period: string | null): ClaudeResults {
  const last3 = period === 'last3', scale = (value: number) => last3 ? value * 3 - 2 : value;
  const matrix = { claimClaim: scale(41), claimNot: scale(6), notClaim: 2, notNot: scale(65), unsureClaim: 2, unsureNot: 1 };
  const decided = Object.values(matrix).reduce((sum, value) => sum + value, 0), agreed = matrix.claimClaim + matrix.notNot;
  const thisMonth = day().slice(0, 7);
  return { period: period && /^(\d{4}-\d{2}|last3)$/.test(period) ? period : thisMonth, matrix, decided, agreed, missed: matrix.notClaim, notAsked: matrix.notNot + matrix.notClaim + matrix.unsureClaim + matrix.unsureNot,
    ignored: scale(19), waiting: 3, keywordsDecided: scale(11), asked: scale(143), cost: scale(143) * 0.005,
    missedList: [
      { id: uid(36, 1), text: 'Сегодня без повреждений снаружи, внутри 2 коробки мокрые', sure: 'MEDIUM', claimId: uid(27, 1), claimNumber: 1, claimKind: 'CARGO' },
      { id: uid(36, 2), text: 'Жолдо бир аз кырсык болду, баары жакшы', sure: 'LOW', claimId: uid(27, 2), claimNumber: 2, claimKind: 'AUTO_LIABILITY' },
      ...(last3 ? [{ id: uid(36, 3), text: 'Small dent on the trailer door, will send photos at [number]', sure: 'MEDIUM' as const, claimId: null, claimNumber: null, claimKind: null, reportNumber: 41, reportStatus: 'WAITING' }] : []),
    ] };
}
/** GET claim-reports/keyword-results (section 64): the demo's keywords in their list's order, then one removed since. */
export const keywordResults = (): KeywordResults => ({ days: 90, items: [
  { keyword: 'damage*', claims: 16, nots: 10, waiting: 1, found: 27, inList: true, mostlyNot: false },
  { keyword: 'accident', claims: 9, nots: 2, waiting: 0, found: 11, inList: true, mostlyNot: false },
  { keyword: 'cracked', claims: 1, nots: 0, waiting: 0, found: 1, inList: true, mostlyNot: false },
  { keyword: 'refuse', claims: 2, nots: 14, waiting: 0, found: 16, inList: true, mostlyNot: true },
  { keyword: 'авари*', claims: 29, nots: 4, waiting: 1, found: 34, inList: true, mostlyNot: false },
  { keyword: 'дтп', claims: 1, nots: 1, waiting: 1, found: 3, inList: true, mostlyNot: false },
  { keyword: 'hit', claims: 2, nots: 29, waiting: 0, found: 31, inList: false, mostlyNot: true },
] });
