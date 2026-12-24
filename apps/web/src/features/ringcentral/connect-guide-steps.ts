/**
 * Section 89 (approved Dec 23, 2026; RcMcGuideScreen): the fixed text of How to connect an MC's RingCentral account, kept
 * apart from the page so it can be tested. The same role, integration user and private app for every MC.
 */
export type Where = 'admin' | 'devme' | 'devit' | 'here';
export const WHERE: Record<Where, [string, 'info' | 'neutral']> = { admin: ['Admin Portal · Super Admin', 'neutral'], devme: ['Developer console · as yourself', 'info'], devit: ['Developer console · as UGEM Workspace', 'info'], here: ['Here, in the workspace', 'neutral'] };
export interface Step { title: string; where: Where; line: string; clicks: string[] }

/** The steps for one MC, or in general words when it isn't chosen yet. staging: the test user is needed there. */
export function guideSteps(mcName?: string, staging = false): Step[] {
  const own = mcName ? `${mcName}${/s$/i.test(mcName) ? '’' : '’s'}` : 'the MC’s';
  return [
    { title: `Sign in to ${own} own RingCentral account`, where: 'admin', line: 'Everything below happens in that one account, never another company’s.', clicks: [
      'Open **service.ringcentral.com** and sign in as a Super Admin of that account.',
      `Check the company name and main number at the top: they must belong to ${mcName ?? 'that MC'}. An app made in another account is refused here.`] },
    { title: 'Create the role “Workspace read”', where: 'admin', line: 'Four permissions only, and nothing that changes other users. The app acts with this role, so it is the real limit.', clicks: [
      '**Users › Roles › New Role**. Start from **Standard (no Premium)**, never an admin role. **Next**.',
      'Name: `Workspace read`. **Next**.',
      'Keep these four ticked: **Features › Developer Portal Access**, **Apps Access › Third Party Apps**, **User Settings › User Info** and **User Settings › Phones & Numbers**.',
      'Untick everything else: calls, voicemail, SMS, analytics, meetings, the desktop and mobile apps, call logs, recordings and the other User Settings. Leave what RingCentral won’t let you untick.',
      'Leave **User Management › Users** unticked. It has no view-only version, and it opens every user’s settings.',
      'Check that the name says **Workspace read**, then **Create Role**.',
      '~To change it later, open **Workspace read**, never **Standard**: a change there reaches everyone who has that role.',
      '~The same role in every MC’s account. Test connection warns if it can do more than read.'] },
    { title: 'Add the integration user “UGEM Workspace”', where: 'admin', line: 'Not a person and never a Super Admin. It needs no phone number and no paid license.', clicks: [
      '**Users › Users with Extensions › Add User**. Type: **Video Pro User**, the free one.',
      'Name: `UGEM Workspace`. Email: a mailbox IT reads that no other RingCentral user has, because the activation email goes there.',
      'Role: **Workspace read** only. If it isn’t offered here, set it on the user’s page afterwards.',
      'Open the activation email in a private browser window, set the password and sign in once.'] },
    { title: 'Create a private app', where: 'devme', line: 'This account only, JWT sign-in, and the Read Accounts permission only.', clicks: [
      'Open **developers.ringcentral.com** and sign in as yourself, the Super Admin of this account. Not as UGEM Workspace.',
      '**Apps › Create App › REST API App**. Name: `UGEM Workspace read`.',
      'Auth: **JWT auth flow**. Who can use it: **private**, only your own account. Permissions: **Read Accounts** only. If it asks for a platform, choose **Server-only (no UI)**. **Create**.',
      'Keep the app’s **Credentials** tab open: step 5 needs its Client ID, and step 6 the Client ID and Client secret.',
      '~**Create App** is greyed out? Your own role needs **Developer Portal Access** too.'] },
    { title: 'Signed in as UGEM Workspace, make a JWT for that app', where: 'devit', line: 'The app acts as the user who made the JWT. Made as yourself, it would have your Super Admin rights.', clicks: [
      'In a private browser window, open **developers.ringcentral.com** and sign in as UGEM Workspace. Check that the name at the top right is **UGEM Workspace**.',
      'Click that name › **Credentials › Create JWT**. Label: `UGEM Workspace`.',
      'Choose **Only specific apps of my choice**, paste the app’s Client ID and click **Add app**.',
      'Always set an expiry date, about 90 days ahead. The workspace refuses a JWT that never expires. **Create**.',
      'Copy the whole JWT now. Paste it here yourself the same day, or share it through a password manager. Never by email or Telegram.',
      ...(staging ? ['~On staging: make a separate app and JWT for staging, and add a test user to this account with a made-up name, such as `Workspace Test`. It needs a direct number, so it can’t be the free type. Staging reads only that user.'] : [])] },
    { title: 'Then here: add the credentials and test', where: 'here', line: 'The test says what is missing, and which step fixes it.', clicks: [
      '**Next: the credentials** › Client ID, Client secret, JWT and your authenticator code › **Save and test**. The MC’s page opens with the result.',
      'When the test passes, turn on **Read-only checks** on that page and **Save changes**. Checklists show nothing from RingCentral until then.',
      '~If a line of the test is marked, find it here:',
      '~**Couldn’t sign in to RingCentral**: the JWT, Client ID or secret was copied wrong, the JWT is for another app, or it expired (steps 4 and 5).',
      '~**Another account**: the app was made in the wrong account (step 1).',
      '~**Couldn’t read users** or **Couldn’t read direct numbers**: check the role’s four ticks, that UGEM Workspace has that role, and the app’s Read Accounts (steps 2 to 4). If all are right, don’t give the role more rights: tell the workspace’s developer.',
      '~**The integration user can do more than read**: you made the JWT signed in as yourself, so make a new one (step 5) and use **Replace credentials**; or Workspace read has an extra permission, so remove it (step 2). The connection works either way.'] },
  ];
}
/** Who it needs and how long, above the steps. */
export const GUIDE_INTRO = 'You need a Super Admin of that MC’s RingCentral account. About 20 minutes the first time. Open each step’s How to do it for the exact clicks.';

/** RingCentral not answering, or credentials this server can't open, aren't fixed by a step of the guide. */
const NO_STEP = /^(TIMEOUT|NETWORK|BAD_ANSWER|KEY_UNREADABLE|NOT_LISTED|FILTER_IGNORED|TOO_MANY_PAGES|FAILED|RC_(TOKEN_)?(5XX|429))$/;
/** Which step of the guide fixes a test line, or null. */
export function guideStepFor(key: string, code?: string | null) {
  if (code && NO_STEP.test(code)) return null;
  if (code === 'RC_401') return 'step 5';
  if (code === 'RC_403') return 'steps 2 to 4';
  return key === 'SIGN_IN' ? 'steps 4 and 5' : key === 'ACCOUNT' ? 'step 1' : key === 'READ_USERS' || key === 'READ_NUMBERS' ? 'steps 2 to 4' : key === 'ROLE' ? 'steps 2 and 5' : null;
}
