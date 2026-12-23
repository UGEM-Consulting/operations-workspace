/**
 * Section 89 (approved Dec 23, 2026; RcMcGuideScreen): the fixed text of How to connect an MC's RingCentral account, kept
 * apart from the page so it can be tested. The same role, integration user and private app as the main company's (section 85).
 */
export type Where = 'admin' | 'devme' | 'devit' | 'here';
export const WHERE: Record<Where, [string, 'info' | 'neutral']> = { admin: ['Admin Portal · Super Admin', 'neutral'], devme: ['Developer console · as yourself', 'info'], devit: ['Developer console · as UGEM Workspace', 'info'], here: ['Here, in the workspace', 'neutral'] };
export interface Step { title: string; where: Where; line: string; clicks: string[] }

/** The steps for one MC, or in general words when it isn't chosen yet. staging: the test user is needed there. */
export function guideSteps(mcName?: string, staging = false): Step[] {
  const own = mcName ? `${mcName}${/s$/i.test(mcName) ? '’' : '’s'}` : 'the MC’s';
  return [
    { title: `Sign in to ${own} own RingCentral account`, where: 'admin', line: 'Everything below happens in that one account, never the main company’s.', clicks: [
      'Open **service.ringcentral.com** and sign in as a Super Admin of that account.',
      `Check the company name and main number at the top: they must belong to ${mcName ?? 'that MC'}. An app made in another account is refused here.`] },
    { title: 'Create the role “Workspace read”', where: 'admin', line: 'Developer Portal Access and Third Party Apps, nothing that changes users. The app acts with this role, so it is the real limit.', clicks: [
      '**Users › Roles** › **New role**, or copy **Standard** and remove everything.',
      'Name: `Workspace read`. Allow **Developer Portal Access** and **Third Party Apps**. Nothing that edits, adds, deletes or manages users, and no access to settings, billing, call logs or recordings.',
      '~The same role as on the main company’s account. Test connection warns if it can do more than read.'] },
    { title: 'Add the integration user “UGEM Workspace”', where: 'admin', line: 'Not a person and never a Super Admin. It needs no phone number.', clicks: [
      '**Users › Users with extension › Add user**. Name: `UGEM Workspace`. Email: a mailbox IT reads. If a license is needed, use a spare one.',
      'Give it the role **Workspace read** only. Set its password and sign in once, so it is activated.'] },
    { title: 'Create a private app', where: 'devme', line: 'Server-only, JWT auth, this account only, and the Read Accounts permission only.', clicks: [
      'Open **developers.ringcentral.com**, signed in as yourself in this account.',
      '**Console › Apps › Register app › REST API app**. Name: `UGEM Workspace read`.',
      'Auth: **JWT auth flow**. Platform: **Server-only (no UI)**. Who will use it: **Private: only my own account**. Permissions: **Read Accounts** only. **Create**.',
      'Keep its **Credentials** tab open: step 6 needs the Client ID and Client secret.'] },
    { title: 'Signed in as UGEM Workspace, make a JWT for that app', where: 'devit', line: 'The app acts as the user who made the JWT, so that user’s role is the real limit. Give it an expiry date: a JWT never expires unless you set one.', clicks: [
      'Sign in to **developers.ringcentral.com** as UGEM Workspace. **Profile › Credentials › Create JWT**.',
      'Label: `UGEM Workspace`. Expiry: a date about 90 days ahead. Apps: **Only specific apps of my choice**, and paste the app’s Client ID.',
      'Copy the JWT now: it isn’t shown again. Paste it here yourself the same day, or share it through a password manager. Never by email or Telegram.',
      ...(staging ? ['~On staging: make a separate app and JWT for staging, and add a test user to this account with a made-up name, such as `Workspace Test`. Staging reads only that user.'] : [])] },
    { title: 'Then here: add the credentials and test', where: 'here', line: 'The test says what is missing, and which step fixes it.', clicks: [
      '**Next: the credentials** › Client ID, Client secret, JWT and your authenticator code › **Save and test**. The MC’s page opens with the result.',
      '~If the test fails: **Couldn’t sign in to RingCentral** → the JWT or client was copied wrong, the JWT is for another app, or it expired (steps 4–5). **Another account** → the app was made in the wrong account (step 1). **Couldn’t read users** → the role can’t view users, or the app lacks Read Accounts (steps 2 and 4). **The integration user can do more than read** → remove the extra permissions from Workspace read (step 2); the connection works either way.'] },
  ];
}
/** Who it needs and how long, above the steps. */
export const GUIDE_INTRO = 'You need a Super Admin of that MC’s RingCentral account. About 20 minutes the first time. Open each step’s How to do it for the exact clicks.';

/** RingCentral not answering, or credentials this server can't open, aren't fixed by a step of the guide. */
const NO_STEP = /^(MAIN_UNKNOWN|TIMEOUT|NETWORK|BAD_ANSWER|KEY_UNREADABLE|NOT_LISTED|FILTER_IGNORED|TOO_MANY_PAGES|FAILED|RC_(TOKEN_)?(5XX|429))$/;
/** Which step of the guide fixes a test line, or null. */
export function guideStepFor(key: string, code?: string | null) {
  if (code && NO_STEP.test(code)) return null;
  if (code === 'RC_401') return 'step 5';
  if (code === 'RC_403') return 'steps 2 and 4';
  return key === 'SIGN_IN' ? 'steps 4 and 5' : key === 'ACCOUNT' ? 'step 1' : key === 'READ_USERS' || key === 'READ_NUMBERS' ? 'steps 2 and 4' : key === 'ROLE' ? 'step 2' : null;
}
