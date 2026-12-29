import type { MemberProfile } from './types.ts';

// The page of someone who left (LeftRecordScreen and LeftDispatcherScreen, approved): what was, never "now".
/** Where they last worked, for the header: "Dispatcher at Lakeside Carriers", or the job title alone with no MC. */
export function lastWorked(member: Pick<MemberProfile, 'jobTitle' | 'history'>) {
  const title = member.jobTitle?.name ?? 'Dispatcher', mc = member.history[0]?.mc;
  return mc ? `${title} at ${mc}` : title;
}
/** IT access for someone added as Left whose accounts IT hasn't been asked to close. */
export const itNotAsked = (accountsRecorded: boolean) => accountsRecorded
  ? 'IT hasn’t been asked to close anything. Ask only if their accounts might still be open.'
  : 'No accounts were recorded, so there’s nothing for IT to close.';

/**
 * Undo leaving: what IT does when no step needs restoring. Accounts IT closed at other companies (section 88) are listed
 * above this and stay closed, so it never says nothing was removed while one is.
 */
export function nothingToRestore(removalOpen: boolean, closedElsewhere: number, partly = 0): { title: string; text: string } {
  // Section 95: a number there turned off only in part, also named above.
  if (partly) return { title: removalOpen ? 'IT stops removing their access' : 'IT gets no restore checklist', text: `So far IT ${closedElsewhere ? 'closed or turned off' : 'turned off'} only what is named above. IT gets no restore checklist for it.` };
  const elsewhere = closedElsewhere === 1 ? 'an account at another company' : 'accounts at other companies', it = closedElsewhere === 1 ? 'it' : 'them';
  if (removalOpen) return { title: 'IT stops removing their access', text: closedElsewhere ? `So far IT closed only ${elsewhere}, named above. IT gets no restore checklist for ${it}.`
    : 'IT hadn’t removed anything yet, so there is nothing to restore.' };
  return closedElsewhere ? { title: 'IT gets no restore checklist', text: `Only ${elsewhere} ${closedElsewhere === 1 ? 'stays' : 'stay'} closed, named above.` } : { title: 'Nothing for IT to restore', text: 'Nothing IT did needs restoring.' };
}

/** A change to the record itself, as the profile sends it (recordChanges): field names and flags, never the values. */
export interface RecordChange { id: string; event: string; createdAt: string; by: string | null; metadata: { fields?: string[]; from?: string; source?: string; otherNames?: number; reasonChanged?: boolean; forward?: boolean; note?: boolean } }
const FIELD_WORDS: Record<string, string> = { companyEmail: 'company email', ringCentralNumber: 'RingCentral number', ringCentralExtension: 'extension', personalEmail: 'personal email', personalPhone: 'personal phone',
  telegram: 'Telegram', datEmail: 'DAT sign-in', truckstopEmail: 'Truckstop sign-in', NDA: 'paper NDA date', SOP: 'paper SOP date', legalName: 'legal name', lastDay: 'last day', leftReason: 'reason for leaving',
  otherNames: 'other names', companyAccount: 'an account at another company', seats: 'load board seats' };
const sentence = (words: string[]) => { const text = words.join(', '); return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`; };
/** History's entries for changes to the record (HistoryFromFileScreen): what changed and, for a file, which one. */
export function recordChangeItems(changes: RecordChange[]) {
  return changes.map(change => {
    const fields = change.metadata.fields ?? [], count = change.metadata.otherNames;
    const words = fields.map(field => field === 'otherNames' && count ? `${count} other ${count === 1 ? 'name' : 'names'}` : FIELD_WORDS[field] ?? field);
    const fromFile = change.metadata.from === 'file';
    const title = change.event === 'NAMES_CHANGED' ? 'Names changed' : change.event === 'LEFT_DAY_RECORDED' ? 'Last day added' : change.event === 'CLOSE_ACCOUNTS_ASKED' ? 'IT asked to close their accounts'
      : fromFile ? (change.metadata.source ? `Details added from ${change.metadata.source}` : 'Details added from a file') : 'Recorded details changed';
    const body = change.event === 'LEFT_DAY_RECORDED' ? (change.metadata.reasonChanged ? 'With the reason they left.' : undefined) : change.event === 'CLOSE_ACCOUNTS_ASKED' ? (change.metadata.forward ? 'Email forwarded for 30 days.' : undefined) : words.length ? sentence(words) : undefined;
    return { id: change.id, at: change.createdAt, title, body, by: change.by };
  });
}
