/**
 * How long an open setup or company account request has waited since IT was asked (the user's decision 2026-12-09), so the
 * oldest stands out; IT tasks lists it first. Whole US Eastern days, from the API (waitingDays).
 */
export function waitingLabel(days: number): string {
  return days <= 0 ? 'Waiting since today' : `Waiting ${days} day${days === 1 ? '' : 's'}`;
}
