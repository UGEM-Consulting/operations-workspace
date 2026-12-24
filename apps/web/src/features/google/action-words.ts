import { possessive } from './types.ts';

// What a one-click Google action's history entry says: the checklists' activity, a dispatcher's History, and the security history (section 94).
const ACTION_WORDS: Record<string, string> = { CREATE: 'Created in Google', RESTORE: 'Restored in Google', ARCHIVE: 'Archived in Google', SUSPEND: 'Suspended in Google', NEW_PASSWORD: 'Signed out and given a new password in Google', DELETE: 'Deleted in Google', MOVE_FILES: 'Suspended in Google; their Drive files are moving to the manager, deletion follows', TRANSFER: 'Google finished moving their Drive files',
  GROUP_ADD: 'Added to the Dispatch group in Google', GROUP_REMOVE: 'Removed from the Dispatch group in Google' };
/** What was tried, for entries where it didn't happen (never "Archived in Google: didn't work", which reads as archived). */
const TRIED_WORDS: Record<string, string> = { CREATE: 'Create in Google', RESTORE: 'Restore in Google', ARCHIVE: 'Archive in Google', SUSPEND: 'Suspend in Google', NEW_PASSWORD: 'New password in Google', DELETE: 'Delete in Google', MOVE_FILES: 'Moving their Drive files', TRANSFER: 'Moving their Drive files', GROUP_ADD: 'Adding to the Dispatch group in Google', GROUP_REMOVE: 'Removing from the Dispatch group in Google' };
const SKIPPED_WORDS: Record<string, string> = { SIGNED_OUT: 'sign-out', APP_PASSWORDS: 'app passwords', APP_ACCESS: 'app access' };

/** A GOOGLE_ACTION entry in a checklist's activity. */
export function googleActionTitle(metadata: Record<string, unknown>) {
  // Section 75: History names the Google account's domain (an MC's own Google, or the main company's); older entries have none.
  const domain = typeof metadata.domain === 'string' ? metadata.domain : null, mc = typeof metadata.mc === 'string' ? metadata.mc : null;
  const account = mc ? `${possessive(mc)} Google (${domain})` : `Google (${domain})`;
  const where = (words: string) => !domain ? words : words.includes(' in Google') ? words.replace(' in Google', ` in ${account}`) : `${words}, ${account}`;
  return where(actionTitle(metadata));
}
function actionTitle(metadata: Record<string, unknown>) {
  const what = ACTION_WORDS[String(metadata.action)] ?? 'Changed in Google', tried = TRIED_WORDS[String(metadata.action)] ?? 'A change in Google';
  // The security history isn't sent Google's code.
  const code = metadata.code ? ` (${String(metadata.code)}${metadata.reason ? `, ${String(metadata.reason)}` : ''})` : '';
  // Google gave no readable answer and didn't show the change when read again: nobody can say whether it was done.
  if (metadata.result === 'UNKNOWN') return `${tried}: not confirmed (no answer from Google)`;
  if (metadata.result === 'FAILED') return `${tried} didn’t work${code}, nothing changed`;
  // Section 83: Google already had it as asked (added or removed by hand): nothing changed there.
  if (metadata.already === true && (metadata.action === 'GROUP_ADD' || metadata.action === 'GROUP_REMOVE')) return metadata.action === 'GROUP_ADD' ? 'Already in the Dispatch group in Google' : 'Already out of the Dispatch group in Google';
  if (metadata.result === 'PARTLY') return `${tried}: done in part, ${String(metadata.failed ?? 'a part').toLowerCase().replace(/_/g, ' ')} didn’t work${code}`;
  const skipped = Array.isArray(metadata.skipped) ? metadata.skipped.map(part => SKIPPED_WORDS[String(part)] ?? String(part).toLowerCase()) : [];
  return skipped.length ? `${what} (Google refused the ${skipped.join(', ')}: skipped)` : what;
}
