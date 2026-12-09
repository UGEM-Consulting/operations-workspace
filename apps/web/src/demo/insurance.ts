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
  { n: 2, kind: 'AUTO_LIABILITY', mc: NORTHWIND, driver: 3, occurred: -21, status: 'FILED', amount: 7_200, description: 'Backed into a parked car at a truck stop. No injuries.', location: 'Amarillo, TX', broker: null, load: null, insurerNumber: 'HM-778120', decision: 'CHARGE', charge: 2_500, lastChange: -6 },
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
    evidenceNotNeeded: [], source: claim.n === 1 ? 'TELEGRAM' : 'FORM', lastChangeAt: at(claim.lastChange), version: 3, stale: ['OPEN', 'FILED'].includes(claim.status) && claim.lastChange <= -30,
    companyCost: (claim.paid ?? []).filter(([payer]) => payer === 'COMPANY').reduce((sum, [, amount]) => sum + amount, 0) };
}
/** GET claims?status=&search= */
export function claims(query: URLSearchParams): ClaimList {
  const rows = CLAIMS.map(row), status = query.get('status') ?? 'ACTIVE', search = (query.get('search') ?? '').trim().toLowerCase();
  const counts: Record<string, number> = { STALE: rows.filter(item => item.stale).length };
  for (const item of rows) counts[item.status] = (counts[item.status] ?? 0) + 1;
  counts.ALL = rows.length;
  const items = rows.filter(item => status === 'ALL' || (status === 'ACTIVE' ? ['OPEN', 'FILED'].includes(item.status) : status === 'STALE' ? item.stale : item.status === status))
    .filter(item => !search || [item.driverName ?? '', item.truckNumber ?? '', item.broker ?? '', item.loadNumber ?? '', `C-${String(item.number).padStart(4, '0')}`].some(value => value.toLowerCase().includes(search)));
  return { items, counts, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })), staleDays: 30 };
}
/** GET claims/:id */
export function claim(id: string): ClaimDetail | null {
  const found = CLAIMS.find(entry => uid(27, entry.n) === id);
  if (!found) return null;
  const base = row(found), driver = DRIVERS[found.driver - 1];
  const evidence = found.kind === 'CARGO' ? ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE'] : found.kind === 'AUTO_LIABILITY' ? ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT'] : ['PHOTOS', 'REPAIR_QUOTE'];
  return { storageEnabled: true, mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })),
    claim: { ...base, numberLabel: `C-${String(found.n).padStart(4, '0')}`, createdByName: CLAIMS_MANAGER, linkedDriver: fullName(driver), linkedUnit: null },
    payments: (found.paid ?? []).map(([payer, amount], index) => ({ id: `${id}-p${index}`, payer, amount, paidOn: day(found.lastChange), note: null, createdAt: at(found.lastChange), by: CLAIMS_MANAGER })),
    files: [{ id: uid(28, found.n * 10 + 1), item: 'PHOTOS', contentType: 'image/jpeg', name: null, pageCount: null, source: found.n === 1 ? 'TELEGRAM' : 'UPLOAD', createdAt: at(found.occurred + 1), by: found.n === 1 ? null : CLAIMS_MANAGER },
      { id: uid(28, found.n * 10 + 2), item: 'PHOTOS', contentType: 'image/jpeg', name: null, pageCount: null, source: found.n === 1 ? 'TELEGRAM' : 'UPLOAD', createdAt: at(found.occurred + 1), by: found.n === 1 ? null : CLAIMS_MANAGER }],
    events: [{ id: `${id}-e1`, event: 'CREATED', note: null, metadata: { fromReport: found.n === 1 }, createdAt: at(found.occurred + 1), by: CLAIMS_MANAGER },
      ...(found.insurerNumber ? [{ id: `${id}-e2`, event: 'STATUS_CHANGED', note: null, metadata: { from: 'OPEN', to: 'FILED' }, createdAt: at(found.occurred + 4), by: CLAIMS_MANAGER }] : []),
      { id: `${id}-e3`, event: 'NOTE', note: 'Called the broker; they’ll send the formal claim this week.', metadata: {}, createdAt: at(found.lastChange), by: CLAIMS_MANAGER }].reverse(),
    policies: POLICIES.filter(entry => entry.mcId === found.mc.id).map(entry => ({ id: entry.id, kind: entry.kind, otherKind: null, insurer: entry.insurer, policyNumber: entry.policyNumber, deductible: entry.deductible, expiresOn: entry.expiresOn, mcId: entry.mcId })),
    suggestions: { drivers: [], units: [] },
    evidence: evidence.map((item, index) => ({ item, state: item === 'PHOTOS' ? 'HAVE' as const : index === 1 && found.status !== 'OPEN' ? 'HAVE' as const : 'NEEDED' as const, files: item === 'PHOTOS' ? 2 : 0 })) };
}
/** GET claims/charges: each claim's driver charge decision, with this year's total. */
export function charges(): ChargeList {
  const items = CLAIMS.map(entry => { const base = row(entry), deductible = POLICIES.find(item => item.id === base.policyId)?.deductible ?? null;
    return { id: base.id, number: base.number, kind: base.kind, mc: base.mc, occurredOn: base.occurredOn, driverName: base.driverName, truckNumber: base.truckNumber, linkedDriver: base.driverName,
      chargeDecision: base.chargeDecision, chargeAmount: base.chargeAmount, chargeReason: base.chargeReason, status: base.status, driverPaid: (entry.paid ?? []).filter(([payer]) => payer === 'DRIVER').reduce((sum, [, amount]) => sum + amount, 0), deductible }; });
  const charged = items.filter(item => item.chargeDecision === 'CHARGE');
  return { items, year: day(0).slice(0, 4), chargedThisYear: charged.reduce((sum, item) => sum + (item.chargeAmount ?? 0), 0), chargedCount: charged.length, undecided: items.filter(item => item.chargeDecision === 'UNDECIDED').length };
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
  report(35, 'KEYWORD', 'WAITING', 1, 30, ['No damage, delivered clean'], claudeRead('damage*', 'damage', { aiVerdict: 'NOT', aiKind: null, aiSure: 'HIGH', aiLanguage: 'English',
    aiSummary: 'The driver says there was no damage and the load was delivered.' }, 'No damage, delivered clean')),
  report(30, 'HASHTAG', 'CLAIMED', 1, 80, ['#claim cracked tiles on two pallets, receiver wrote it on the BOL.']),
  report(29, 'COMMAND', 'NOT_A_CLAIM', 3, 150, ['/claim small scratch on the door, just for the record.']),
  // Section 70: a company notice a keyword caught, closed by Claude as clearly not a claim.
  report(37, 'KEYWORD', 'NOT_A_CLAIM', 4, 4, ['🚨 ATTENTION DRIVERS! The insurer raised the deductible for accident liability claims: $2,500 → $5,000 from January 1. Drive safely.'],
    { ...claudeRead('accident', 'accident', { aiVerdict: 'NOT', aiKind: null, aiSure: 'HIGH', aiLanguage: 'English', aiSummary: 'A company announcement: the accident deductible goes up from January 1. Not a report of damage.' },
      'Sent by: staff\nForwarded: yes\nIt replies to: (nothing)\nMessage:\n🚨 ATTENTION DRIVERS! The insurer raised the deductible for accident liability claims: $[number] → $[number] from January 1. Drive safely.'),
      reason: 'Claude: clearly not a claim.', decidedBy: null, aiClosedAt: at(0, -4), aiReopenedAt: null }),
];
export function reports(tab: string, closedByClaude = false): ReportList {
  const waiting = REPORTS.filter(item => item.status === 'WAITING' && !item.possible), possible = REPORTS.filter(item => item.status === 'WAITING' && item.possible).sort((a, b) => Number(a.aiVerdict === 'NOT') - Number(b.aiVerdict === 'NOT')), done = REPORTS.filter(item => item.status !== 'WAITING');
  const closed = done.filter(item => item.aiClosedAt && !item.aiReopenedAt);
  return { counts: { waiting: waiting.length, possible: possible.length, done: done.length, claudeClosed: closed.length, claudeClosedToday: closed.length }, telegramEnabled: true,
    items: tab === 'POSSIBLE' ? possible : tab === 'DONE' ? (closedByClaude ? closed : done) : waiting };
}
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
export const claudeSettings = (): ClaudeSettings => ({ on: true, askOnlyClaims: true, monthlyLimit: 2000, version: 3, used: 143, fellBack: 2, connected: true, model: 'Claude Opus 5.5', costPerMessage: 0.005,
  translate: { on: true, limit: 3000, version: 1, translated: 1286, drafted: 4, costPerTranslation: 0.002, costPerDraft: 0.01 } });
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
    waiting: 3, keywordsDecided: scale(11), asked: scale(143), cost: scale(143) * 0.005,
    missedList: [
      { id: uid(36, 1), text: 'Сегодня без повреждений снаружи, внутри 2 коробки мокрые', sure: 'MEDIUM', claimId: uid(27, 1), claimNumber: 1, claimKind: 'CARGO' },
      { id: uid(36, 2), text: 'Жолдо бир аз кырсык болду, баары жакшы', sure: 'LOW', claimId: uid(27, 2), claimNumber: 2, claimKind: 'AUTO_LIABILITY' },
      ...(last3 ? [{ id: uid(36, 3), text: 'Small dent on the trailer door, will send photos at [number]', sure: 'HIGH' as const, claimId: null, claimNumber: null, claimKind: null, reportNumber: 41, reportStatus: 'WAITING' }] : []),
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
