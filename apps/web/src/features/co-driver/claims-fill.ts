/**
 * Section 80 slice 1: what the claims Co-driver chat and the New claim form share, and where the chat shows. No React here, so the
 * web's tests read it directly.
 */
export type ClaimsFillField = 'kind' | 'location' | 'description' | 'loadNumber' | 'brokerContact';
export interface PreparedField { field: ClaimsFillField; value: string; from?: string; /** Slice 2: what the claim had when Co-driver read it. */ was?: string }
/** Slice 2: what Open Edit details hands the claim page: the answer, the claim's version it read and the changes. */
export interface DetailsPrefill { claimId: string; useId: string; version: number; fields: PreparedField[] }
export const CLAIMS_DETAILS_EVENT = 'claims-co-driver:details';
/** What Fill in the form sends to the New claim form on this page (the form listens for it). */
export interface ClaimsFillDetail { reportId: string; useId: string; fields: PreparedField[] }
export const CLAIMS_FILL_EVENT = 'claims-co-driver:fill';
export const FIELD_LABELS: Record<ClaimsFillField, string> = { kind: 'Kind', location: 'Where', description: 'What happened', loadNumber: 'Load number', brokerContact: 'Broker’s claims contact' };
export const KIND_LABELS: Record<string, string> = { CARGO: 'Cargo', AUTO_LIABILITY: 'Auto liability', OWN_EQUIPMENT: 'Our truck' };

/** The answer as the chat showed it, in plain lines: sent back with the next question. */
export function claimsAnswerText(turn: { answer?: { answer: string; steps: string[] }; fill?: PreparedField[] }): string {
  return [turn.answer?.answer ?? '', ...(turn.answer?.steps ?? []).map((step, i) => `${i + 1}. ${step}`),
    ...(turn.fill ?? []).map(item => `Prepared ${FIELD_LABELS[item.field]}: ${item.field === 'kind' ? KIND_LABELS[item.value] ?? item.value : item.value}`)].filter(Boolean).join('\n');
}

/** Where the claims chat shows: every Insurance page, and Reports › Insurance (the claims manager's only Reports tab). */
/** Slice 2: the claim page's address, for its chip. */
export const CLAIM_PAGE = /^\/insurance\/claims\/([0-9a-f-]{36})$/;
export function isClaimsPage(pathname: string, tab: string | null, role: string): boolean {
  return pathname === '/insurance' || pathname.startsWith('/insurance/') || (pathname === '/reports' && (tab === 'insurance' || (!tab && role === 'INSURANCE_CLAIMS_MANAGER')));
}
