// Transport/CSRF checks only. Business permissions remain in NestJS.
const ID = '[0-9a-f-]{36}', PHOTO = '(selfie|id-selfie)';
const match = (pattern: string, path: string) => new RegExp(`^${pattern}$`).test(path);
// Private files served as-is (JPEG photos and PDFs) instead of JSON.
const FILE_ROUTES = [`applicant/photos/${PHOTO}`, `applicant/documents/${ID}/(file|signed)`, `documents/${ID}/file`,
  `onboarding/applications/${ID}/photos/${PHOTO}`, `onboarding/applications/${ID}/documents/${ID}/signed`, `it/onboarding/${ID}/photo`,
  `dispatch/members/${ID}/photos/${PHOTO}`, `member-photos/${ID}/(profile|id)`, `dispatch/members/${ID}/documents/${ID}/signed`, `dispatch/members/${ID}/paper-scans/${ID}/file`, `driver/documents/${ID}/file`, `driver/catch-up/documents/${ID}/file`, 'driver/contract/file', 'driver/contract/signed', `safety/drivers/${ID}/contracts/${ID}/signed`, `safety/owners/${ID}/contracts/${ID}/file`, `safety/drivers/${ID}/documents/${ID}/file`, `safety/drivers/${ID}/reports/${ID}/file`, `safety/drivers/${ID}/trucks/${ID}/documents/${ID}/file`,
  `safety/consents/${ID}/file`, `safety/letters/${ID}/file`, `safety/units/${ID}/files/${ID}/file`, `safety/drivers/${ID}/letters/(pre-adverse|final)`, `safety/drivers/${ID}/consents/${ID}/signed`, `driver/consents/${ID}/(file|signed)`,
  // View-only access (section 39): photos and documents an administrator gave, each checked and recorded by the API.
  `view/dispatch/members/${ID}/documents/${ID}/signed`, `view/dispatch/members/${ID}/paper-scans/${ID}/file`, `view/safety/drivers/${ID}/documents/${ID}/file`,
  `view/safety/drivers/${ID}/consents/${ID}/signed`, `view/safety/units/${ID}/files/${ID}/file`,
  // Section 50: company documents (each open or download recorded), the carrier packet, policy declarations and claim files.
  `company-documents/${ID}/(file|download)`, `company-documents/mcs/${ID}/packet`, `insurance/policies/${ID}/file`, `claims/${ID}/files/${ID}`, `claim-reports/${ID}/photos/${ID}`, `it/help/${ID}/files/${ID}`, `claim-reports/${ID}/photos/${ID}/preview`,
  // Section 54: a report's video, served by the API only with local storage (development); hosted, a video plays from a storage link.
  `claim-reports/${ID}/videos/${ID}/file`,
  // Section 98 slice 6: a load recovery’s receipts, each open or download recorded.
  `load-recoveries/${ID}/receipts/${ID}/(file|download)`];
/** Files that may be videos (section 54): only these pass through with a video type. */
const VIDEO_ROUTES = [`claims/${ID}/files/${ID}`, `claim-reports/${ID}/videos/${ID}/file`];
export function isVideoEndpoint(path: string): boolean { return VIDEO_ROUTES.some(pattern => match(pattern, path)); }
const SCAN = '(license|medical-card|work-authorization|return-to-duty)';
export function allowedEndpoint(method: string, path: string): boolean {
  return (method === 'GET' && ['it/onboarding','notifications'].includes(path)) ||
    (method === 'GET' && /^it\/onboarding\/[0-9a-f-]{36}$/.test(path)) ||
    (method === 'PATCH' && /^it\/onboarding\/[0-9a-f-]{36}\/(contact|tasks\/[A-Z_]+)$/.test(path)) ||
    (method === 'POST' && (/^notifications\/[0-9a-f-]{36}\/read$/.test(path) || path === 'notifications/read-all')) ||
    // IT tasks (setups and removals together) and the removal checklist after a dispatcher left.
    (method === 'GET' && match(`it/removals/${ID}`, path)) || (method === 'PATCH' && (match(`it/removals/${ID}/tasks/[A-Z_]+`, path) || match(`it/removals/${ID}/accounts/${ID}`, path) || match(`it/removals/${ID}/numbers/${ID}`, path))) ||
    (method === 'POST' && match(`it/removals/${ID}/follow-ups/${ID}/done`, path)) || (method === 'POST' && match(`google/actions/removal/${ID}/accounts/${ID}/close`, path)) || (method === 'POST' && match(`it/removals/${ID}/seats/${ID}`, path)) ||
    // Leave: suspending accounts while someone is away, and restoring them.
    (method === 'GET' && match(`it/leave/${ID}`, path)) || (method === 'PATCH' && match(`it/leave/${ID}/tasks/[A-Z_]+`, path)) ||
    // A team lead's sign-in: create it, turn it back on or turn it off.
    (method === 'POST' && match(`it/sign-ins/${ID}`, path)) ||
    // Handing an application to another manager, and a manager's open records before their account changes.
    (method === 'POST' && match(`onboarding/applications/${ID}/(manager|more-time|reset-code-limit)`, path)) || (method === 'GET' && match(`users/${ID}/open-records`, path)) ||
    (method === 'POST' && ['applicant/begin','applicant/verify','applicant/submit','applicant/logout','onboarding/invitations'].includes(path)) ||
    (method === 'PATCH' && ['applicant/draft','applicant/updates'].includes(path)) ||
    // Applicant status updates: chosen channels and the Telegram connect link.
    (method === 'GET' && path === 'applicant/updates') ||
    (method === 'POST' && ['applicant/updates/telegram','applicant/updates/telegram/check','applicant/updates/telegram/disconnect'].includes(path)) ||
    (method === 'GET' && ['applicant/application','onboarding/invitations','onboarding/applications','onboarding/review-queue','onboarding/summary'].includes(path)) ||
    // The Dispatchers filters ask how many people the filters being chosen would show (DispatchersFilterSheetPhoneScreen).
    (method === 'GET' && path === 'dispatch/members') || (method === 'GET' && match(`dispatch/members/${ID}/(cover-options|bring-back)`, path)) ||
    // Search as you type (section 35): the Dispatchers box and the top bar.
    (method === 'GET' && (path === 'dispatch/members/suggest' || path === 'search' || path === 'it/help/people')) ||
    (method === 'GET' && /^onboarding\/applications\/[0-9a-f-]{36}$/.test(path)) ||
    (method === 'POST' && /^onboarding\/applications\/[0-9a-f-]{36}\/reviews$/.test(path)) ||
    (method === 'POST' && /^onboarding\/invitations\/[0-9a-f-]{36}\/revoke$/.test(path)) ||
    // Section 82: Create with options checks the expected email as the manager types it.
    (method === 'POST' && path === 'onboarding/invitations/expected-email') ||
    (method === 'POST' && /^onboarding\/invitations\/[0-9a-f-]{36}\/(let-through|undo-let-through)$/.test(path)) ||
    (method === 'POST'  && ['auth/login', 'auth/logout', 'users'].includes(path)) ||
    // Section 104: the sign-up link's own page, for someone with no account yet; and sharing or cancelling a link.
    (method === 'POST' && path === 'sign-up/open') || (method === 'POST' && path === 'sign-up/send') ||
    (method === 'POST' && (path === 'users/sign-ups' || match(`users/sign-ups/${ID}/cancel`, path))) ||
    // Own password: the forced change after an administrator-set password, or a change from Account security.
    (method === 'POST' && path === 'auth/password') ||
    (method === 'GET' && ['auth/me', 'users'].includes(path)) ||
    // Staff two-step verification: sign-in step, enrolment, own settings, administrator reset and policy.
    (method === 'POST' && ['auth/mfa/verify', 'auth/mfa/challenge', 'auth/mfa/enrolment', 'auth/mfa/enrolment/confirm', 'auth/mfa/email-code', 'auth/mfa/recovery-codes', 'auth/mfa/disable', 'auth/mfa/replacement', 'auth/mfa/replacement/confirm', 'auth/mfa/devices/forget-all'].includes(path)) ||
    // Devices that skip the sign-in code (section 38).
    (method === 'POST' && match(`auth/mfa/devices/${ID}/forget`, path)) ||
    (method === 'GET' && ['auth/mfa', 'auth/mfa/methods', 'auth/mfa/devices', 'settings/security'].includes(path)) || (method === 'PATCH' && ['settings/security', 'settings/it-targets', 'settings/help'].includes(path)) ||
    (method === 'POST' && match(`users/${ID}/mfa/reset`, path)) ||
    // Section 92: Secure account (what is connected, then the action) and Sign out everywhere.
    (method === 'GET' && match(`users/${ID}/ways-in`, path)) || (method === 'POST' && match(`users/${ID}/(secure|sign-out)`, path)) ||
    // Section 67: the Security page's Unlock.
    (method === 'POST' && match(`users/${ID}/mfa/unlock`, path)) ||
    (method === 'POST' && ['system-health/retry', 'accounts-register/mailboxes', 'accounts-register/closures', 'accounts-register/kept-on', 'accounts-register/kept-on/remove', 'accounts-register/paid-seats'].includes(path)) ||
    // Section 99: whose accounts the workspace stops seeing, asked before checks go off or a connection is removed.
    (method === 'GET' && (path === 'accounts-register/turning-off/google/main/checks' || match(`accounts-register/turning-off/(google|ringcentral)/${ID}/(checks|remove)`, path))) ||
    // IT help requests from Telegram (section 69).
    (method === 'GET' && match(`it/help/${ID}`, path)) || (method === 'POST' && (match(`it/help/${ID}/(reply|close|kind|urgent|link|move|person)`, path) || match(`it/help`, path) || match(`settings/help/groups/${ID}`, path))) ||
    // Section 74: possible requests from group messages, and Try a message.
    (method === 'GET' && path === 'it/help-possible') || (method === 'POST' && (match(`it/help-possible/${ID}/(create|add|not-it)`, path) || path === 'settings/help/keywords/try')) ||
    // Section 71 part 2: Google read-only checks (settings, Test connection, Read Google now, Mark as known, Check Google now).
    (method === 'PATCH' && path === 'google/settings') || (method === 'POST' && ['google/settings/test', 'google/read', 'google/known', 'google/known/remove', 'google/compare/group'].includes(path)) ||
    (method === 'POST' && /^google\/checks\/(setup|removal|leave|account)\/[0-9a-f-]{36}$/.test(path)) ||
    // Section 89: MCs' own RingCentral accounts (add, test, replace credentials, remove; administrators, the API checks).
    (method === 'POST' && (path === 'ringcentral/connections' || /^ringcentral\/connections\/[0-9a-f-]{36}\/(test|read|credentials|remove)$/.test(path))) ||
    (method === 'PATCH' && /^ringcentral\/connections\/[0-9a-f-]{36}\/checks$/.test(path)) ||
    // Slice 2: Check now on a checklist's RingCentral step.
    (method === 'POST' && /^ringcentral\/checks\/(setup|removal|leave)\/[0-9a-f-]{36}$/.test(path)) ||
    // Slice 3: Read RingCentral now, Mark as known and Not known any more on Compared with RingCentral.
    (method === 'POST' && ['ringcentral/read', 'ringcentral/known', 'ringcentral/known/remove'].includes(path)) ||
    // Section 75: MC Google connections (add, test, replace the key, remove; administrators, the API checks).
    (method === 'POST' && (path === 'google/connections' || /^google\/connections\/[0-9a-f-]{36}\/(test|key|settings|remove)$/.test(path))) ||
    // Section 71 part 3: one-click actions (Create, Restore, Archive or Suspend, Sign out and set a new password).
    (method === 'POST' && /^google\/actions\/(setup\/[0-9a-f-]{36}\/(create|restore|group)|removal\/[0-9a-f-]{36}\/(close|new-password|delete|delete-now|transfer|transfer-check|group)|account\/[0-9a-f-]{36}\/close)$/.test(path)) ||
    // Section 71 part 1, Sign in with Google: start and finish a sign-in, link and unlink their own Google account, and an
    // administrator's unlink in Staff accounts. Google's code arrives on /login/google and is sent here as JSON.
    (method === 'POST' && ['auth/google/start', 'auth/google/callback', 'auth/google/link', 'auth/google/unlink'].includes(path)) ||
    (method === 'POST' && match(`users/${ID}/google/unlink`, path)) ||
    (method === 'POST' && match(`accounts-register/(mailboxes|closures)/${ID}/remove`, path)) ||
    (method === 'PATCH' && /^users\/[0-9a-f-]{36}$/.test(path)) ||
    // The approver's own saved countersigning signature.
    // Own Telegram connection for workspace alerts.
    (method === 'GET' && path === 'staff/telegram') ||
    // Admin › Keeping records (section 34): the hold dialog searches by name; holds and the switch are changes.
    (method === 'GET' && path === 'retention/people') || (method === 'POST' && (path === 'retention/settings' || path === 'retention/holds' || match(`retention/holds/${ID}/(extend|end)`, path))) ||
    // Announcements to team groups (section 37): send one, or take it back. New announcement reads its teams as its window opens (section 100).
    (method === 'GET' && path === 'announcements/options') ||
    (method === 'POST' && (path === 'announcements' || match(`announcements/${ID}/take-back`, path))) ||
    // Admin › Telegram (section 34): groups, their one-time codes and where each alert goes.
    (method === 'POST' && (path === 'telegram/groups/codes' || match(`telegram/groups/codes/${ID}/check`, path) || match(`telegram/groups/${ID}/(unlink|test)`, path))) ||
    (method === 'PATCH' && /^telegram\/routes\/[A-Z_]{1,32}$/.test(path)) || (method === 'POST' && ['staff/telegram/connect', 'staff/telegram/check', 'staff/telegram/disconnect'].includes(path)) ||
    (method === 'GET' && path === 'staff/signature') || (method === 'POST' && ['staff/signature', 'staff/signature/delete'].includes(path)) ||
    (method === 'GET' && path === 'documents') || (method === 'POST' && path === 'documents') ||
    // Managed lists: add, edit, archive and restore MCs and job titles.
    (method === 'POST' && ['lists/mcs', 'lists/job-titles', 'lists/load-board-accounts'].includes(path)) || (method === 'PATCH' && match(`lists/(mcs|job-titles|load-board-accounts)/${ID}`, path)) ||
    // Load board seats (section 33): IT and administrators add one, or suspend, resume, move, end it or change its sign-in.
    (method === 'POST' && (path === 'load-board-seats' || match(`load-board-seats/${ID}`, path))) ||
    // Seat requests (section 48): a manager asks IT, sends or declines a team lead's ask, or cancels; IT records it done or not
    // possible; a team lead asks for someone in their teams. IT setup's business software adds seats it set up.
    (method === 'POST' && (path === 'load-board-requests' || match(`load-board-requests/${ID}/(send|decline|cancel|done|cant)`, path) || path === 'team/load-board-requests' || match(`it/onboarding/${ID}/seats`, path))) ||
    (method === 'GET' && ['team/load-board-requests', 'team/load-board-accounts'].includes(path)) ||
    // Accounts at other companies (section 33): IT and administrators add and change them.
    (method === 'POST' && path === 'company-accounts') || (method === 'PATCH' && match(`company-accounts/${ID}`, path)) ||
    // Asking IT to close one, and IT's checklist for it or for a move's new accounts.
    (method === 'POST' && match(`company-accounts/${ID}/close`, path)) || (method === 'GET' && match(`it/accounts/${ID}`, path)) || (method === 'PATCH' && match(`it/accounts/${ID}/(contact|tasks/[A-Z_]+)`, path)) ||
    // Dispatchers table: export the view on screen (recorded, so a POST).
    (method === 'POST' && path === 'dispatch/members/export') ||
    // Teams and dispatch members: add and edit teams, move a dispatcher, mark them as left, change their job title.
    (method === 'POST' && (path === 'dispatch/teams' || match(`dispatch/members/${ID}/(move|place|start-date|support-type|leave|leaving-reason|last-day|cancel-notice|remove-access|contacts|reassign|it-setup|correct|left-day|close-accounts|names|name|undo-leaving|rehire|on-leave|on-leave/(return|cancel|back-on|reason|covers))`, path) || match(`dispatch/members/${ID}/contacts/${ID}/remove`, path))) ||
    (method === 'PATCH' && match(`dispatch/(teams|members)/${ID}`, path)) ||
    // People already working here: check and add them, their paperwork and catch-up links, what a manager recorded.
    (method === 'GET' && path === 'dispatch/existing/options') || (method === 'POST' && ['dispatch/existing/check', 'dispatch/existing/add', 'dispatch/existing/account-owners', 'dispatch/paperwork/links'].includes(path)) || (method === 'PATCH' && match(`dispatch/members/${ID}/existing`, path)) || (method === 'POST' && match(`dispatch/members/${ID}/more-time`, path)) ||
    // A scan of an NDA or SOP signed on paper (section 38).
    (method === 'POST' && match(`dispatch/members/${ID}/paper-scans`, path)) ||
    // A photo an administrator adds for someone added by hand (section 33).
    (method === 'POST' && match(`dispatch/members/${ID}/hand-photos/(profile|id)`, path)) ||
    // Cleared drivers: a dispatch manager (anywhere) or a team lead (in their teams) assigns an MC and a dispatcher.
    (method === 'POST' && match(`(dispatch|team)/drivers/${ID}/assign`, path)) ||
    // Promotions: a team lead's request or cancellation, and a manager's decision.
    (method === 'POST' && (path === 'team/promotions' || match(`team/promotions/${ID}/cancel`, path) || match(`dispatch/promotions/${ID}/decide`, path) || match(`dispatch/promotions/members/${ID}`, path))) ||
    // Safety drivers: add and edit a driver, withdraw or reopen them, assign their safety staff owner.
    (method === 'POST' && (path === 'safety/drivers' || match(`safety/drivers/${ID}/(withdraw|reopen|owner|left|link|link/cancel|ssn|annual-reviews|tests|incidents)`, path))) ||
    // A driver filling in their application (driver session cookie; no staff account).
    (method === 'POST' && (['driver/begin', 'driver/verify', 'driver/application/submit', 'driver/logout'].includes(path) || match(`driver/documents/${SCAN}`, path))) ||
    // Renewing a license or medical card: upload it, send or cancel the driver's link, mark their scan as not readable.
    (method === 'POST' && match(`safety/drivers/${ID}/(documents/renew|renewals|renewals/cancel|documents/${ID}/unreadable)`, path)) ||
    // A driver's renewal link: which document, and sending its scan.
    ((method === 'GET' || method === 'POST') && path === 'driver/renewal') ||
    // An existing driver's catch-up link (section 34): photos of current documents and the current forms.
    (method === 'GET' && path === 'driver/catch-up') ||
    // Contract links (section 39): the one acknowledgement, for the driver or the truck owner's signer; and Safety's side of it and Ready for the road.
    (method === 'GET' && path === 'driver/contract') || (method === 'POST' && ['driver/contract/view', 'driver/contract/sign'].includes(path)) ||
    (method === 'POST' && match(`safety/drivers/${ID}/(contracts|contracts/${ID}/owner-link|contracts/${ID}/cancel|road-ready/unit|road-ready/[A-Z_]+|group-changes/${ID}/done)`, path)) ||
    (method === 'POST' && match(`safety/owners/${ID}/contracts`, path)) || (method === 'POST' && (path === 'driver/catch-up/send' || match(`driver/catch-up/documents/${SCAN}`, path))) ||
    (method === 'POST' && (['safety/drivers/existing/check', 'safety/drivers/existing/add'].includes(path) || match(`safety/drivers/${ID}/(paper/[A-Z_]+|catch-up|catch-up/cancel)`, path))) ||
    // Expiration reminders on Telegram: the driver connects their own chat; Safety makes a one-time link to send.
    (method === 'GET' && path === 'driver/telegram') || (method === 'POST' && ['driver/telegram/connect', 'driver/telegram/check'].includes(path)) ||
    (method === 'POST' && match(`safety/drivers/${ID}/telegram-link`, path)) ||
    (method === 'POST' && (match(`safety/drivers/${ID}/documents/${ID}/verify`, path) || match(`safety/drivers/${ID}/(tests|incidents)/${ID}/void`, path) || match(`safety/drivers/${ID}/incidents/${ID}/settle`, path))) ||
    // Screening (checks, the MVR, corrections, the hand-off) and the Safety manager's decision.
    (method === 'POST' && match(`safety/drivers/${ID}/(checks/[A-Z_]+|mvr|psp|road-test|corrections|send-for-decision|decision)`, path)) ||
    // Owner-operators' trucks: add, change, archive, and upload a lease, insurance or registration PDF.
    (method === 'POST' && match(`safety/drivers/${ID}/trucks(/${ID}(/archive|/documents)?)?`, path)) ||
    // Units, trailers and truck owners (section 34).
    (method === 'POST' && (['safety/units', 'safety/units/check', 'safety/units/add', 'safety/units/permits/renew', 'safety/owners'].includes(path) || match(`safety/units/${ID}/(dates|status|responsible|files)`, path) || match(`safety/owners/${ID}/archive`, path))) ||
    (method === 'PATCH' && (match(`safety/units/${ID}`, path) || match(`safety/owners/${ID}`, path))) ||
    // Clearance of an approved driver: checklist items, previous employers and Cleared.
    (method === 'POST' && match(`safety/drivers/${ID}/(clearance/[A-Z_]+|employers|employers/${ID}|employers/${ID}/remove|clear)`, path)) ||
    // Driver consent forms: the Safety manager publishes them; a driver opens and signs them in their application.
    (method === 'POST' && (path === 'safety/consents' || path === 'safety/letters' || match(`driver/consents/${ID}/(view|sign)`, path))) ||
    ((method === 'GET' || method === 'PATCH') && path === 'driver/application') || (method === 'PATCH' && match(`safety/drivers/${ID}`, path)) ||
    (method === 'POST' && (match(`applicant/photos/${PHOTO}`, path) || match(`applicant/documents/${ID}/(view|sign|acknowledge)`, path))) ||
    // Insurance (section 50): company documents, policies and claims. The API decides who may do each.
    (method === 'POST' && match(`company-documents/mcs/${ID}`, path)) ||
    (method === 'POST' && (path === 'insurance/policies' || match(`insurance/policies/${ID}/(archive|restore|file)`, path))) || (method === 'PATCH' && match(`insurance/policies/${ID}`, path)) ||
    (method === 'POST' && (path === 'claims' || path === 'claims/import/check' || path === 'claims/import/add' || path === 'claims/import/charges/check' || path === 'claims/import/charges/add' ||
      match(`claims/${ID}/(status|notes|payments|payments/${ID}/remove|charge|evidence|link|files|files/${ID}/remove)`, path) ||
      // Section 56: key dates and Mark done, the footage marked saved, the reserve, correspondence, a litigation hold and Safety’s incident.
      match(`claims/${ID}/(dates|respond-done|footage|reserve|correspondence|correspondence/${ID}/remove|hold|incident|incident/ask)`, path) ||
      // Section 72: open, confirm, keep alive and cancel a video upload (the video itself goes straight to storage), and its pieces only on a
      // development server (local storage); a hosted build never passes them, and the API refuses them wherever a bucket takes the pieces.
      match(`claims/${ID}/videos/uploads(/${ID}/(alive|done|cancel))?`, path) || (process.env.NODE_ENV !== 'production' && match(`claims/${ID}/videos/uploads/${ID}/piece`, path)))) || (method === 'PATCH' && match(`claims/${ID}`, path)) ||
    // Section 57: Safety's drivers for a driver's group (names, statuses and trucks only).
    (method === 'GET' && path === 'claim-reports/drivers') ||
    // Section 56: Safety’s accidents near a claim’s day, and possible duplicates while a new claim is typed.
    // Load recovery (section 98 slices 1a, 2a and 2b): start one, its warnings, what changes on its page, its price and miles, and its drivers.
    (method === 'POST' && (['load-recoveries', 'load-recoveries/check', 'load-recoveries/report'].includes(path) || match(`load-recoveries/${ID}/(start|manager|not-needed|notes|notes/clear|calculate|estimates|amounts/calculate|delivered|not-delivered|put-back|approve|reopen|told|broker/clear-name|costs/${ID}/(clear-name|receipts)|receipts/${ID}/clear|first-continues|first-stopped|carrier|drivers|drivers/${ID}/(give|remove|stopped|did-not-go))`, path))) || (method === 'PATCH' && match(`load-recoveries/${ID}(/price-miles|/first-continues|/amounts|/broker|/drivers/${ID}(/given|/carrier)?)?`, path)) ||
    (method === 'GET' && (match(`claims/${ID}/incidents`, path) || path === 'claims/duplicates')) ||
    // Sections 60 and 61: Try a message (nothing kept), and an administrator's Claude settings.
    (method === 'POST' && path === 'claim-reports/keywords/try') || ((method === 'GET' || method === 'PATCH') && path === 'claude-settings') || (method === 'PATCH' && ['claude-settings/translate', 'claude-settings/it-admin', 'claude-settings/co-driver', 'claude-settings/claims-co-driver'].includes(path)) ||
    // Section 68 part 3 (section 76 slice 1): IT guides, saved, checked and drafted on IT tasks › IT guides.
    ((method === 'GET' || method === 'PATCH') && path === 'it/guides') || (method === 'POST' && (path === 'it/guides/check' || path === 'it/guides/draft')) ||
    // Section 68 parts 1 and 2 (section 76 slice 5): the morning plan and the note and vendor drafts.
    (method === 'POST' && (path === 'it/morning-plan' || path === 'it/drafts')) ||
    // Section 76 slice 2: Co-driver's panel state, a question, Useful or Not useful, and Save as a note.
    (method === 'GET' && path === 'co-driver') || (method === 'POST' && (path === 'co-driver/ask' || path === 'co-driver/note' || path === 'co-driver/reply' || match(`co-driver/uses/${ID}/useful`, path))) ||
    // Section 80 slice 1: Co-driver for claims, its panel state, a question, and Useful or Not useful.
    (method === 'GET' && path === 'claims-co-driver') || (method === 'POST' && (path === 'claims-co-driver/ask' || path === 'claims-co-driver/note' || match(`claims-co-driver/uses/${ID}/useful`, path))) ||
    // Section 81 slice 6: Co-driver for staff ("Ask IT how"), its panel, a question, Send to IT, Useful or Not useful, and its settings.
    (method === 'GET' && path === 'co-driver/staff') || (method === 'POST' && (path === 'co-driver/staff/ask' || path === 'co-driver/staff/send' || match(`co-driver/staff/uses/${ID}/useful`, path))) ||
    (method === 'PATCH' && path === 'claude-settings/staff-co-driver') ||
    (method === 'POST' && (path === 'claim-reports/refresh' || path === 'claim-reports/settings/draft' || match(`claim-reports/${ID}/(not-a-claim|add)`, path) || match(`claim-reports/groups/${ID}/(pin|separate|continue|not-same)`, path))) || (method === 'PATCH' && (path === 'claim-reports/settings' || match(`claim-reports/(groups/${ID}|${ID}/kind)`, path))) ||
    // Section 54: a link that plays or downloads a video for a few minutes (JSON; the video itself comes from private storage). A
    // POST, since the first one fetches the video from Telegram and stores it.
    (method === 'POST' && (match(`claim-reports/${ID}/videos/${ID}/(link|download-link)`, path) || match(`claims/${ID}/files/${ID}/(link|download-link)`, path))) ||
    (method === 'GET' && isFileEndpoint(path));
}
const LIST_QUERY = ['page', 'pageSize', 'status', 'search', 'sort', 'direction'];
/** The query fields passed on to the API for a list read through the BFF; anything else is dropped. */
export function forwardedQuery(path: string): string[] {
  if (path === 'onboarding/review-queue' || path === 'it/onboarding') return LIST_QUERY;
  // Section 56: what a new claim was typed with, to find a possible duplicate.
  if (path === 'claims/duplicates') return ['driverName', 'truckNumber', 'loadNumber', 'occurredOn', 'excludeId'];
  // Keeping records: the hold dialog's name search (section 34).
  // Section 76: the help ticket on the page, for the Co-driver chip.
  if (path === 'co-driver') return ['ticketId', 'setupId', 'removalId', 'helpList'];
  // Section 80: the report on New claim, for the claims Co-driver's chip.
  if (path === 'claims-co-driver') return ['reportId', 'claimId'];
  if (path === 'retention/people' || path === 'dispatch/members/suggest' || path === 'search' || path === 'claim-reports/drivers' || path === 'it/help/people') return ['q'];
  if (path === 'dispatch/members') return [...LIST_QUERY, 'mcId', 'teamId', 'leadId', 'jobTitleId', 'position', 'source', 'drivers', 'only', 'loadBoardAccountId', 'joined', 'joinedHow', 'left', 'leftDecision', 'leftCategory', 'starting'];
  return [];
}
export function isFileEndpoint(path: string): boolean { return FILE_ROUTES.some(pattern => match(pattern, path)); }
/** Request body limits in bytes. Photo and PDF uploads stay under Vercel's 4.5 MB function payload limit. */
export function bodyLimit(path: string): number {
  if (path === 'documents' || match(`applicant/photos/${PHOTO}`, path) || match(`dispatch/members/${ID}/hand-photos/(profile|id)`, path) || match(`driver/documents/${SCAN}`, path) || match(`driver/catch-up/documents/${SCAN}`, path) || path === 'driver/renewal' || match(`safety/owners/${ID}/contracts`, path) || match(`safety/drivers/${ID}/(mvr|psp|road-test|annual-reviews|documents/renew)`, path) || match(`safety/drivers/${ID}/trucks/${ID}/documents`, path) || match(`safety/units/${ID}/files`, path) || match(`dispatch/members/${ID}/paper-scans`, path) || path === 'safety/consents' || path === 'safety/letters') return 4_400_000;
  // A list of existing dispatchers, units or drivers, up to 500 rows of text.
  if (['dispatch/existing/check', 'dispatch/existing/add', 'safety/units/check', 'safety/units/add', 'safety/drivers/existing/check', 'safety/drivers/existing/add', 'claims/import/check', 'claims/import/add', 'claims/import/charges/check', 'claims/import/charges/add'].includes(path)) return 1_000_000;
  // Section 50: a company document, a policy's declarations or a claim's photo or PDF.
  if (match(`company-documents/mcs/${ID}`, path) || match(`insurance/policies/${ID}/file`, path) || match(`claims/${ID}/files`, path) || match(`load-recoveries/${ID}/costs/${ID}/receipts`, path) || match(`claims/${ID}/correspondence`, path) || match(`claims/${ID}/videos/uploads/${ID}/piece`, path)) return 4_400_000;
  // Signature images (applicant signing, NDA countersignature during approval, a saved staff signature).
  if (match(`applicant/documents/${ID}/sign`, path) || match(`driver/consents/${ID}/sign`, path) || path === 'driver/contract/sign' || match(`onboarding/applications/${ID}/reviews`, path) || path === 'staff/signature') return 400_000;
  // Try a message (section 60): up to 4,000 characters and 100 keywords, Cyrillic taking two bytes a letter.
  if (path === 'claim-reports/keywords/try') return 64_000;
  // Section 76: a Co-driver question carries the conversation's earlier questions and answers (up to 9, the chat's own text) and, from slice 3,
  // one pasted screenshot the browser re-encoded as a JPEG of at most 2.5 MB.
  if (path === 'co-driver/ask') return 4_400_000;
  // Section 80: a claims question with up to 9 earlier questions and answers (no pictures).
  if (path === 'claims-co-driver/ask') return 400_000;
  // Section 81 slice 6: a staff question with up to 10 earlier questions and answers, and Send to IT with the answer as shown (up to 6,000 characters).
  if (path === 'co-driver/staff/ask') return 400_000;
  if (path === 'co-driver/staff/send') return 64_000;
  // Section 98: Edit amounts whole, with up to 20 costs and their reasons, Cyrillic taking two bytes a letter.
  if (match(`load-recoveries/${ID}/amounts`, path) || match(`load-recoveries/${ID}/amounts/calculate`, path)) return 64_000;
  return 16384;
}
export function validMutation(headers: Headers, origins: string[]): boolean {
  return origins.includes(headers.get('origin') ?? '') && headers.get('x-csrf-protection') === '1' &&
    headers.get('content-type')?.split(';')[0].trim() === 'application/json' &&
    (!headers.get('sec-fetch-site') || headers.get('sec-fetch-site') === 'same-origin');
}
