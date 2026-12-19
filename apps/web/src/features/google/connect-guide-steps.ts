/**
 * Section 79 (approved Dec 16, 2026): the fixed text of How to connect an MC's Google account, kept apart from the page so it
 * can be tested. Nothing here is stored; only the redirect addresses come from the API. Section 83 slice 2 added step 7,
 * optional (the Dispatch group buttons); the sign-in client and Then here moved to 8 and 9.
 */
export type Where = 'cloud' | 'admin' | 'console' | 'here';
export const WHERE: Record<Where, [string, 'info' | 'neutral']> = { cloud: ['Google Cloud', 'info'], admin: ['Admin console · super admin', 'neutral'], console: ['Admin console', 'neutral'], here: ['Here, in the workspace', 'neutral'] };
export interface Step { title: string; where: Where; optional?: boolean; line: string; clicks: string[]; copies?: boolean }

/** The steps for one MC and domain, or in general words when they aren't known yet. */
export function guideSteps(mcName?: string, domain?: string): Step[] {
  const mc = mcName || 'the MC', at = domain || 'the MC’s domain', project = (mcName ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || '<mc>';
  return [
    { title: `Find the Google account that owns ${at}`, where: 'console', line: 'Everything below happens in that one account, even when the domain is a secondary domain of another MC’s account.', clicks: [
      `Sign in to **admin.google.com** as an admin of ${mc}. Open **Account › Domains › Manage domains**.`,
      `If ${domain ? `\`${domain}\`` : 'the domain'} is listed (primary or secondary), this is the account. If it isn’t, sign in to the other MC’s Admin console where it is: one account, one Admin console, one organization in Google Cloud.`,
      'Who does what: any admin there can create the Cloud project (steps 2 to 4); a super admin of that account gives the roles (step 5).',
      `~A secondary domain is fine: the checks and buttons still reach only people at ${at}.`] },
    { title: 'Create a Google Cloud project with the Admin SDK API', where: 'cloud', line: 'Its own project per MC is clearest. Several MCs in one organization can each have one. Also enable the Cloud Identity API in it if you want the Dispatch group buttons (step 7).', clicks: [
      'Open **console.cloud.google.com**, signed in as that account’s admin.',
      `Project picker › **New project**. Name: \`ugem-workspace-${project}\`. Organization and Location: the account’s organization, never “No organization”. **Create**.`,
      'With the new project selected: **APIs & Services › Library**, search **Admin SDK API**, **Enable**.'] },
    { title: 'Allow keys in this project only', where: 'cloud', line: 'Google blocks service account keys in new organizations. Turn the block off for this project, not the whole organization.', clicks: [
      'With the project selected: **IAM & Admin › Organization policies**.',
      'Search **Disable service account key creation** (`iam.disableServiceAccountKeyCreation`) › **Manage policy** › **Override parent’s policy** › **Add a rule** › Enforcement **Off** › **Set policy**.',
      'If the list also has `iam.managed.disableServiceAccountKeyCreation`, do the same for it.',
      'Manage policy greyed out? You need the **Organization Policy Administrator** role. A super admin grants it with the organization selected (not the project): **IAM & Admin › IAM › Grant access**.',
      'Recommended: **Service account key expiry duration** (`iam.serviceAccountKeyExpiryHours`) › Override › `2160h` (90 days). If it isn’t offered for the project, set it with the organization selected; it covers new keys only. The workspace reminds you 14 days before the 90 days end.',
      '~Each change can take up to 15 minutes. If Create new key is still refused in step 4, wait and try again.'] },
    { title: 'Create a service account and its JSON key', where: 'cloud', line: `One service account for ${at} only, and a separate one for staging. Never the main company’s or another MC’s: that is refused.`, clicks: [
      '**IAM & Admin › Service accounts › Create service account**. Name: `ugem-workspace`. **Create and continue**, skip the roles (it needs no Cloud roles), **Done**.',
      'Copy its email (it ends in `.iam.gserviceaccount.com`): step 5 needs it.',
      'Open it › **Keys › Add key › Create new key › JSON › Create**. A .json file downloads.',
      'Add it here (Next: the key) the same day: the workspace counts the 90 days from then. Then delete the file from your computer; the workspace stores it encrypted and never shows it again.'] },
    { title: 'Give the service account two admin roles', where: 'admin', line: 'A read role for the whole domain, and a change role limited to `/Dispatch`, `/Support` and `/Leavers`.', clicks: [
      'In **admin.google.com**: **Account › Admin roles › Create new role**. Name: `UGEM checks`. Under **Admin API privileges** tick **Users › Read** and **Groups › Read** (nothing under Admin console privileges). **Create role**.',
      'In that role: **Assign service accounts**, paste the service account’s email, **Add**, **Assign role**. Leave it for the whole organization.',
      'Create a second role, `UGEM actions`. Under **Admin API privileges**: **Users › Read, Create and Update** (Update covers archive, suspend and new passwords). Under **Admin console privileges**: **Users › Manage user security** (sign out, app passwords, app access). **Create role**.',
      'Assign it to the same service account, limited to an organizational unit: once for `/Dispatch`, once for `/Support`, once for `/Leavers` (step 6 creates them if they don’t exist yet).',
      '~Don’t add domain-wide delegation. The workspace doesn’t use it, and it would let a leaked key change anyone in the domain, past the three-unit limit.',
      '~A new role can take a few minutes to reach the service account. If the test says the role is missing, wait and test again before changing anything.'] },
    { title: 'Create the three units and put one person in /Dispatch', where: 'console', line: 'Test connection checks the change role on someone in these units. Until someone is there, one-click actions stay locked.', clicks: [
      '**Directory › Organizational units › Create organizational unit**: `Dispatch`, then `Support`, then `Leavers`, each under the top of the organization. Skip any that already exist.',
      '**Directory › Users** › one dispatcher who isn’t an admin › **Change organizational unit** › `/Dispatch`. A role limited to units can’t change admins. A new test user works too, but takes a license once automatic licensing is on.',
      '~Settings follow the unit (Gmail, Drive, apps, licenses): compare the unit’s settings before moving real people, then move a few at a time.',
      '~If other MCs’ domains are in this account, they share /Dispatch, /Support and /Leavers. Each MC’s connection reads and acts only on its own domain’s users, so one unit for everyone is fine. Don’t make a sub-unit per MC: the workspace creates people in exactly /Dispatch or /Support and suspends them into /Leavers.'] },
    { title: 'For the Dispatch group buttons: make the workspace a Manager of the group', where: 'console', optional: true, line: `Only the group set as ${mcName ? (/s$/i.test(mcName) ? `${mcName}’` : `${mcName}’s`) : 'the MC’s'} Dispatch group. Without it, IT adds and removes members by hand; everything else works.`, clicks: [
      'In **console.cloud.google.com**, with the project from step 2 selected: **APIs & Services › Library**, search **Cloud Identity API**, **Enable**.',
      `In **admin.google.com**: **Directory › Groups** › the dispatch group (for example \`dispatch@${domain || 'the-mc-domain'}\`) › **Members › Add members**.`,
      'Enter the service account’s email from step 4 (it ends in `.iam.gserviceaccount.com`), set its role to **Manager**, and add it. Not Owner: a Manager can’t delete the group.',
      `~Recommended: the group’s **Access settings › Allow members outside your organization**: Off. The workspace only adds people at ${at}.`,
      '~No admin role is added for groups. Step 5’s roles stay as they are: a Manager of one group can change only that group’s members.',
      '~Then, after step 9, set the group under **Dispatch group** on the MC’s page and press **Test connection**: it shows **Manage the Dispatch group**.'] },
    { title: 'For Sign in with Google: a sign-in client', where: 'cloud', optional: true, line: `Only if staff at ${at} should sign in with Google. You can add it later with Replace key.`, copies: true, clicks: [
      'With the same project selected: **APIs & Services › OAuth consent screen**. It opens Google Auth Platform, with its own menu on the left.',
      'First time only: **Get started**: app name `UGEM Workspace`, your support email, Audience **Internal**, your email for contact, agree, **Create**. (Already done? You see **Overview** instead; go on.)',
      'In that left menu: **Clients**, then **Create client** at the top of the page. Application type **Web application**, name `UGEM Workspace sign-in`. Under **Authorized redirect URIs**, **Add URI** for each address below. **Create**.',
      'Copy the **Client secret** (starts with `GOCSPX-`) before you close Google’s window: it isn’t shown again. Lost it? **Clients ›** the client **› Add secret**.',
      'Paste the secret and the **Client ID** (ends in `.apps.googleusercontent.com`) into the next step here. Not the service account’s email.',
      '~These addresses are this workspace’s. Staging and production have different ones, so each needs its own client.'] },
    { title: 'Then here: add the key, test, and turn the parts on in order', where: 'here', line: 'Each part waits for the one before it, and each says what’s missing.', clicks: [
      'In **Add an MC’s Google account**, **Next: the key** › the JSON file, the sign-in client if you made one, your authenticator code › **Save and test**.',
      'The test passes › on the MC’s page turn on **Read-only checks** and **Save changes**. If the test says nobody is in the units, finish step 6 and press **Test connection** again.',
      '**Read Google now** on the MC’s page: the number of users should look right.',
      'In the MC’s Admin console, check both, then tick them on the MC’s page under **Before Create in Google** and **Save changes**: automatic forwarding is off (**Apps › Google Workspace › Gmail › End user access**), and licenses are given automatically in /Dispatch and /Support (**Billing › Subscriptions › Automatic licensing**; the test user’s **Licenses** shows one).',
      '**One-click actions**: **Turn on…** in the MC’s Danger zone. It asks for your authenticator code.',
      '**Sign in with Google**: turn it on in **Settings › Sign-in**, once the client is added. If a new release is being deployed, wait until it has finished.',
      'For the Dispatch group buttons (step 7): set **Dispatch group** on the MC’s page, **Save changes**, then **Test connection**. Once **Manage the Dispatch group** passes, the buttons come with **One-click actions**.',
      '~If the test fails: **Signed in** failed → the key was deleted, expired or blocked: make a new key (steps 3–4). **Read users** failed → the Admin SDK API isn’t on (step 2), the read role isn’t assigned (step 5), or the domain isn’t in this account (step 1). **Change role** failed → the second role is missing for that unit, or the person there is an admin (steps 5–6). Nobody in the units → step 6. **Manage the Dispatch group** failed → step 7 (the other steps don’t depend on this one).'] },
  ];
}

/** Who it needs and how long, above the steps. */
export const GUIDE_INTRO = 'You need an admin of the Google account that owns the domain, and a super admin there for step 5 (and step 3 if Manage policy is greyed out). About 30 minutes the first time. Open each step’s How to do it for the exact clicks.';

/** Which step of the guide fixes a failed test line (decision 2), or null. */
const NO_STEP = new Set(['TIMEOUT', 'NETWORK', 'HTTP_5XX', 'BAD_ANSWER', 'HTTP_429', 'KEY_UNREADABLE']);
/** Google not answering (the API's UNANSWERED codes) and a key this server can't open aren't fixed in Google: no step. */
export function guideStepFor(key: string, code?: string | null) {
  if (code && NO_STEP.has(code)) return null;
  if (code === 'NO_USER_IN_UNITS') return 'step 6';
  return key === 'SIGN_IN' ? 'steps 3 and 4' : key === 'READ_USERS' ? 'steps 1, 2 and 5' : key === 'CHANGE_ROLE' ? 'steps 5 and 6' : key === 'MANAGE_GROUP' ? 'step 7' : null;
}
