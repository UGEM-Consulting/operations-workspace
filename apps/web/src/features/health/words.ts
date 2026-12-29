// Section 67 part 2: words for System health. Anything the page doesn't know shows as recorded, never as code.
export const OUTBOX: Record<string, string> = { STAFF: 'Staff alerts', APPLICANT: 'Applicant updates', GROUPS: 'Telegram groups', SAFETY: 'Safety reminders', ANNOUNCEMENTS: 'Announcements' };
export const JOB: Record<string, { label: string; every: string }> = {
  SENDING_EMAIL: { label: 'Sending email', every: 'Checked every 10 minutes' },
  TELEGRAM_READ: { label: 'Reading Telegram', every: 'Every 30 seconds, or kept open' },
  STAFF_ALERTS: { label: 'Staff alerts', every: 'Every 2 minutes' },
  APPLICANT_UPDATES: { label: 'Applicant updates', every: 'Every 2 minutes' },
  TELEGRAM_GROUPS: { label: 'Telegram group messages', every: 'Every minute' },
  ANNOUNCEMENTS: { label: 'Announcements', every: 'Every minute' },
  LEAVING: { label: 'Last days, leave and overdue removals', every: 'Every 10 minutes' },
  SAFETY_REMINDERS: { label: 'Safety reminders', every: 'Every 10 minutes' },
  INSURANCE_REMINDERS: { label: 'Insurance reminders', every: 'Every hour' },
  RETENTION: { label: 'Keeping records', every: 'Mondays, checked every hour' },
  SIGNED_COPIES_APPLICANTS: { label: 'Saving new hires’ signed copies', every: 'Every 2 minutes' },
  SIGNED_COPIES_DRIVERS: { label: 'Saving drivers’ signed copies', every: 'Every 2 minutes' },
  SCAN_SWEEPER: { label: 'Clearing leftover files', every: 'Every 6 hours' },
  CLAIM_VIDEOS: { label: 'Keeping claim videos', every: 'Every minute' },
  DATABASE_COPY: { label: 'Copying the database', every: 'Every night' },
  HELP_REQUESTS: { label: 'Help requests: closing ones nobody answered', every: 'Every 10 minutes' },
  GOOGLE_READ: { label: 'Reading Google Workspace', every: 'Every hour, 7 AM to 7 PM Eastern' },
  RC_READ: { label: 'Reading RingCentral', every: 'Every hour, 7 AM to 7 PM Eastern' },
  REMOVAL_FOLLOW_UPS: { label: 'Follow-ups after removals: catching up', every: 'Every hour' },
  GOOGLE_TRANSFERS: { label: 'Google: moving leavers’ Drive files', every: 'Every 15 minutes, 7 AM to 7 PM Eastern' },
};
// Section 90: a job's state, as the API decides it (health/job-states.ts). NOT_RECORDED is only an older API's.
export const STATE: Record<string, { label: string; tone: 'danger' | 'success' | 'neutral' }> = {
  FAILING: { label: 'Failing', tone: 'danger' }, LATE: { label: 'Late', tone: 'danger' }, LOST_SETUP: { label: 'No longer set up', tone: 'danger' }, NOT_SET_UP: { label: 'Not set up', tone: 'neutral' },
  OFF: { label: 'Off', tone: 'neutral' }, NOTHING_YET: { label: 'Nothing to do yet', tone: 'neutral' }, WORKING: { label: 'Working', tone: 'success' }, NOT_RECORDED: { label: 'Not recorded', tone: 'neutral' } };
/** What a job that isn't set up is missing, with its verb: "set up" or "set up any more" follows. */
const BOT = 'The Telegram bot isn’t', SEND = 'Neither email nor the Telegram bot is', STORAGE = 'File storage isn’t', GOOGLE_KEY = 'The Google key isn’t';
export const MISSING: Record<string, string> = { SENDING_EMAIL: 'Email isn’t', TELEGRAM_READ: BOT, TELEGRAM_GROUPS: BOT, ANNOUNCEMENTS: BOT, STAFF_ALERTS: SEND, APPLICANT_UPDATES: SEND, SAFETY_REMINDERS: SEND,
  SIGNED_COPIES_APPLICANTS: STORAGE, SIGNED_COPIES_DRIVERS: STORAGE, SCAN_SWEEPER: STORAGE, CLAIM_VIDEOS: STORAGE, DATABASE_COPY: 'The nightly copy isn’t', GOOGLE_READ: GOOGLE_KEY, GOOGLE_TRANSFERS: GOOGLE_KEY };
/** Why a job is failing when no failure code says it; the setting some of these name follows as a link. */
export const REASON: Record<string, string> = { KEY_REFUSED: 'Google refused the key. Replace it in', KEY_UNREADABLE: 'Its key can’t be opened on this server. Replace it in',
  KEY_NOT_TESTED: 'The new key hasn’t been tested. Test it in', RC_REFUSED: 'RingCentral refused its credentials. Replace them in', RC_UNREADABLE: 'Its RingCentral credentials can’t be opened on this server. See what to do in',
  RC_NOT_TESTED: 'The RingCentral credentials haven’t passed a test. Test them in', NO_STAFF_SENDER: 'Staff sign-in codes have no sender' };
const LATE = { means: 'The job hasn’t finished a run when it should have, so its work is waiting.', todo: 'If the server just restarted, wait 15 minutes. If it doesn’t finish soon, restart the API service on Render, which starts every job again.' };
/** The problems a job can have that no failure code says, for What these problems mean. */
export const JOB_HELP: Record<string, { title: string; means: string; todo: string }> = {
  LATE: { title: 'Late', ...LATE },
  LATE_TELEGRAM: { title: 'Late', means: LATE.means, todo: `${LATE.todo} For Reading Telegram, don’t wait: Telegram keeps unread messages for about a day.` },
  LATE_COPY: { title: 'Late: Copying the database', means: 'The job hasn’t recorded a finished run for 36 hours, so there may be no new copy.', todo: 'Open the job on Render and read its last run. Restarting the API doesn’t help: this job runs by itself.' },
  LOST_SETUP: { title: 'No longer set up', means: 'The server no longer has the setting this job needs, so its work has stopped.', todo: 'Check the API’s secret settings on Render. A deploy may have lost one. Then restart the API service.' },
  KEY_UNREADABLE: { title: 'The key can’t be opened', means: 'The MC’s Google key is stored locked, and this server can’t unlock it, so its Google isn’t read.', todo: 'If other MCs say the same, check GOOGLE_KEYS_ENCRYPTION_KEY in the API’s secret settings on Render. If it’s only this one, use Replace key in Settings › Google Workspace.' },
  KEY_NOT_TESTED: { title: 'The new key hasn’t been tested', means: 'Google is read again only once a test of the new key passes.', todo: 'Open the MC’s connection in Settings › Google Workspace and use Test connection.' },
  RC_REFUSED: { title: 'RingCentral refused the sign-in', means: 'RingCentral no longer accepts the MC’s credentials, so reading its RingCentral is paused.', todo: 'Open the MC’s connection in Settings › RingCentral and use Replace credentials.' },
  RC_UNREADABLE: { title: 'The RingCentral credentials can’t be opened', means: 'The MC’s RingCentral credentials are stored locked, and this server can’t unlock them, so its RingCentral isn’t read.', todo: 'If other MCs say the same, check RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s secret settings on Render. If it’s only this one, use Replace credentials on its page in Settings › RingCentral.' },
  RC_NOT_TESTED: { title: 'The RingCentral credentials haven’t passed a test', means: 'The MC’s RingCentral is read again only once a test of its credentials passes.', todo: 'Open the MC’s connection in Settings › RingCentral and use Test connection.' },
  NO_STAFF_SENDER: { title: 'Staff sign-in codes have no sender', means: 'Email works, but staff who get their sign-in code by email can’t sign in without a recovery code.', todo: 'Add the sender for staff codes (STAFF_EMAIL_FROM) in the API’s secret settings on Render, then restart the API service.' },
  DIDNT_FINISH: { title: 'Didn’t finish on Monday', means: 'The weekly deleting started but didn’t finish, usually because the server stopped. Some records past their time may still be here. Nothing was deleted that shouldn’t be.', todo: 'Nothing: it carries on next Monday. If it happens again, check whether the server restarts early on Mondays.' },
};
/** What waiting messages need, for What these problems mean (section 93). */
export const WAITING_HELP: Record<'WAITING' | 'NO_BOT' | 'NO_EMAIL', { title: string; means: string; todo: string }> = {
  WAITING: { title: 'Waiting', means: 'The message should have gone within minutes. It isn’t lost: it goes by itself if it is still needed.', todo: 'Look at its job under Background jobs. If it is Failing or Late, follow what this page says about that. If it says Working, wait an hour, then restart the API service on Render.' },
  NO_BOT: { title: 'Telegram isn’t set up', means: 'Messages to groups wait until it is. Alerts to people are skipped and aren’t sent later.', todo: 'Check the Telegram settings in the API’s secret settings on Render, then restart the API service. If a group shouldn’t get messages any more, unlink it in Admin › Telegram.' },
  NO_EMAIL: { title: 'Email isn’t set up', means: 'Emails that were already waiting go once it is. New ones are skipped and aren’t sent later.', todo: 'Check the email settings in the API’s secret settings on Render, then restart the API service.' },
};
/** Who a line of several waiting messages is for; who isn't here is one group or person, and says so in TO. */
export const TO_MANY: Record<string, string> = { SYSTEM_ADMIN: 'Administrators', DISPATCHER_MANAGER: 'Dispatch managers', IT_SPECIALIST: 'IT specialists', TEAM_LEAD: 'Team leads', SAFETY_LEAD: 'Safety leads',
  SAFETY_STAFF: 'Safety Managers', VIEWER: 'View only accounts', RECOVERY_MANAGER: 'Recovery managers', GENERAL_MANAGER: 'General managers', APPLICANT: 'Applicants', DRIVER: 'Drivers', TEAM_GROUP: 'Teams’ groups', GROUP_TEAM: 'Teams’ groups' };
export const TO: Record<string, string> = { SYSTEM_ADMIN: 'An administrator', DISPATCHER_MANAGER: 'A dispatch manager', IT_SPECIALIST: 'An IT specialist', TEAM_LEAD: 'A team lead',
  SAFETY_MANAGER: 'The Safety Director', SAFETY_LEAD: 'A Safety lead', SAFETY_STAFF: 'A Safety Manager', VIEWER: 'A View only account', GENERAL_MANAGER: 'A general manager',
  INSURANCE_CLAIMS_MANAGER: 'The claims manager', RECOVERY_MANAGER: 'A recovery manager', APPLICANT: 'An applicant', DRIVER: 'A driver', TEAM_GROUP: 'A team’s group', GROUP_IT: 'IT’s group', GROUP_SAFETY: 'Safety’s group',
  GROUP_DISPATCH_MANAGERS: 'Dispatch managers’ group', GROUP_ONBOARDING: 'Onboarding group', GROUP_LOAD_RECOVERY: 'Load recovery group', GROUP_TEAM: 'A team’s group' };
export const KIND: Record<string, string> = { SETUP_COMPLETE: 'Setup complete', REVIEW_WAITING: 'Application waiting for review', IT_SETUP_WAITING: 'IT setup waiting',
  IT_REMOVAL_WAITING: 'Removal waiting', IT_REMOVAL_SCHEDULED: 'Removal scheduled', IT_REMOVAL_DUE: 'Removal due', IT_REMOVAL_NOW: 'Remove access now', IT_LEAVE_SUSPEND: 'Leave: suspend',
  IT_LEAVE_RESTORE: 'Leave: restore', TRUCK_GROUP_CHANGE: 'Truck group change', LB_SEAT_WAITING: 'Load board seat waiting', LB_SEAT_ASKED: 'Load board seat asked',
  CLAIM_REPORT: 'Claim report', INSURANCE_EXPIRING: 'Insurance expiring', CLAIM_DUE: 'Claim date due', ACCIDENT_REPORTED: 'Accident reported', INCIDENT_ASKED: 'Accident to record', IT_SIGN_IN_WAITING: 'Team lead sign-in waiting', IT_ACCOUNT_WAITING: 'Account request waiting',
  IT_REMOVAL_OVERDUE: 'Removals overdue', IT_HELP_WAITING: 'Help request from Telegram', IT_HELP_URGENT: 'Urgent help request', IT_HELP_POSSIBLE: 'Possible request for IT', IT_HELP_PASSWORD: 'Password seen in a group', IT_OVERDUE_TO_GM: 'Removals overdue (GM)', EMERGENCY_SIGN_IN: 'Emergency administrator signed in', ADMIN_CHANGED: 'Administrator added or changed',
  CHANGES_REQUESTED: 'Changes requested', APPROVED: 'Approved', REJECTED: 'Rejected', STAFF_BATCH: 'Daily or weekly summary', DRIVER_REMINDER: 'Document reminder', ANNOUNCEMENT: 'Announcement', SAFETY_DAILY: 'Safety reminders (daily)', SAFETY_WEEKLY: 'Safety weekly summary', INSURANCE_EXPIRING_COI: 'COI expiring',
  ONB_REVIEW: 'Onboarding: waiting for review', ONB_APPROVED: 'Onboarding: approved', ONB_SETUP_DONE: 'Onboarding: IT setup finished', ONB_LEAVING: 'Offboarding: leaving', ONB_LAST_DAY: 'Offboarding: last day', ONB_REMOVED: 'Offboarding: accounts removed',
  LR_NEW: 'Load recovery started', LR_DELIVERED: 'Load recovery: delivered', LR_NOT_DELIVERED: 'Load recovery: not delivered' };
// Safe failure codes, in words: every one a message (the API's MESSAGE_REASONS) or a job can record. whyWords adds the code to one that isn't here.
export const WHY: Record<string, string> = { MAX_ATTEMPTS: 'Gave up after 5 tries', FORBIDDEN: 'The bot was blocked or removed', NOT_CONNECTED: 'Not connected to Telegram',
  INACTIVE: 'Account turned off', TIMEOUT: 'Timed out', NETWORK: 'Couldn’t reach the service', RATE_LIMITED: 'Too many messages at once', SERVER: 'The service had an error',
  EAUTH: 'Email sign-in refused', EENVELOPE: 'Email address refused', EMAIL_REFUSED: 'The email server refused the message', EMESSAGE: 'The email server refused the message',
  ECONNECTION: 'Couldn’t reach the service', ETIMEDOUT: 'Couldn’t reach the service', EDNS: 'Couldn’t reach the service', ESOCKET: 'Couldn’t reach the service', ETLS: 'Couldn’t reach the service',
  EPROTOCOL: 'An unexpected answer', SEND_FAILED: 'Something went wrong', UNCONFIRMED: 'May have landed; not sure', NOT_FOUND: 'Chat not found',
  HTTP_400: 'Google refused the request', TOKEN_HTTP_403: 'Google refused the key', TOKEN_HTTP_404: 'Google refused the key', TOKEN_HTTP_429: 'Google asked us to slow down', RC_400: 'RingCentral refused the request', RC_TOKEN_404: 'RingCentral refused the sign-in',
  HTTP_403: 'Not allowed by Google', TOKEN_HTTP_400: 'Google refused the key', BAD_KEY: 'The key can’t sign in', BAD_ANSWER: 'An unexpected answer', HTTP_5XX: 'The service had an error',
  CONFLICT: 'Something else is reading with this bot', UNKNOWN_TABLE: 'Stopped: a new kind of record it doesn’t know', FILES_WITHOUT_RECORDS: 'Stopped: too many files have no record', HTTP_401: 'Google refused the sign-in', HTTP_404: 'Not found in Google', HTTP_429: 'Google asked us to slow down', TOO_MANY_MEMBERS: 'More group members than one read covers', FAILED: 'Something went wrong',
  TOO_MANY_USERS: 'More Google users than one read covers', RC_401: 'RingCentral refused the sign-in', RC_TOKEN_400: 'RingCentral refused the sign-in', RC_TOKEN_401: 'RingCentral refused the sign-in',
  RC_403: 'Not allowed by RingCentral', RC_TOKEN_403: 'Not allowed by RingCentral', RC_404: 'Not found in RingCentral', RC_429: 'RingCentral asked us to slow down', RC_TOKEN_429: 'RingCentral asked us to slow down',
  RC_5XX: 'RingCentral had an error', RC_TOKEN_5XX: 'RingCentral had an error', TOO_MANY_PAGES: 'More RingCentral users than one read covers', FILTER_IGNORED: 'RingCentral sent more than the listed test users',
  TOKEN_HTTP_401: 'Google refused the key', TOKEN_HTTP_5XX: 'The service had an error', NO_GROUP: 'The Dispatch group isn’t named', NO_DRIVE_TRANSFER: 'Google offers no Drive transfer', NOT_LISTED: 'No test user is listed for staging', BUSY: 'It was being read already', KEY_UNREADABLE: 'The stored key can’t be opened',
  NOT_SET_UP: 'Not set up', NOT_SAVED: 'Some messages couldn’t be saved', REJECTED: 'Telegram refused the request', DISABLED: 'Telegram or email wasn’t set up', UNLINKED: 'The group isn’t linked any more', WAS_INACTIVE: 'Account was turned off then',
  NO_ADDRESS: 'No address to send to', NOT_RECIPIENT: 'No longer someone this goes to', NO_LONGER_DUE: 'No longer needed', NO_LONGER_TRUE: 'No longer true', TAKEN_BACK: 'Taken back', RENEWED: 'Already renewed', CHANGED: 'The date was changed',
  WAITING: 'A new scan is waiting for its check', CLOSED: 'Nothing left to say', NOT_MODIFIED: 'Nothing to change', TOO_LARGE: 'The file is too large', NO_MESSAGE: 'The message is gone',
  DB_COPY_FAILED: 'The database couldn’t be copied', DB_COPY_EMPTY: 'The copy came out empty or damaged', DB_COPY_UNLOCKED: 'The copy can’t be locked', DB_COPY_REFUSED: 'Google Cloud refused the copy' };
/** Codes that are one problem under another name (section 93): explained once, under the name FAILURE_HELP has. EMESSAGE is from before EMAIL_REFUSED. */
export const SAME_PROBLEM: Record<string, string> = { KEY_REFUSED: 'TOKEN_HTTP_400', TOKEN_HTTP_401: 'TOKEN_HTTP_400', TOKEN_HTTP_403: 'TOKEN_HTTP_400', TOKEN_HTTP_404: 'TOKEN_HTTP_400', TOKEN_HTTP_429: 'HTTP_429', TOKEN_HTTP_5XX: 'HTTP_5XX', EMESSAGE: 'EMAIL_REFUSED', ECONNECTION: 'NETWORK', ETIMEDOUT: 'NETWORK', EDNS: 'NETWORK', ESOCKET: 'NETWORK', ETLS: 'NETWORK', EPROTOCOL: 'BAD_ANSWER', SEND_FAILED: 'FAILED' };
/**
 * Section 68 part 4 (FailureWordsScreen), built as section 76 slice 5: for each failure code, what it means and what to do, written
 * once and kept with the code. No Claude: always right, free, and nothing is sent anywhere. What a message needs that a job
 * doesn't is in MESSAGE_HELP: a job runs again by itself, a message that failed doesn't.
 */
export const FAILURE_HELP: Record<string, { means: string; todo: string }> = {
  FORBIDDEN: { means: 'Telegram refused the message: the bot is no longer in the group, or the person blocked it. Nothing more is sent there.', todo: 'Add the bot back to the group and link it again in Admin › Telegram, or ask the person to unblock the bot and press Start.' },
  NOT_CONNECTED: { means: 'The person or group has no Telegram linked to the workspace, so there was nowhere to send it.', todo: 'Ask them to connect Telegram: staff do it in Account security. Some staff alerts can go to a group instead: see Where each alert goes in Admin › Telegram.' },
  INACTIVE: { means: 'The account it was for is turned off, so nothing is sent to it.', todo: 'Nothing, unless the account should be on: turn it back on in Staff accounts.' },
  WAS_INACTIVE: { means: 'The account it was for was turned off when its turn came. It is on again now.', todo: 'Use Try again if it’s offered.' },
  NO_ADDRESS: { means: 'There was no email address to send it to when its turn came.', todo: 'Add the missing email address, then use Try again if it’s offered.' },
  REJECTED: { means: 'Telegram refused what the bot asked. For Reading Telegram, that is usually a wrong or changed bot token.', todo: 'Check the bot’s token in the API’s secret settings on Render, then restart the API service.' },
  DISABLED: { means: 'Telegram or email wasn’t set up when the message’s turn came, so it couldn’t go.', todo: 'Look at Set up on this page. Once it is set up, use Try again if it’s offered.' },
  UNLINKED: { means: 'The group isn’t linked to the workspace any more, or the bot was removed from it, so there was nowhere to send it.', todo: 'If the group should get messages, link it again in Admin › Telegram.' },
  NOT_SAVED: { means: 'Telegram was read, but some messages couldn’t be saved, so they are read again.', todo: 'Usually nothing: the next run tries again. If it keeps happening, check the server’s logs.' },
  NOT_RECIPIENT: { means: 'When its turn came, the person was no longer someone this goes to (their role or team changed).', todo: 'Nothing: the right people got their own copy.' },
  NO_LONGER_DUE: { means: 'What it was about was already done or cancelled by the time it was sent, so it was dropped on purpose.', todo: 'Nothing.' },
  MAX_ATTEMPTS: { means: 'It was tried 5 times and failed each time: over about an hour, or a few minutes for a group.', todo: 'Look at Background jobs for a problem with Telegram or email. Once that is fixed, use Try again if it’s offered.' },
  TIMEOUT: { means: 'The service didn’t answer in time. It may be slow or briefly down.', todo: 'Usually nothing: the next run tries again. If it keeps happening, check the service’s status.' },
  NETWORK: { means: 'The server couldn’t reach the service at all.', todo: 'Usually brief. If it lasts more than an hour, check the service’s status and the server’s logs.' },
  SERVER: { means: 'The service answered with an error of its own.', todo: 'Usually brief; the next run tries again.' },
  HTTP_5XX: { means: 'The service answered with an error of its own.', todo: 'Usually brief; the next run tries again.' },
  RATE_LIMITED: { means: 'Telegram asked the bot to slow down: too many messages at once.', todo: 'Usually nothing: the next run tries again.' },
  UNCONFIRMED: { means: 'The message may have arrived, but Telegram’s answer was lost, so it isn’t sent twice.', todo: 'Ask whether it arrived; send it yourself if not.' },
  NOT_FOUND: { means: 'Telegram doesn’t know that chat any more: the group was deleted or turned into a supergroup.', todo: 'Link the group again in Admin › Telegram.' },
  EAUTH: { means: 'The email server refused the workspace’s sign-in. While it does, no email goes out: sign-in codes, applicants’ and drivers’ codes, updates and reminders.',
    todo: 'If Sending email doesn’t say Email sign-in refused, this is already fixed: use Try again if it’s offered. If it does, make a new app password for the sending account in Google, put it in the API’s secret settings on Render, then restart the API service. Until then, staff who get their code by email can sign in with a recovery code.' },
  EENVELOPE: { means: 'The email server refused the address, usually because it doesn’t exist.', todo: 'Correct the person’s email address, then use Try again if it’s offered.' },
  EMAIL_REFUSED: { means: 'It accepts the sign-in but not the email. Google does this when the account has sent too many emails in a day, or may not send from that address.',
    todo: 'Look at the sending account in Google Admin. A daily limit ends by itself within 24 hours. If you’ve fixed it, an email that goes clears Failing: use Try again on a message if one offers it.' },
  HTTP_403: { means: 'Google refused: the service account isn’t allowed to do it. Google can also answer this for a Dispatch group email that doesn’t exist.', todo: 'For Reading Google Workspace, first check the Dispatch group’s email in Settings › Google Workspace. If it’s right, check the service account’s role and domain-wide delegation in Google Admin, as Settings › Google Workspace describes.' },
  TOKEN_HTTP_400: { means: 'Google refused the service account’s key.', todo: 'Make a new key in Google Cloud. For the main company, replace it in the API’s secret settings on Render. For another MC, use Replace key in Settings › Google Workspace.' },
  BAD_KEY: { means: 'The service account’s key can’t be used to sign in.', todo: 'Make a new key in Google Cloud. For the main company, replace it in the API’s secret settings on Render. For another MC, use Replace key in Settings › Google Workspace.' },
  HTTP_404: { means: 'Google couldn’t find what the job asked for: the domain, the Dispatch group, or a transfer of someone’s Drive files.', todo: 'For Reading Google Workspace, check the domain and the Dispatch group’s email in Settings › Google Workspace. For leavers’ Drive files, open the removal and check the transfer in Google Admin.' },
  CONFLICT: { means: 'Only one program at a time can read a bot’s messages, and something else has been reading with this bot for at least 5 minutes. Messages, taps and connect links may be missed.', todo: 'Find the other program using this bot’s token (another copy of the workspace, or a different tool) and stop it, or give it its own bot. A webhook set on this bot does the same: remove it.' },
  UNKNOWN_TABLE: { means: 'The workspace has a new kind of record this job doesn’t know yet, so nothing was deleted, to be safe.', todo: 'Ask whoever maintains the workspace to add the new kind of record to this job. It tries again next Monday.' },
  FILES_WITHOUT_RECORDS: { means: 'Too many of the stored files have no record in this database, so nothing was deleted, to be safe. The database may be empty, restored from an older backup, or not the one these files belong to.', todo: 'Don’t delete any files yourself. Ask whoever maintains the workspace to check which database and which file storage the API uses on Render. If both are right, for example after restoring a backup, they go through the files with no record by hand. The job checks again every 6 hours.' },
  DB_COPY_FAILED: { means: 'The job reached the database but couldn’t finish the copy, so nothing was sent.', todo: 'Open the job on Render and read its last run. After a database upgrade, the job’s own tools need the same upgrade.' },
  DB_COPY_EMPTY: { means: 'The copy couldn’t be read back, or had no staff accounts in it, so it wasn’t sent. The earlier copies weren’t changed.', todo: 'First check that the workspace itself opens and its records are there. Then check that the job on Render uses the same database as the API.' },
  DB_COPY_UNLOCKED: { means: 'The job needs the public keys of two different people and doesn’t have both, or the locking failed, so nothing was sent.', todo: 'Check the job’s settings on Render. The public keys are in the password manager.' },
  DB_COPY_REFUSED: { means: 'The database was copied and locked, but Google Cloud didn’t accept it. The workspace can’t see whether the earlier copies are still there.', todo: 'In Google Cloud, check that the copies’ bucket and the earlier copies are there, and that the job’s key still works. Then run the job by hand on Render.' },
  FAILED: { means: 'Something went wrong that has no code of its own.', todo: 'Usually nothing: the next run tries again. If it keeps happening, check the server’s logs.' },
  BAD_ANSWER: { means: 'The service answered with something the workspace didn’t expect.', todo: 'Usually brief; the next run tries again. If it keeps happening, check the server’s logs.' },
};
/** Section 93 slice 4: why an alert reached nobody, by the API's LOST_REASONS (health/reached-nobody.ts), and what to do. It isn't sent later, so nothing here offers Try again. */
const OPEN_PAGES = 'Open the page beside each alert and check what is new or due from the last 7 days. The list shows only the latest time.';
export const LOST_HELP: Record<string, { title: string; means: string; todo: string }> = {
  NO_BOT: { title: 'Telegram wasn’t set up', means: 'The bot wasn’t set up when the alert was made, so it was skipped.', todo: OPEN_PAGES },
  NO_EMAIL: { title: 'Email wasn’t set up', means: 'Email wasn’t set up when the alert was made, so it was skipped.', todo: OPEN_PAGES },
  NOT_CONNECTED: { title: 'Not connected to Telegram', means: 'Nobody the alert is for has connected Telegram, and no group gets it.', todo: 'Ask them to connect Telegram in Account security. Some alerts can go to a group instead: see Where each alert goes in Admin › Telegram.' },
  NO_ADDRESS: { title: 'No address to send to', means: 'There was no email address to send it to.', todo: 'Add the missing email address, so the next one can go.' },
  UNLINKED: { title: 'The group isn’t linked any more', means: 'The group was unlinked before the alert went, and nobody else gets it.', todo: 'If the group should get alerts, link it again in Admin › Telegram.' },
};
/** An applicant or a driver whose message was skipped wasn't told anything, and the advice for staff doesn't fit them. */
export const TELL_APPLICANTS = 'Applicants under Alerts that reached nobody weren’t told about their application or setup, so contact them.';
export const TELL_DRIVERS = 'Drivers under Alerts that reached nobody weren’t reminded, so tell Safety to contact them.';
/** Where to look for what an alert was about: the list it was in when the alert was made (a scheduled removal moves on, on its day). The label is the page's own name. */
export const LOOK_AT: Record<'IT' | 'HELP' | 'REMOVALS' | 'SCHEDULED' | 'APPLICATIONS' | 'CHANGES' | 'APPROVED' | 'REJECTED' | 'DISPATCHERS' | 'ALL_DISPATCHERS' | 'CLAIMS' | 'REPORTS' | 'POLICIES' | 'COMPANY_DOCS' | 'DRIVERS' | 'EXPIRING' | 'SECURITY' | 'RECOVERY', { label: string; href: string }> = {
  IT: { label: 'IT tasks', href: '/it/tasks' }, HELP: { label: 'IT tasks', href: '/it/tasks?view=help' }, REMOVALS: { label: 'IT tasks', href: '/it/tasks?view=removal' }, SCHEDULED: { label: 'IT tasks', href: '/it/tasks?view=scheduled' },
  APPLICATIONS: { label: 'Applications', href: '/onboarding/applications' }, CHANGES: { label: 'Applications', href: '/onboarding/applications?status=CHANGES_REQUESTED' }, APPROVED: { label: 'Applications', href: '/onboarding/applications?status=APPROVED' },
  REJECTED: { label: 'Applications', href: '/onboarding/applications?status=REJECTED' }, DISPATCHERS: { label: 'Dispatchers', href: '/dispatch/dispatchers' }, ALL_DISPATCHERS: { label: 'Dispatchers', href: '/dispatch/dispatchers?status=ALL' }, CLAIMS: { label: 'Claims', href: '/insurance/claims' }, REPORTS: { label: 'From Telegram', href: '/insurance/claims/reports' },
  POLICIES: { label: 'Policies', href: '/insurance/policies' }, COMPANY_DOCS: { label: 'Company documents', href: '/insurance/company-documents' }, DRIVERS: { label: 'Drivers', href: '/safety/drivers' }, EXPIRING: { label: 'Expiring documents', href: '/safety/expiring' }, SECURITY: { label: 'Security', href: '/staff-security' }, RECOVERY: { label: 'Load recovery', href: '/load-recovery' },
};
export const PAGE_OF: Record<string, keyof typeof LOOK_AT> = { SETUP_COMPLETE: 'APPROVED', REVIEW_WAITING: 'APPLICATIONS', CHANGES_REQUESTED: 'CHANGES', APPROVED: 'APPROVED', REJECTED: 'REJECTED', ONB_REVIEW: 'APPLICATIONS', ONB_APPROVED: 'APPROVED',
  IT_SETUP_WAITING: 'IT', IT_LEAVE_SUSPEND: 'IT', IT_LEAVE_RESTORE: 'IT', LB_SEAT_WAITING: 'IT', IT_SIGN_IN_WAITING: 'IT', IT_ACCOUNT_WAITING: 'IT', ONB_SETUP_DONE: 'IT',
  IT_REMOVAL_WAITING: 'REMOVALS', IT_REMOVAL_SCHEDULED: 'SCHEDULED', IT_REMOVAL_DUE: 'REMOVALS', IT_REMOVAL_NOW: 'REMOVALS', IT_REMOVAL_OVERDUE: 'REMOVALS', IT_OVERDUE_TO_GM: 'REMOVALS', ONB_LEAVING: 'ALL_DISPATCHERS', ONB_LAST_DAY: 'ALL_DISPATCHERS', ONB_REMOVED: 'ALL_DISPATCHERS',
  IT_HELP_WAITING: 'HELP', IT_HELP_URGENT: 'HELP', LB_SEAT_ASKED: 'DISPATCHERS', CLAIM_REPORT: 'REPORTS', CLAIM_DUE: 'CLAIMS', INCIDENT_ASKED: 'DRIVERS', ACCIDENT_REPORTED: 'DRIVERS', TRUCK_GROUP_CHANGE: 'DRIVERS', INSURANCE_EXPIRING: 'POLICIES', INSURANCE_EXPIRING_COI: 'COMPANY_DOCS',
  SAFETY_DAILY: 'EXPIRING', SAFETY_WEEKLY: 'EXPIRING', DRIVER_REMINDER: 'EXPIRING', EMERGENCY_SIGN_IN: 'SECURITY', ADMIN_CHANGED: 'SECURITY', LR_NEW: 'RECOVERY', LR_DELIVERED: 'RECOVERY', LR_NOT_DELIVERED: 'RECOVERY' };
/** What to do about a message (section 93), where a job's advice would be wrong: it is never tried again on a next run. */
const AGAIN = 'It isn’t sent again by itself. Use Try again if it’s offered.', LOOK = `${AGAIN} If others fail too, look at Background jobs for a problem with Telegram or email.`;
export const MESSAGE_HELP: Record<string, { means: string; todo: string }> = {
  TIMEOUT: { means: FAILURE_HELP.TIMEOUT.means, todo: LOOK },
  NETWORK: { means: FAILURE_HELP.NETWORK.means, todo: LOOK },
  SERVER: { means: FAILURE_HELP.SERVER.means, todo: LOOK },
  BAD_ANSWER: { means: FAILURE_HELP.BAD_ANSWER.means, todo: LOOK },
  FAILED: { means: FAILURE_HELP.FAILED.means, todo: `${AGAIN} If it keeps happening, check the server’s logs.` },
  RATE_LIMITED: { means: FAILURE_HELP.RATE_LIMITED.means, todo: `${AGAIN} If it’s often, fewer alerts to the same group help.` },
  // A wrong token refuses every message, a chat that is gone only its own.
  REJECTED: { means: 'Telegram refused the message: the bot’s token was wrong then, or the chat no longer exists.', todo: 'If many failed at the same time, it was the token: once Reading Telegram works, use Try again if it’s offered. If only one did, link the group again in Admin › Telegram, or ask the person to connect Telegram again.' },
};
/** Try again's box while the channel would still refuse the message: what to fix first, by the job's own failure. */
export const FIX_FIRST: Record<string, string> = {
  EAUTH: 'Make a new app password for the sending account in Google, put it in the API’s secret settings on Render, then restart the API service.',
  EMAIL_REFUSED: 'Look at the sending account in Google Admin first. A daily limit ends by itself within 24 hours.',
  REJECTED: FAILURE_HELP.REJECTED.todo,
  EMAIL: WAITING_HELP.NO_EMAIL.todo,
  TELEGRAM: 'Check the Telegram settings in the API’s secret settings on Render, then restart the API service.',
  NO_CONNECTION: 'The server can’t reach the service. It is usually brief: wait until Background jobs shows it working again. If it lasts more than an hour, check the service’s status and the server’s logs.',
  OTHER: 'Look at Background jobs and wait until it shows Working again. If it lasts more than an hour, check the service’s status and the server’s logs.',
};
