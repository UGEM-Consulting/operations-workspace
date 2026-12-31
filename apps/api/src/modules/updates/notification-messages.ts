import { renderEmail } from '../email/layout';

/**
 * Sent to a new hire when IT finishes the setup checklist. Like decision updates it names no person and carries no
 * company address, phone number or employment detail: the new hire learns those from the invitations themselves.
 */
export function setupCompleteMessage() {
  const paragraphs = [
    'IT has finished setting up your UGEM work accounts.',
    'Look for an invitation email from Google in your personal inbox and follow its steps to sign in to your company email. If you don’t see it within 15 minutes, check your Spam folder.',
    'Your manager or team lead will contact you about your first day.',
  ];
  return { ...renderEmail({ subject: 'Your UGEM work accounts are ready', paragraphs }), telegram: paragraphs.join('\n\n') };
}

/** Telegram alerts for staff: what is waiting and a link to it. The link opens nothing without signing in. */
const STAFF_ALERTS = {
  REVIEW_WAITING: 'An application is waiting for your review in UGEM Workspace.',
  IT_SETUP_WAITING: 'A new IT setup checklist is waiting in UGEM Workspace.',
  IT_REMOVAL_WAITING: 'A dispatcher has left. Their accounts are waiting to be removed in UGEM Workspace.',
  IT_REMOVAL_SCHEDULED: 'A dispatcher is leaving. Their accounts are scheduled for removal in UGEM Workspace.',
  IT_REMOVAL_DUE: 'A dispatcher’s last day is today. Remove their accounts at the end of the day in UGEM Workspace.',
  IT_REMOVAL_NOW: 'A manager asked to remove a dispatcher’s accounts now in UGEM Workspace.',
  // Leave (section 35, approved 2026-11-11): like the others, they name no one.
  IT_LEAVE_SUSPEND: 'Someone is going on leave. Open their leave checklist in UGEM Workspace: from their first day away, sign them out and set up forwarding or an auto-reply, keeping their email active.',
  IT_LEAVE_RESTORE: 'Someone is back from leave. Restore their accounts in UGEM Workspace.',
  // Telegram groups (section 34, approved 2026-11-16): to the driver's Safety Manager; names no one.
  TRUCK_GROUP_CHANGE: 'A truck’s Telegram group needs a change in UGEM Workspace.',
  // Load board seats (section 48): to IT, and to a dispatch manager for a team lead's ask. They name no one.
  LB_SEAT_WAITING: 'A load board seat is waiting to be added, moved or ended in UGEM Workspace.',
  LB_SEAT_ASKED: 'A team lead asks for a load board seat in UGEM Workspace.',
  // Claims from Telegram (section 50): to the insurance and claims manager; names no one and quotes nothing.
  CLAIM_REPORT: 'A claim report came in from Telegram in UGEM Workspace.',
  // COI and policy reminders (section 50): 30 and 7 days before and on the day; names no company or insurer.
  INSURANCE_EXPIRING: 'A COI or insurance policy expires soon, or has expired, in UGEM Workspace.',
  // IT people (the user's decision 2026-12-09): names no one, like the other IT alerts.
  IT_SIGN_IN_WAITING: 'A team lead sign-in is waiting to be created or turned off in UGEM Workspace.',
  IT_ACCOUNT_WAITING: 'A company account is waiting to be closed, or a move’s new accounts to be set up, in UGEM Workspace.',
  // Section 69: help requests from Telegram; names no one and quotes nothing.
  IT_HELP_WAITING: 'Someone asked IT for help in Telegram. It is waiting in UGEM Workspace.',
  IT_HELP_URGENT: 'Urgent: someone mentioned IT in Telegram and something is broken. It is waiting in UGEM Workspace.',
  // Section 74: counted (and the group named) when sent; these are never sent as they are.
  IT_HELP_POSSIBLE: 'A possible request for IT from a group message is waiting in UGEM Workspace.',
  IT_HELP_PASSWORD: 'A group message looked like a password or a sign-up link. The bot didn’t keep it.',
  // Section 67 (decided Dec 9, 2026): to every other active administrator, each time the emergency account signs in.
  EMERGENCY_SIGN_IN: 'The emergency administrator account just signed in to UGEM Workspace. If you didn’t expect that, check Security now.',
  // Section 92 slice 4: to every active everyday administrator, whoever did it and whoever it is about included; names no one.
  ADMIN_CHANGED: 'An administrator account in UGEM Workspace was just added or changed. If you didn’t expect that, check Security now.',
  // Section 56: to Safety (the driver's Safety Manager, else the Safety Director and the GM, or Safety's group); they name no one.
  ACCIDENT_REPORTED: 'An accident was reported from a truck’s Telegram group or a claim. Record it as an incident in UGEM Workspace if it is one.',
  INCIDENT_ASKED: 'Insurance asks Safety to record an accident for a driver in UGEM Workspace.',
  // Built when sent from the claim's number and date (claimDueMessage); never sent as it is.
  CLAIM_DUE: 'A claim date is close in UGEM Workspace.',
  // Section 98: built when sent, with the recovery's number and city (recoveryPersonMessage); never sent as they are.
  LR_NEW: 'There is a new load recovery in UGEM Workspace.',
  LR_DELIVERED: 'A recovered load was delivered in UGEM Workspace.',
  LR_NOT_DELIVERED: 'A load in recovery was not delivered in UGEM Workspace.',
  // Counted when sent (overdueMessage); these are never sent as they are.
  IT_REMOVAL_OVERDUE: 'Removals are past their day in UGEM Workspace.',
  IT_OVERDUE_TO_GM: 'Removals are a full day overdue in UGEM Workspace.',
};
export type StaffAlertKind = keyof typeof STAFF_ALERTS;
/**
 * The business-morning count of removals still open after their day (to IT people), or a full day overdue (to the GM, cover
 * while IT is away). How many, and since when; never who.
 */
export function overdueMessage(kind: 'IT_REMOVAL_OVERDUE' | 'IT_OVERDUE_TO_GM', overdue: { count: number; oldest: string | null }, url: string) {
  const many = overdue.count === 1 ? '1 removal of a leaving person’s access is' : `${overdue.count} removals of leaving people’s access are`;
  const since = overdue.oldest ? ` The oldest was due ${new Date(`${overdue.oldest}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}.` : '';
  const text = kind === 'IT_REMOVAL_OVERDUE' ? `${many} past their day in UGEM Workspace.${since}`
    : `${many} more than a day overdue in UGEM Workspace.${since} IT may be away: check with them, or ask an administrator to cover.`;
  return `${text}

${url}`;
}
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/**
 * Section 56: the claims manager's reminders. Only the claim number and the date: never the driver, the other party, amounts or what
 * happened. daysLeft is today's count (negative once past).
 */
export function claimDueMessage(due: { kind: 'CLAIM_RESPOND' | 'CLAIM_FOOTAGE'; number: string; dueOn: string; daysLeft: number }, url: string) {
 if (due.kind === 'CLAIM_FOOTAGE') return `Save the footage: a new claim about an accident or our truck, ${due.number}. Save the dashcam and ELD footage before it is recorded over, then mark it saved on the claim in UGEM Workspace.\n\n${url}`;
 const when = due.daysLeft > 1 ? `in ${due.daysLeft} days` : due.daysLeft === 1 ? 'tomorrow' : due.daysLeft === 0 ? 'today' : `${-due.daysLeft} ${due.daysLeft === -1 ? 'day' : 'days'} ago`;
 return `${due.daysLeft <= 0 ? 'A claim date is today or past' : 'A claim date is close'} in UGEM Workspace.\n${due.number}: respond by ${shortDay(due.dueOn)} (${when}).\n\n${url}`;
}
export function staffAlertMessage(kind: StaffAlertKind, url: string) { return `${STAFF_ALERTS[kind]}\n\n${url}`; }
