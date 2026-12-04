// Section 50: insurance, claims and company documents, as the API sends them.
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
export const documentStates: Record<DocumentState, [string, 'neutral' | 'danger' | 'warning' | 'success']> = {
  MISSING: ['Missing', 'neutral'], EXPIRED: ['Expired', 'danger'], EXPIRING: ['Expiring', 'warning'], OK: ['On file', 'success'],
};

export type PolicyKind = 'AUTO_LIABILITY' | 'CARGO' | 'PHYSICAL_DAMAGE' | 'GENERAL_LIABILITY' | 'OCCUPATIONAL_ACCIDENT' | 'OTHER';
export const policyKinds: Record<PolicyKind, string> = { AUTO_LIABILITY: 'Auto liability', CARGO: 'Cargo', PHYSICAL_DAMAGE: 'Physical damage', GENERAL_LIABILITY: 'General liability',
  OCCUPATIONAL_ACCIDENT: 'Occupational accident', OTHER: 'Other' };
export interface Policy {
  id: string; mcId: string; mc: string; kind: PolicyKind; otherKind: string | null; insurer: string; policyNumber: string; effectiveOn: string; expiresOn: string;
  limitAmount: number | null; deductible: number | null; hasFile: boolean; filePages: number | null; archivedAt: string | null; version: number; state: DocumentState;
}
export interface PolicyList { storageEnabled: boolean; mcs: { id: string; name: string; archived?: boolean }[]; items: Policy[] }
export const policyName = (policy: Pick<Policy, 'kind' | 'otherKind'>) => policy.kind === 'OTHER' ? policy.otherKind ?? 'Other' : policyKinds[policy.kind];

export type ClaimKind = 'CARGO' | 'AUTO_LIABILITY' | 'OWN_EQUIPMENT';
export type ClaimStatus = 'OPEN' | 'FILED' | 'SETTLED' | 'CLOSED' | 'DISMISSED';
export type ChargeDecision = 'UNDECIDED' | 'CHARGE' | 'NO_CHARGE' | 'CANT_CHARGE';
export const claimKinds: Record<ClaimKind, string> = { CARGO: 'Cargo', AUTO_LIABILITY: 'Auto liability', OWN_EQUIPMENT: 'Our truck or trailer' };
export const claimKindHints: Record<ClaimKind, string> = { CARGO: 'The load was damaged, wet, short or lost.', AUTO_LIABILITY: 'Damage to someone else: a car, a truck, a driveway.',
  OWN_EQUIPMENT: 'Damage to our own truck or trailer.' };
export const claimStatuses: Record<ClaimStatus, [string, 'info' | 'warning' | 'success' | 'neutral']> = { OPEN: ['Open', 'info'], FILED: ['Filed with insurer', 'warning'],
  SETTLED: ['Settled', 'success'], CLOSED: ['Closed', 'neutral'], DISMISSED: ['Dismissed', 'neutral'] };
export const chargeDecisions: Record<ChargeDecision, string> = { UNDECIDED: 'Not decided', CHARGE: 'Charged', NO_CHARGE: 'Not charged', CANT_CHARGE: 'Can’t charge' };
export const payers: Record<string, string> = { INSURANCE: 'Insurance', DRIVER: 'Driver', BROKER: 'Broker off the rate', COMPANY: 'Company' };
export const evidenceNames: Record<string, string> = { PHOTOS: 'Photos', BOL: 'BOL or delivery receipt with the receiver’s notes', FORMAL_CLAIM: 'The formal claim with its amount',
  INVOICE: 'Invoice or value of the goods', OTHER_PARTY: 'The other party’s details', POLICE_REPORT: 'Police report, when there is one', REPAIR_QUOTE: 'Repair quote', OTHER: 'Other' };

export interface ClaimRow {
  id: string; number: number; kind: ClaimKind; mcId: string | null; mc: string | null; occurredOn: string | null; location: string | null; description: string;
  driverName: string | null; truckNumber: string | null; driverId: string | null; unitId: string | null; dispatcherName: string | null; loadNumber: string | null;
  broker: string | null; brokerContact: string | null; amountClaimed: number | null; policyId: string | null; insurerClaimNumber: string | null; adjuster: string | null;
  status: ClaimStatus; chargeDecision: ChargeDecision; chargeAmount: number | null; chargeReason: string | null; evidenceNotNeeded: string[]; source: string;
  lastChangeAt: string; version: number; stale: boolean; companyCost: number;
}
export interface ClaimList { items: ClaimRow[]; counts: Record<string, number>; mcs: { id: string; name: string }[]; staleDays: number }
export interface ClaimDetail {
  claim: ClaimRow & { numberLabel: string; createdByName: string | null; linkedDriver: string | null; linkedUnit: string | null };
  payments: { id: string; payer: string; amount: number; paidOn: string | null; note: string | null; createdAt: string; by: string | null }[];
  files: { id: string; item: string | null; contentType: string; name: string | null; pageCount: number | null; source: string; createdAt: string; by: string | null }[];
  events: { id: string; event: string; note: string | null; metadata: Record<string, unknown>; createdAt: string; by: string | null }[];
  policies: { id: string; kind: PolicyKind; otherKind: string | null; insurer: string; policyNumber: string; deductible: number | null; expiresOn: string; mcId: string }[];
  suggestions: { drivers: { id: string; name: string; status: string }[]; units: { id: string; number: string; kind: string }[] };
  evidence: { item: string; state: 'HAVE' | 'TELEGRAM' | 'NOT_NEEDED' | 'NEEDED'; files: number }[];
  storageEnabled: boolean; mcs: { id: string; name: string }[];
}
export interface ChargeList {
  items: { id: string; number: number; kind: ClaimKind; mc: string | null; occurredOn: string | null; driverName: string | null; truckNumber: string | null; linkedDriver: string | null;
    chargeDecision: ChargeDecision; chargeAmount: number | null; chargeReason: string | null; status: ClaimStatus; driverPaid: number; deductible: number | null }[];
  year: string; chargedThisYear: number; chargedCount: number; undecided: number;
}
/** The Claims list's filters with nothing chosen. Here, not in a 'use client' module, so the server page can read it. */
export const CLAIM_DEFAULTS: Record<string, string> = { status: 'ACTIVE', search: '' };
export const claimLabel = (number: number) => `C-${String(number).padStart(4, '0')}`;
export const dollars = (value: number | null | undefined) => value === null || value === undefined ? '—' : `$${value.toLocaleString('en-US', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
