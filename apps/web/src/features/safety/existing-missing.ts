import type { ExistingSummary } from './types';

/** What an existing driver's record still needs, with the one next step (ExistingDriversMissingScreen). Null when nothing is missing. */
export function existingMissing(summary: ExistingSummary) {
  const paper = summary.paperDone < summary.paperTotal ? `Paper file ${summary.paperDone} of ${summary.paperTotal}` : '';
  if (summary.toCheck) return { text: [paper, 'scans sent, waiting for a check'].filter(Boolean).join(' · '), next: 'Check scans' };
  const parts = [paper, summary.paperOnly && !summary.catchUpSentAt ? 'no scans' : '', summary.reviewed ? '' : 'last yearly review not recorded'].filter(Boolean);
  if (!parts.length) return null;
  const text = parts.join(' · ');
  return { text: text.charAt(0).toUpperCase() + text.slice(1),
    next: summary.paperOnly && !summary.linkSentAt && !summary.catchUpSentAt ? 'Send catch-up link' : !summary.reviewed && !paper ? 'Record review' : paper ? 'Finish the paper file' : 'Check the catch-up link' };
}
