# Rules sheet: Section 79, how to connect an MC's Google account

**Status:** drawn Dec 16, 2026, for approval, with the screens (Design System section 79, group "Connecting an MC’s Google account": McGoogleGuideScreen, McGoogleGuideAllOpenScreen, McGoogleGuidePhoneScreen). A change to section 75's Add dialog (docs/workflow/sheets/section-75-mc-google-domains.md); everything in that sheet stays as it is.

**Why:** connecting the first real MC on staging (Dec 16) took many questions, because step 1 of "Add an MC’s Google account" said what had to be in place, not how or in what order. The user wants the how inside the workspace, so an administrator can connect the next MC in production alone.

### What changes
- **Step 1 of the Add dialog becomes the guide.** The MC and its domain stay at the top. Below them, eight numbered steps in order. Each shows where it happens (Google Cloud, Admin console, Here), one short line, and a "How to do it" fold-out (the existing Disclosure) with the exact clicks. All fold-outs start closed.
  1. Find the Google account that owns the domain, even when it is a secondary domain of another MC's account. Any admin there makes the Cloud project; a super admin gives the roles.
  2. A Cloud project in that organization, with the Admin SDK API.
  3. Allow keys in this project only: the key-creation policies off for the project, the Organization Policy Administrator role if greyed out, and 90-day key expiry (recommended).
  4. A service account for this domain only (another for staging) and its JSON key; delete the file after adding it.
  5. Two admin roles assigned to the service account: read for the whole domain; change limited to /Dispatch, /Support and /Leavers. **No domain-wide delegation** (the workspace doesn't use it, and it would get past the unit limit).
  6. The three units, and at least one person in /Dispatch (the test checks the change role on someone there). MCs whose domains are in one organization share /Dispatch, /Support and /Leavers, as the workspace works today: it acts only on each MC's own emails (it picks the connection by the email's domain), and it creates people in exactly /Dispatch or /Support and suspends them into /Leavers, so the guide says not to make a sub-unit per MC.
  7. Optional: the sign-in client (Internal, Web application), with this workspace's redirect addresses, each with Copy (data.redirectUris, already sent today); the Client ID ends in .apps.googleusercontent.com and the secret starts with GOCSPX-.
  8. Then here, in order: Save and test, Turn on checks, Read Google now, the two Admin console confirmations, one-click actions, sign-in.
- Step 8 ends with **If the test fails**: each failed test line, what usually causes it, and the step to go back to (Signed in → steps 3–4; Read users → steps 2, 5 or 1; Change role → steps 5–6; nobody in the units → step 6).
- Step 8 uses today's names on the MC's page (Confirmed in the MC's Admin console, One-click actions, Sign in with Google). If section 78 (Settings, made clear) is merged first, use its names instead.
- **Check while building:** the exact privilege names in step 5 against the role that passed on Saur's account on staging (Dec 16), and whether the key-expiry policy can be set on a project or only on the organization. The guide's wording follows what's found.
- **Phone:** adding stays on a computer (it needs the key file). Settings › Google Workspace on a phone gets a link, "How to connect an MC’s Google account", that opens the same guide full screen with Close only, to read beside the computer.

### Who can see and do what
Administrators only, as today (Settings). Nobody else sees the guide.

### Kept, and never kept
Nothing new is kept. The guide is fixed text in the web; it never stores which steps were done, and never asks for or shows a key or secret.

### Refused, and why
Nothing new. Next: the key still waits for an MC and a valid domain; every refusal of section 75 stays.

### Migration, deploy, API
No migration, no API change. Web only; an older API changes nothing (the redirect addresses already come from it, and step 7 hides its Copy fields when there are none).

### Live demo
No new records: the demo's Settings › Google Workspace opens the dialog as it does today.

### Not included
- Ticking off steps, or saving progress between visits.
- Checking Google's side from the dialog before the key is added (Test connection does it after).
- Domain-wide delegation, and guides for the main company's connection (it stays in Render's settings).

### Decisions (default, confirm)
1. **The link to the guide shows at every width**, not just on a phone, so it also helps later with Replace key or a failed test. (Alternative: phone only, as drawn.)
2. **Test connection's failed lines say "See step N of the guide"**, in the test dialog itself. Web only. (Alternative: the help lives only in step 8's fold-out.)
3. **Key expiry stays recommended**, not required: the workspace's 14-day reminder works either way.
4. **Shared units for MCs in one organization (not yet decided by the user).** The guide describes today's behaviour: shared /Dispatch, /Support and /Leavers. Keeping each MC's people apart in its own sub-units (for example /Dispatch/Saur) would need a separate change to where the workspace creates and suspends people; it isn't part of this section.

### Slices
One slice (about half a day): the guide in step 1, the phone link and guide, a unit test that the dialog lists the eight steps and the redirect addresses.
