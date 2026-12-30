// Section 50: insurance, claims and company documents, as the API sends them.
/** "NEW_STATUS" as "New status": what a label map shows for a value a newer API sends that it doesn't know. */
export const readable = (key: string) => (key.charAt(0) + key.slice(1).toLowerCase()).replace(/_/g, ' ');
/** A video's length (section 54): 0:42, 12:05. Whole seconds are dropped, as the browser's player shows them, so the two agree. */
export function videoLength(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
/** "Dec 10" for a picked day (YYYY-MM-DD), the same wherever it is read. */
// A picked day (no time), as dayLabel(day, false) in lib/navigation words it (kept here so node tests needn't resolve @/): the
// same in every time zone, so server and browser agree; LocalTime is for moments, not calendar days.
export const shortDay = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/**
 * When a document or policy ends, in words: "Expires today", "Expires tomorrow", "Expires in 5 days" within two weeks,
 * else "Expires Dec 10"; "Expired Dec 1" once it has. Without today (the server's first render) it is always the date.
 */
export function expiryWords(expiresOn: string, today?: string | null) {
  const left = today ? Math.round((Date.parse(`${expiresOn}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : null;
  if (left !== null && left < 0) return `Expired ${shortDay(expiresOn)}`;
  if (left === 0) return 'Expires today';
  if (left === 1) return 'Expires tomorrow';
  if (left !== null && left < 14) return `Expires in ${left} days`;
  return `Expires ${shortDay(expiresOn)}`;
}
/** A file's size in whole megabytes, as Telegram counts them. */
export const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_048_576))} MB`;
/** A label map with a neutral fallback, so an unknown value never breaks a page (Object.keys still lists only the known ones). */
export function withFallback<T extends object>(record: T, fallback: (key: string) => unknown): T {
  return new Proxy(record, { get: (target, key) => typeof key !== 'string' || key in target ? Reflect.get(target, key) : fallback(key) });
}
export type McDocumentKind = 'MC_CERTIFICATE' | 'W9' | 'COI' | 'NOA';
export type DocumentState = 'MISSING' | 'EXPIRED' | 'EXPIRING' | 'OK';
export interface McDocument {
  id: string; kind: McDocumentKind; expiresOn: string | null; insurer: string | null; factoringCompany: string | null; pageCount: number;
  createdAt: string; replacedAt: string | null; uploadedBy: string | null;
}
export interface McDocumentSlot { kind: McDocumentKind; state: DocumentState; current: McDocument | null; earlier?: McDocument[] }
export interface CompanyDocsList {
  canChange: boolean; storageEnabled: boolean; expiringDays: number;
  items: { id: string; name: string; mcNumber: string | null; accountsOnly: boolean; documents: McDocumentSlot[] }[];
}
export interface McDocumentsDetail {
  mc: { id: string; name: string; mcNumber: string | null; dotNumber: string | null; accountsOnly: boolean; archivedAt: string | null };
  canChange: boolean; storageEnabled: boolean; documents: McDocumentSlot[];
  history: { id: string; event: string; metadata: Record<string, unknown>; createdAt: string; by: string | null; role: string | null }[];
}
export const documentNames: Record<McDocumentKind, string> = { MC_CERTIFICATE: 'MC certificate', W9: 'W-9', COI: 'COI', NOA: 'NOA' };
export const documentStates: Record<DocumentState, [string, 'neutral' | 'danger' | 'warning' | 'success']> = withFallback({
  MISSING: ['Missing', 'neutral'], EXPIRED: ['Expired', 'danger'], EXPIRING: ['Expiring', 'warning'], OK: ['On file', 'success'],
}, key => [readable(key), 'neutral']);

export type PolicyKind = 'AUTO_LIABILITY' | 'CARGO' | 'PHYSICAL_DAMAGE' | 'GENERAL_LIABILITY' | 'OCCUPATIONAL_ACCIDENT' | 'OTHER';
export const policyKinds: Record<PolicyKind, string> = withFallback({ AUTO_LIABILITY: 'Auto liability', CARGO: 'Cargo', PHYSICAL_DAMAGE: 'Physical damage', GENERAL_LIABILITY: 'General liability',
  OCCUPATIONAL_ACCIDENT: 'Occupational accident', OTHER: 'Other' }, key => readable(key));
export interface Policy {
  id: string; mcId: string; mc: string; kind: PolicyKind; otherKind: string | null; insurer: string; policyNumber: string; effectiveOn: string; expiresOn: string;
  limitAmount: number | null; deductible: number | null; hasFile: boolean; filePages: number | null; archivedAt: string | null; version: number; state: DocumentState;
}
export interface PolicyList { storageEnabled: boolean; mcs: { id: string; name: string; archived?: boolean }[]; items: Policy[] }
/** The policy kinds a claim of each kind is made under; an Other policy fits any claim. */
const POLICY_FOR_CLAIM: Record<string, PolicyKind[]> = { CARGO: ['CARGO'], AUTO_LIABILITY: ['AUTO_LIABILITY'], OWN_EQUIPMENT: ['PHYSICAL_DAMAGE'] };
/**
 * The policies a claim can pick: its MC's (all while no MC is chosen) of a kind that fits the claim's kind (all for a kind
 * this page doesn't know). The policy already on the claim (keepId) is always offered, so editing never hides it.
 */
export function policiesForClaim<T extends { id: string; kind: PolicyKind; mcId: string }>(policies: readonly T[], claimKind: string, mcId: string, keepId?: string | null): T[] {
  const kinds = POLICY_FOR_CLAIM[claimKind];
  return policies.filter(policy => policy.id === keepId || ((!mcId || policy.mcId === mcId) && (!kinds || policy.kind === 'OTHER' || kinds.includes(policy.kind))));
}
export const policyName =(policy: Pick<Policy, 'kind' | 'otherKind'>) => policy.kind === 'OTHER' ? policy.otherKind ?? 'Other' : policyKinds[policy.kind];

export type ClaimKind = 'CARGO' | 'AUTO_LIABILITY' | 'OWN_EQUIPMENT';
export type ClaimStatus = 'OPEN' | 'FILED' | 'SETTLED' | 'CLOSED' | 'DISMISSED' | 'DENIED' | 'IN_SUIT' | 'RECOVERING' | 'REOPENED';
/** Section 56: the statuses that count as open, as the API's OPEN_CLAIM_STATUSES lists them (insurance.dto.ts). */
export const OPEN_CLAIM_STATUSES: readonly ClaimStatus[] = ['OPEN', 'FILED', 'IN_SUIT', 'RECOVERING', 'REOPENED'];
/** Filed with the insurer: these keep what filing needed (the API's FILED_STATUSES). */
export const FILED_STATUSES: readonly ClaimStatus[] = ['FILED', 'IN_SUIT', 'RECOVERING'];
export type ChargeDecision = 'UNDECIDED' | 'CHARGE' | 'NO_CHARGE' | 'CANT_CHARGE';
export const claimKinds: Record<ClaimKind, string> = withFallback({ CARGO: 'Cargo', AUTO_LIABILITY: 'Auto liability', OWN_EQUIPMENT: 'Our truck or trailer' }, key => readable(key));
export const claimKindHints: Record<ClaimKind, string> = { CARGO: 'The load was damaged, wet, short or lost.', AUTO_LIABILITY: 'Damage to someone else: a car, a truck, a driveway.',
  OWN_EQUIPMENT: 'Damage to our own truck or trailer.' };
export const claimStatuses: Record<ClaimStatus, [string, 'info' | 'warning' | 'success' | 'neutral' | 'danger']> = withFallback({ OPEN: ['Open', 'info'], FILED: ['Filed with insurer', 'warning'],
  SETTLED: ['Settled', 'success'], CLOSED: ['Closed', 'neutral'], DISMISSED: ['Dismissed', 'neutral'],
  // Section 56: more outcomes.
  DENIED: ['Denied', 'neutral'], IN_SUIT: ['In suit', 'danger'], RECOVERING: ['Recovering', 'warning'], REOPENED: ['Reopened', 'info'] }, key => [readable(key), 'neutral']);
export const chargeDecisions: Record<ChargeDecision, string> = withFallback({ UNDECIDED: 'Not decided', CHARGE: 'Charged', NO_CHARGE: 'Not charged', CANT_CHARGE: 'Can’t charge' }, key => readable(key));
export const payers: Record<string, string> = withFallback({ INSURANCE: 'Insurance', DRIVER: 'Driver', BROKER: 'Rate cut', COMPANY: 'Company' }, key => readable(key));
export const evidenceNames: Record<string, string> = withFallback({ PHOTOS: 'Photos', BOL: 'BOL or delivery receipt with the receiver’s notes', FORMAL_CLAIM: 'The formal claim with its amount',
  INVOICE: 'Invoice or value of the goods', OTHER_PARTY: 'The other party’s details', POLICE_REPORT: 'Police report, when there is one', REPAIR_QUOTE: 'Repair quote', OTHER: 'Other',
  // Section 72: offered in Add for every kind, never needed before filing.
  RATE_CONFIRMATION: 'Rate confirmation',
  // Section 56: the fuller lists.
  SEAL_NUMBERS: 'Seal number at pickup and delivery', REEFER_DOWNLOAD: 'Reefer temperature download, for a refrigerated load', STATEMENT: 'Driver’s written statement',
  FOOTAGE: 'Dashcam and ELD footage, saved', TOW_BILL: 'Tow bill, when towed', OTHER_ESTIMATE: 'Repair estimate for the other vehicle', FINAL_INVOICE: 'Final repair invoice' }, key => readable(key));

/** What each kind of claim needs before filing, as the API's EVIDENCE lists them (insurance.dto.ts); shown when Edit details changes the kind. */
export const claimEvidence: Record<ClaimKind, readonly string[]> = { CARGO: ['PHOTOS', 'BOL', 'FORMAL_CLAIM', 'INVOICE', 'SEAL_NUMBERS', 'REEFER_DOWNLOAD'],
  AUTO_LIABILITY: ['PHOTOS', 'OTHER_PARTY', 'POLICE_REPORT', 'STATEMENT', 'FOOTAGE', 'TOW_BILL', 'OTHER_ESTIMATE'],
  OWN_EQUIPMENT: ['PHOTOS', 'REPAIR_QUOTE', 'STATEMENT', 'FOOTAGE', 'FINAL_INVOICE', 'TOW_BILL'] };
/** Section 56: why a driver is charged, how they were told, and correspondence's words. */
export const chargeBases: Record<string, string> = withFallback({ PREVENTABLE: 'Preventable incident', LEASE: 'A clause in their lease or contract', PAPER: 'An agreement the driver signed on paper', OTHER: 'Other' }, key => readable(key));
export const toldHow: Record<string, string> = withFallback({ IN_PERSON: 'In person', PHONE: 'By phone', WRITING: 'In writing' }, key => readable(key));
export const correspondenceParties: Record<string, string> = withFallback({ SHIPPER: 'Shipper', BROKER: 'Broker', OUR_INSURER: 'Our insurer', OTHER_INSURER: 'The other party’s insurer', OTHER_PARTY: 'The other party', ATTORNEY: 'An attorney', OTHER: 'Other' }, key => readable(key));
export const correspondenceWhat: Record<string, string> = withFallback({ FORMAL_CLAIM: 'Formal claim', ACKNOWLEDGEMENT: 'Acknowledgement', RESPONSE: 'Response or decision', DENIAL: 'Denial', DEMAND: 'Demand', COURT: 'Summons or other court paper', OTHER: 'Other' }, key => readable(key));
export const preventableWords: Record<string, string> = withFallback({ YES: 'Yes', NO: 'No', UNDETERMINED: 'Not decided yet' }, key => readable(key));
/** The driver charge in a few words, for a claim's card on a phone: "charge not decided", "charged $500". */
export const chargeWords = (claim: { chargeDecision: ChargeDecision; chargeAmount: number | null }) => claim.chargeDecision === 'CHARGE' ? `charged ${dollars(claim.chargeAmount)}`
  : claim.chargeDecision === 'UNDECIDED' ? 'charge not decided' : chargeDecisions[claim.chargeDecision].toLowerCase();

export interface ClaimRow {
  id: string; number: number; kind: ClaimKind; mcId: string | null; mc: string | null; occurredOn: string | null; location: string | null; description: string;
  driverName: string | null; truckNumber: string | null; driverId: string | null; unitId: string | null; dispatcherName: string | null; loadNumber: string | null;
  broker: string | null; brokerContact: string | null; amountClaimed: number | null; policyId: string | null; insurerClaimNumber: string | null; adjuster: string | null;
  status: ClaimStatus; chargeDecision: ChargeDecision; chargeAmount: number | null; chargeReason: string | null; evidenceNotNeeded: string[]; source: string;
  lastChangeAt: string; version: number; stale: boolean; companyCost: number;
  // Section 56; an older API sends none.
  receivedOn?: string | null; insurerNotifiedOn?: string | null; insurerNotifiedHow?: string | null; respondBy?: string | null; respondWhat?: string | null;
  nextRespondBy?: string | null; nextRespondWhat?: string | null; footageSavedAt?: string | null; footageNote?: string | null; footageDue?: boolean; dueOn?: string | null;
  reserveAmount?: number | null; reserveOn?: string | null; reserveSource?: string | null;
  chargeBasis?: string | null; chargeBasisDetail?: string | null; driverToldOn?: string | null; driverToldHow?: string | null; disputed?: boolean; disputeNote?: string | null;
  incidentId?: string | null; incidentAskedAt?: string | null; holdAt?: string | null; holdReason?: string | null; evidenceVersion?: number;
}
export interface ClaimList { items: ClaimRow[]; counts: Record<string, number>; mcs: { id: string; name: string }[]; staleDays: number; /** Section 56. */ dueDays?: number }
/** Section 56: Safety's accident linked to a claim, as much as the claims team sees. */
export interface ClaimIncident { id: string; kind: string; occurredOn: string; state: string | null; summary: string; preventable: string | null; voided?: boolean }
export interface Correspondence { id: string; direction: 'RECEIVED' | 'SENT'; on: string; party: string; what: string; amount: number | null; note: string | null; fileId: string | null; fileName: string | null; createdAt: string; by: string | null }
export interface ClaimDetail {
  claim: ClaimRow & { numberLabel: string; createdByName: string | null; linkedDriver: string | null; linkedUnit: string | null; linkedDriverStatus?: string | null; footageSavedBy?: string | null; holdBy?: string | null };
  payments: { id: string; payer: string; amount: number; paidOn: string | null; note: string | null; createdAt: string; by: string | null }[];
  files: { id: string; item: string | null; contentType: string; name: string | null; pageCount: number | null; source: string; createdAt: string; by: string | null; durationSeconds?: number | null; byteSize?: number }[];
  events: { id: string; event: string; note: string | null; metadata: Record<string, unknown>; createdAt: string; by: string | null }[];
  policies: { id: string; kind: PolicyKind; otherKind: string | null; insurer: string; policyNumber: string; deductible: number | null; expiresOn: string; mcId: string; /** Section 56; an older API sends none. */ effectiveOn?: string }[];
  suggestions: { drivers: { id: string; name: string; status: string }[]; units: { id: string; number: string; kind: string }[]; sameName?: { claims: number; groups: number } };
  evidence: { item: string; state: 'HAVE' | 'TELEGRAM' | 'NOT_NEEDED' | 'NEEDED'; files: number }[];
  storageEnabled: boolean; mcs: { id: string; name: string }[];
  /** Section 72: Add video's limits; an older API sends none and the page offers no Add video. */
  videoUpload?: { maxBytes: number; maxVideos: number; added: number };
  /** Section 56: an older API sends none and the cards don't show. */
  correspondence?: Correspondence[]; incident?: ClaimIncident | null; policyInForce?: boolean | null;
}
export interface ChargeList {
  items: { id: string; number: number; kind: ClaimKind; mc: string | null; occurredOn: string | null; driverName: string | null; truckNumber: string | null; linkedDriver: string | null;
    chargeDecision: ChargeDecision; chargeAmount: number | null; chargeReason: string | null; status: ClaimStatus; driverPaid: number; deductible: number | null;
    // Section 56; an older API sends none.
    chargeBasis?: string | null; chargeBasisDetail?: string | null; driverToldOn?: string | null; driverToldHow?: string | null; disputed?: boolean; disputeNote?: string | null }[];
  year: string; chargedThisYear: number; chargedCount: number; undecided: number; notTold?: number; disputed?: number;
}
/** The Claims list's filters with nothing chosen. Here, not in a 'use client' module, so the server page can read it. */
// happened, age, mcId and kind come from Reports (section 62).
export const CLAIM_DEFAULTS: Record<string, string> = { status: 'ACTIVE', search: '', happened: '', age: '', mcId: '', kind: '' };
export const CLAIM_AGE_WORDS: Record<string, string> = { UNDER_30_DAYS: 'under 30 days ago', '30_TO_60_DAYS': '30 to 60 days ago', '60_TO_90_DAYS': '60 to 90 days ago', OVER_90_DAYS: 'over 90 days ago' };
export const claimLabel = (number: number) => `C-${String(number).padStart(4, '0')}`;
/** An amount typed in a form: null when empty (no amount), NaN when it isn't a number ("12k"), so the form can say so. */
export function readAmount(typed: string): number | null {
  const value = typed.replace(/[$,\s]/g, '');
  if (!value) return null;
  return /^\d+(\.\d+)?$|^\.\d+$/.test(value) ? Number(value) : NaN;
}
export const dollars = (value: number | null | undefined) => value === null || value === undefined ? '—' : `$${value.toLocaleString('en-US', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// Sections 60 and 61: Try a message, and Claude reading the messages the keywords flag.
export type AiVerdict = 'CLAIM' | 'NOT' | 'UNSURE';
export type AiKind = 'CARGO' | 'AUTO_LIABILITY' | 'OWN_EQUIPMENT';
export type AiSure = 'HIGH' | 'MEDIUM' | 'LOW';
export type AiFallback = 'TIMEOUT' | 'ERROR' | 'REFUSED' | 'LIMIT' | 'LOST';
/** What the groups answer says about Claude (section 61); an older API sends none and the card doesn't show. */
export interface ClaudeState { on: boolean; connected: boolean; askOnlyClaims: boolean; /** Section 66: translations and Draft with Claude on (an older API sends none). */ translateOn?: boolean }
/** POST claim-reports/keywords/try */
export interface TryAnswer {
  outcome: 'REPORT' | 'POSSIBLE' | 'NONE'; keyword: string | null; word: string | null;
  claude: null | { fallback: string } | { verdict: AiVerdict; kind: AiKind | null; sure: AiSure; summary: string; language: string };
}
/** GET claude-settings (administrators only). */
export interface ClaudeSettings { on: boolean; askOnlyClaims: boolean; monthlyLimit: number; version: number; used: number; fellBack: number; /** Section 70: this month's flagged messages Claude ignored; an older API sends none. */ ignored?: number; connected: boolean; model: string | null; costPerMessage: number | null;
  /** Section 66: translations and drafts, with their own monthly limit and prices. An older API sends none and the card doesn't show. */
  translate?: TranslateSettings;
  /** Section 68: IT guide drafts under the IT and admin limit; an older API sends none and the card doesn't show. */
  itAdmin?: ItAdminSettings;
  /** Section 76: Co-driver's switches and limits; an older API sends none and the card doesn't show. */
  coDriver?: CoDriverSettings;
  /** Section 80: Co-driver for claims, apart from IT's; an older API sends none and the row doesn't show. */
  claimsCoDriver?: ClaimsCoDriverSettings;
  /** Section 81 slice 6: Co-driver for staff, with its own limits; an older API sends none and the card doesn't show. */
  staffCoDriver?: StaffCoDriverSettings }
export interface StaffCoDriverSettings { on: boolean; limit: number; daily: number; version: number; checkedGuides: number; needed: number; used: number; failed: number; useful: number; notUseful: number; costPerQuestion: number; cost?: number }
export interface ClaimsCoDriverSettings { on: boolean; limit: number; daily: number; version: number; used: number; failed: number; useful: number; notUseful: number; costPerQuestion: number; cost?: number }
export interface ItAdminSettings { guidesOn: boolean; limit: number; version: number; guidesDrafted: number; costPerGuide: number;
  /** Section 76 slice 5 (section 68 parts 1 and 2): an older API sends none and the card leaves them out. */
  planOn?: boolean; draftsOn?: boolean; plansWritten?: number; notesDrafted?: number; costPerPlan?: number; costPerNote?: number }
export interface CoDriverSettings { on: boolean; images: boolean; limit: number; daily: number; version: number; used: number; failed: number; useful: number; notUseful: number; costPerQuestion: number; cost?: number; results?: boolean;
  /** Section 81 slice 3: Thinking, Quick (LOW) or Careful (MEDIUM); an older API sends none and the choice doesn't show. */
  effort?: 'LOW' | 'MEDIUM'; thinking?: boolean;
  /** Section 81 slice 5: Draft a reply on tickets, and how many were drafted this month; an older API sends neither. */
  replies?: boolean; repliesDrafted?: number }
export interface TranslateSettings { on: boolean; limit: number; version: number; translated: number; drafted: number; costPerTranslation: number; costPerDraft: number }
// Section 64: is Claude helping, and which keywords find real claims. Read only; an older API answers 404 and neither card shows.
/** GET claude-settings/results?period= (administrators only): Claude's answers against what happened to each possible claim. */
export interface ClaudeResults {
  period: string;
  matrix: { claimClaim: number; claimNot: number; notClaim: number; notNot: number; unsureClaim: number; unsureNot: number };
  decided: number; agreed: number; missed: number; notAsked: number; /** Section 70: flagged messages Claude ignored as clearly not claims; an older API sends none. */ ignored?: number; waiting: number; keywordsDecided: number; asked: number; cost: number;
  missedList: { id: string; text: string; sure: AiSure | null; claimId: string | null; claimNumber: number | null; claimKind: ClaimKind | null; reportNumber?: number | null; reportStatus?: string | null }[];
}
/** GET claim-reports/keyword-results: the last 90 days of possible claims, per keyword, in the keyword list's order. */
export interface KeywordResults { days: number; items: { keyword: string; claims: number; nots: number; waiting: number; found: number; inList: boolean; mostlyNot: boolean }[] }
/** The Period choices for Is Claude helping?: this month and the two before it by name (US Eastern, as the API counts), then the last 3 months. */
export function claudePeriods(now = new Date()): { value: string; label: string }[] {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit' }).format(now).split('-').map(Number);
  const months = [0, 1, 2].map(back => {
    const date = new Date(Date.UTC(year, month - 1 - back, 15));
    return { value: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`, label: date.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  });
  return [...months, { value: 'last3', label: 'Last 3 months' }];
}
/** A period the API takes, or none (this month). */
export const claudePeriod = (value: string | string[] | undefined) => typeof value === 'string' && /^(\d{4}-(0[1-9]|1[0-2])|last3)$/.test(value) ? value : undefined;
/** A Telegram report's id, as New claim's address carries it (?report=). */
export const isReportId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
