// Section 67 part 2: words for System health. Anything the page doesn't know shows as recorded, never as code.
export const OUTBOX: Record<string, string> = { STAFF: 'Staff alerts', APPLICANT: 'Applicant updates', GROUPS: 'Telegram groups', SAFETY: 'Safety reminders', ANNOUNCEMENTS: 'Announcements' };
export const JOB: Record<string, { label: string; every: string }> = {
  TELEGRAM_READ: { label: 'Reading Telegram', every: 'Every 30 seconds, or kept open' },
  STAFF_ALERTS: { label: 'Staff alerts', every: 'Every 2 minutes' },
  APPLICANT_UPDATES: { label: 'Applicant updates', every: 'Every 2 minutes' },
  TELEGRAM_GROUPS: { label: 'Telegram group messages', every: 'Every minute' },
  ANNOUNCEMENTS: { label: 'Announcements', every: 'Every minute' },
  LEAVING: { label: 'Last days, leave and overdue removals', every: 'Every 10 minutes' },
  SAFETY_REMINDERS: { label: 'Safety reminders', every: 'Every 10 minutes' },
  INSURANCE_REMINDERS: { label: 'Insurance reminders', every: 'Every hour' },
  RETENTION: { label: 'Keeping records', every: 'Every hour' },
  SIGNED_COPIES_APPLICANTS: { label: 'Saving new hires’ signed copies', every: 'Every 2 minutes' },
  SIGNED_COPIES_DRIVERS: { label: 'Saving drivers’ signed copies', every: 'Every 2 minutes' },
  SCAN_SWEEPER: { label: 'Clearing leftover files', every: 'Every 6 hours' },
  CLAIM_VIDEOS: { label: 'Keeping claim videos', every: 'Every minute' },
  HELP_REQUESTS: { label: 'Help requests: closing ones nobody answered', every: 'Every 10 minutes' },
  GOOGLE_READ: { label: 'Reading Google Workspace', every: 'Every hour, 7 AM to 7 PM Eastern' },
  REMOVAL_FOLLOW_UPS: { label: 'Follow-ups after removals: catching up', every: 'Every hour' },
  GOOGLE_TRANSFERS: { label: 'Google: moving leavers’ Drive files', every: 'Every 15 minutes, 7 AM to 7 PM Eastern' },
};
export const TO: Record<string, string> = { SYSTEM_ADMIN: 'An administrator', DISPATCHER_MANAGER: 'A dispatch manager', IT_SPECIALIST: 'An IT specialist', TEAM_LEAD: 'A team lead',
  SAFETY_MANAGER: 'The Safety Director', SAFETY_LEAD: 'A Safety lead', SAFETY_STAFF: 'A Safety Manager', VIEWER: 'A View only account', GENERAL_MANAGER: 'A general manager',
  INSURANCE_CLAIMS_MANAGER: 'The claims manager', APPLICANT: 'An applicant', DRIVER: 'A driver', TEAM_GROUP: 'A team’s group', GROUP_IT: 'IT’s group', GROUP_SAFETY: 'Safety’s group',
  GROUP_DISPATCH_MANAGERS: 'Dispatch managers’ group', GROUP_ONBOARDING: 'Onboarding group', GROUP_TEAM: 'A team’s group' };
export const KIND: Record<string, string> = { SETUP_COMPLETE: 'Setup complete', REVIEW_WAITING: 'Application waiting for review', IT_SETUP_WAITING: 'IT setup waiting',
  IT_REMOVAL_WAITING: 'Removal waiting', IT_REMOVAL_SCHEDULED: 'Removal scheduled', IT_REMOVAL_DUE: 'Removal due', IT_REMOVAL_NOW: 'Remove access now', IT_LEAVE_SUSPEND: 'Leave: suspend',
  IT_LEAVE_RESTORE: 'Leave: restore', TRUCK_GROUP_CHANGE: 'Truck group change', LB_SEAT_WAITING: 'Load board seat waiting', LB_SEAT_ASKED: 'Load board seat asked',
  CLAIM_REPORT: 'Claim report', INSURANCE_EXPIRING: 'Insurance expiring', CLAIM_DUE: 'Claim date due', ACCIDENT_REPORTED: 'Accident reported', INCIDENT_ASKED: 'Accident to record', IT_SIGN_IN_WAITING: 'Team lead sign-in waiting', IT_ACCOUNT_WAITING: 'Account request waiting',
  IT_REMOVAL_OVERDUE: 'Removals overdue', IT_HELP_WAITING: 'Help request from Telegram', IT_HELP_URGENT: 'Urgent help request', IT_HELP_POSSIBLE: 'Possible request for IT', IT_HELP_PASSWORD: 'Password seen in a group', IT_OVERDUE_TO_GM: 'Removals overdue (GM)', EMERGENCY_SIGN_IN: 'Emergency administrator signed in',
  CHANGES_REQUESTED: 'Changes requested', APPROVED: 'Approved', REJECTED: 'Rejected', STAFF_BATCH: 'Daily or weekly summary', DRIVER_REMINDER: 'Document reminder', ANNOUNCEMENT: 'Announcement' };
// Safe failure codes, in words.
export const WHY: Record<string, string> = { MAX_ATTEMPTS: 'Gave up after 5 tries', FORBIDDEN: 'The bot was blocked or removed', NOT_CONNECTED: 'Not connected to Telegram',
  INACTIVE: 'Account turned off', TIMEOUT: 'Timed out', NETWORK: 'Couldn’t reach the service', RATE_LIMITED: 'Too many messages at once', SERVER: 'The service had an error',
  EAUTH: 'Email sign-in refused', EENVELOPE: 'Email address refused', EMESSAGE: 'Email refused', UNCONFIRMED: 'May have landed; not sure', NOT_FOUND: 'Chat not found',
  HTTP_403: 'Not allowed (check the service account’s role)', TOKEN_HTTP_400: 'Google refused the key', BAD_KEY: 'The key can’t sign in', BAD_ANSWER: 'An unexpected answer', HTTP_5XX: 'The service had an error' };
