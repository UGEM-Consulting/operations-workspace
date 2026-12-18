# Google Workspace integration — plan (read-only checks and Sign in with Google built Dec 10, 2026; one-click actions part A built Dec 11, 2026; part B (Delete with a Drive transfer, follow-ups) approved and built Dec 14, 2026; auto-reply waiting)

Designed Dec 9, 2026 as Design System section 71 ("Google Workspace: sign-in, checks and one-click actions"), revised the
same day after three reviews, and on Dec 10 after a fourth and a fifth. On Dec 10, 2026 the user chose the suggested
default for every open decision (below).
**Part 2, the read-only checks, was approved and built on Dec 10, 2026** (branch feature/google-checks; AGENTS.md "Google Workspace read-only checks"). **Part 1, Sign in with Google, was approved and built on Dec 10, 2026** (AGENTS.md "Sign in with Google"). **Part 3, the one-click actions, was approved on Dec 11, 2026, creating Google user accounts included, and its part A built that day** (Create, Restore, Archive or Suspend, Sign out and set a new password; AGENTS.md "Google one-click actions"). Part 3's part B (Delete with moving Drive files, the follow-ups) and auto-reply are not built. AGENTS.md forbids integrating external provisioning and
creating external accounts without a separately authorized scope, so each part below needs the user's written approval,
and AGENTS.md is updated in the slice that builds it. **Part 3 creates Google user accounts, which are external accounts:
its approval must say so explicitly.**

## What it is

Each part has its own switch in Admin › Settings › Google Workspace, so each can be approved, built and turned off alone.

1. **Sign in with Google (staff only).** OpenID Connect through the same-origin BFF, as `docs/identity-architecture.md`
   ("Google Workspace SSO migration") describes: authorization code with PKCE, state and nonce; issuer, audience and
   signature checked; `email_verified` and `hd` = the company domain required. A new table maps Google's issuer and
   subject to an existing `User`. It never creates an account, changes a role or makes an administrator. Two-step
   verification stays the workspace's own (`mfaPending` after Google, exactly as after a password).
2. **Read-only checks.** The Admin SDK Directory API is read hourly (7 AM–7 PM Eastern), on demand and when a checklist
   opens: each user's primary email, aliases, organizational unit, suspended and archived state, last sign-in day and time, whether 2-step is on (section 81 slice 4), and
   the Dispatch group's members. Opening a checklist reuses a read of that person less than 5 minutes old, so opening ten
   checklists doesn't make ten reads. Every request names exactly these fields (the API's `fields` parameter), so phone
   numbers, addresses, recovery email and phone and custom fields never reach the workspace. Only the latest read is
   kept. Checklists show "Confirmed in Google"; Accounts register › Compared with Google lists differences; Staff
   accounts flags someone who is **suspended in Google but still active here** (nothing changes by itself; an
   administrator decides). A read never completes or reopens a step.
   - **Matching people to Google.** Checks come before sign-in (decision 1), so when they ship nobody is linked to a
     Google account yet. Until then a workspace account, or a company email on a checklist, is matched to the Google
     user whose primary email or alias is that email (ignoring capitals). Once someone links their Google account
     (part 1), they are matched by Google's subject instead, so a renamed email still finds them.
3. **One-click actions on IT checklists.** IT presses a button and confirms. The step is marked with what was done; IT
   activity records the action, the step, who, when, the result with a safe code and **Google's request ID**, so it can
   be matched with Google's own audit log (where every action shows as the workspace's service account). Never a password.
   - **Create the user:** checks the email is free in Google and here, and again right before creating; puts the user in
     the chosen unit (`/Dispatch` or `/Support`); sets "change password at next sign-in"; shows the temporary password
     once (never stored, logged or emailed). If an answer is lost, Try again looks the email up first, so it never makes
     a second account. Licenses must be assigned automatically to those units (Test connection checks it); otherwise
     this needs `apps.licensing`, which is not in the list and would need its own approval.
   - **Dispatch group membership stays by hand** (see Risks 2): Google can't limit group permissions to one group. The
     checks confirm it; IT changes it in the Admin console and ticks the step.
   - **Archive, suspend or delete**, following the manager's `emailAction`. Archive and suspend also sign the person out
     everywhere, remove app passwords and the apps they gave access to, and move the user to `/Leavers` (no apps on).
     **Delete removes their email and Drive files too**: the dialog offers to move their Drive files to the manager first
     (Google's Data Transfer API) or to delete them with the account, keeps the 20-day restore warning, needs the email
     typed, and is offered only on a computer. With the transfer, the button suspends the account now (signed out, app
     access removed, moved to `/Leavers`) and starts the transfer, and the Google Workspace step is Completed as
     "Suspended, deletion follows". The transfer runs in the background, often for hours (checked every 15 minutes); when
     Google reports it finished, a **follow-up** in Needs you offers Delete now; if it failed, nothing is deleted and the
     follow-up says so. To be tested before it is promised: whether Data transfer is limited by unit, and whether it
     works when the manager is outside the units.
   - **Bringing someone back** (section 41, Rehire setup and Restore access, and Undo leaving): one Restore button
     un-archives or un-suspends the account, moves it from `/Leavers` back to `/Dispatch` or `/Support`, and shows a
     new temporary password once. It first checks that a normal license is free in that unit; if none is, nothing
     changes and the step says "No license available" with a safe code, as Archive does for Archived User licenses. An
     account deleted less than 20 days ago is restored **by hand** (Admin console › Users › Recently deleted; the step
     says how many days are left), since restoring a deleted user isn't limited to our units. One deleted longer ago
     gets a new account (Create in Google).
     - **After a Drive transfer:** if Delete moved their Drive files to the manager (running or finished), the restore
       step says so before Restore is pressed: "Their Drive files were moved to <manager> on <day>; move them back by
       hand." Google's Data Transfer API can't stop or reverse a transfer, so the account comes back with an empty Drive
       and the files stay with the manager until IT moves them back. The pending Delete now follow-up is cancelled.
     - **App access doesn't come back.** The apps they gave access to, and app passwords, removed at archive or
       suspend, stay removed; the person grants access again. The restore step says so.
   - **Accounts kept for someone else:** an email handed over or shared with someone still here (sections 35 and 40)
     is never closed by a button. The buttons read the same `handedOver` and `sharedWith` the checklists already use
     and offer no Archive, Suspend or Delete then, only **Sign out and set a new password**: like Create, a temporary
     password shown once (never stored, logged or emailed), with "change at next sign-in". The account **stays in its
     unit** (never `/Leavers`, where no apps are on), keeps its apps, and is signed out everywhere. IT gives the
     temporary password itself to the person it was handed to (for a shared email, to whoever the manager names); the
     first person to sign in sets the new password, which is what a hand-over wants.
   - **Leave** (the On leave suspend and restore checklists): **no buttons until auto-reply is approved** (decision 9:
     later); the Google Workspace step and its restore stay as today. The leave rule stays as today (decision 14),
     with its one line about auto-reply, which is true already (see decision 14). The
     later auto-reply button (Gmail's vacation responder, its own switch, the only part needing domain-wide delegation)
     is set on the suspend checklist and turned off on the restore; a shared email gets no auto-reply by button.
   - **Forwarding is not a button** (see Risks 1). IT sets it by hand with an Admin console routing rule and ticks a
     "Forwarding (by hand)" step on the removal checklist. Removing the rule is a **follow-up**, dated 30 days after the
     last day.
   - **Follow-ups never hold a removal open.** IT finishes the removal on the last day as today, so rehire isn't
     refused, Reports count it on time, open load board seats end, and the manager's notice and the onboarding group's
     "Access removed" message go then. A follow-up (remove the forwarding rule; Delete now after a file transfer) has its
     own date, shows in Needs you (section 67) from that date to IT and administrators, and is ticked with who and when
     by either. It lives beside the removal, not as one of its tasks.
     - **Someone comes back** (rehire or Undo leaving): the forwarding rule is still in Google and would keep sending
       their mail to the manager, so its follow-up becomes **due at once**, worded "They're back: remove the forwarding
       rule". Only a Delete now follow-up is cancelled (nothing is deleted).
     - **Manager hand-over** (deactivating or changing a manager's role): the forwarding follow-up moves to the new
       manager with the removal, as forwarding does today, and says to change the rule to them; otherwise a deactivated
       manager's rule would never be removed.
     - **A new table** (follow-ups, naming the removal and the member): retention's `KNOWN_REFERENCES` lists it, and the
       retention job deletes follow-ups with the member's records.

## Google-side setup (the user does this; the workspace never does it)

1. **A Google Cloud project** (e.g. "ugem-workspace-integration") with the **Admin SDK API** (and the **Gmail API** only
   if auto-reply is approved; the **Data Transfer** part of the Admin SDK only if moving Drive files before Delete is).
2. **A service account** in that project. **No robot user:** Google Workspace lets a custom admin role be assigned
   directly to a service account, so Directory calls need no domain-wide delegation and act as no one. (Re-check this
   against Google's current documentation before building.)
3. **Two custom admin role assignments** on the service account:
   - **Read, whole domain:** Users › Read and Groups › Read, not limited to units. Only the Dispatch group's members
     are read; check whether Google can limit group read to one group, and if it can't, this read covers every group's
     membership (Risk 4). Low risk, and needed so the checks
     cover everyone (the GM, Safety, dispatch managers, IT): "suspended in Google but still active here" and Compared
     with Google work for all staff. This is all part 2 needs, with no delegation.
   - **Change, three units only** (part 3): Users › Create, Update, Rename, Suspend/Archive, Delete and Security settings
     (sign out, app passwords, app access), and Data transfer if approved, **limited to `/Dispatch`, `/Support` and
     `/Leavers`**, so a leaked key can't change executives, IT, Safety or administrators. No group permission: Groups ›
     Manage members isn't limited by unit and would reach every group in the domain.
   - **Re-check before building**, with item 2: that a role assigned to a service account can be limited to units.
     Each is documented separately; we're not sure they combine.
4. **Moving staff into the units is its own task, done on purpose by IT before part 3 works.** Settings follow the unit
   (Gmail, Drive, apps, license), so moving someone can change what they have. First compare each target unit's settings
   with where people are now and make them match; then move people a few at a time and check with one of them.
5. **Domain-wide delegation only for auto-reply**, if approved: Admin console › Security › API controls › Domain-wide
   delegation, the service account's client ID with exactly `https://www.googleapis.com/auth/gmail.settings.basic`.
   Nothing else is delegated. (Delegated scopes are not limited by the admin role or units: they work for every mailbox
   in the domain, which is why forwarding is left out. This one also allows Gmail filters on every mailbox; see Risks 3.)
6. **Credentials.** Keyless Workload Identity Federation is preferred, but needs the platform to give the service an
   identity token Google trusts. As far as we know Render doesn't (re-check before building; switch if it does). So:
   - Google Cloud organizations created since early 2024 usually block service account key creation by default
     (`iam.disableServiceAccountKeyCreation`). Make an exception for this one project only.
   - Set the key expiry policy (`iam.serviceAccountKeyExpiryHours`) so Google enforces the 90-day rotation.
   - Store the key only in Render's secret settings (`GOOGLE_SERVICE_ACCOUNT_KEY`): never in the repository, logs or the
     Settings page, which shows only when it was added and when it expires.
7. **Turn off automatic forwarding to outside addresses** for the whole domain (Admin console › Apps › Gmail › End user
   access), so Google itself enforces what our code assumes. Confirmed by the administrator's tick in item 9 (the
   Directory API can't show it).
8. **For Sign in with Google:** an OAuth client ("Web application", consent screen "Internal") with the redirect URI on
   the first `WEB_ORIGIN`; its client secret in Render's secret settings too.
9. **Archived User licenses** available for Archive, and automatic license assignment turned on for each of `/Dispatch`
   and `/Support`.
   **Two settings the Directory API can't show** — that automatic forwarding to outside addresses is off (item 7) and
   that each unit gets licenses automatically — are confirmed by an administrator ticking them in Settings, which
   shows who ticked and when; Create in Google stays off until the license tick is there. Google's Policy API may be
   able to read them, but needs another read permission: check before building, and use it only if it's read-only.
   Test connection checks what it can: signing in, reading the whole domain with only our fields, the Dispatch group,
   and auto-reply's delegation when that part is on.
10. **Staging:** no Google connection, and the localhost fake (as for Telegram and Claude). No second Google domain, so
   there is no second key to leak.

## How it behaves when things go wrong

- **Google can't be reached:** checklists work as today. Google's last answer is shown "as of" its time; the read is
  retried in 15 minutes and shown on System health (section 67). Sign in with Google fails closed (passwords still work).
- **A button fails:** before any change, the step stays as it was with a safe code. On a timeout the workspace reads
  Google again before saying anything, so a change is never claimed or repeated. Done in part: what worked is recorded,
  the rest has its own Try again or "I did it by hand".
- **Connection off:** no call to Google at all; each step says what to do in the Admin console and IT records it, as now.

## Risks

1. **Forwarding.** The Gmail forwarding permission (`gmail.settings.sharing`) is delegated: it acts as the user, for
   every mailbox in the domain, whatever the admin role or units say. A leaked key could quietly forward the CEO's mail
   to an outside address. "Only to staff inside the domain" would be a rule in our code, not in Google. So forwarding
   stays by hand (an Admin console routing rule). If it is ever added: its own switch, its own approval, and external
   automatic forwarding turned off for the domain first.
2. **Groups.** Group permissions aren't limited by unit: Groups › Manage members works on every group in the domain. A
   leaked key could add someone to a group that opens finance's shared drives; only our code would keep it to the
   Dispatch group. So group membership stays by hand, as forwarding does, and the key has no group write permission.
3. **Auto-reply's permission covers more than auto-reply.** `gmail.settings.basic` also allows Gmail filters on every
   mailbox. A leaked key could add a filter that deletes mail in the CEO's inbox (security alerts, for example). Filters
   can't forward (that needs the other permission). This is why auto-reply waits (decision 9).
4. **The key.** It can read the directory (every user's fields, and every group's membership unless group read can be
   limited to one group), change users inside the three units, and (only if auto-reply is on) change
   Gmail settings anywhere. Mitigations: no super admin, no robot user, change role limited to units, no group or
   forwarding permission, delegation limited to one scope, key creation allowed only in this project, Google-enforced
   expiry, each part switchable, Delete only from a computer with a typed confirmation, 30 actions per person per hour,
   every action recorded with Google's request ID. **If the key leaks:** disable the service account in Google Cloud
   (or remove its admin roles in the Admin console), delete the key and remove the delegation. Deleting the key alone
   leaves the roles in place for any new key. The workspace keeps working by hand.
5. **A live account after leaving.** With forwarding done by a routing rule, the account can be archived on the last day.
   Test before building that a routing rule still delivers mail addressed to an archived or suspended user; if it
   doesn't, the fallback is IT keeping the account active for the forwarding window, signed out, with app access and app
   passwords removed and moved to `/Leavers`, until a Needs you reminder (section 67) says to archive it. **The same
   question applies to leave today:** the On leave checklist asks IT to suspend the account and forward new email to the
   manager, so if a routing rule doesn't deliver to a suspended user, that forwarding already doesn't work.
6. **Delete loses files.** Covered by the Drive transfer choice, its status and the warnings above.
7. **Sign-in.** Linking keyed on Google's subject (not email) and the same-email rule at linking stop someone linking a
   colleague's Google account. If Google is down, staff still sign in with passwords; the last administrator always keeps
   a password and recovery codes.
8. **Reads can be wrong or old.** A read never changes a checklist step or an account; it only shows a difference.
9. **Personal data.** Only the directory fields listed above are read, by naming them in every request, so the rest
   never reaches us by design; mail, files and phone numbers never. Reads are
   replaced each hour, not kept as history. Nothing about applicants or drivers is sent to Google.
10. **Overlapping deploys.** New routes and tables; deploy the API first. An older web shows no Google parts.

## Other companies' email domains (decided Dec 9, 2026)

Accounts at other companies (section 33) have their own company emails at other MCs' domains. **The user confirmed that
these are different domains in separate Google Workspace accounts**, not extra domains of the main account. So:

1. The checks and buttons cover **only the main company's Google account**. The service account, its roles and units
   exist there only.
2. Everything about an email at another MC's domain stays **by hand**, as today: creating it, closing it (Close account
   at another company, section 33), the email step of a removal, and a move's new accounts. Those steps say so and
   show no Google line.
3. Compared with Google says which domain it covers and lists emails at other domains under "Not checked: another
   company's Google account", never as "not in Google".
4. Sign in with Google accepts only the main company domain (`hd`). Staff whose workspace account uses another MC's
   email keep their password. A Google account is only ever linked to the workspace account with the same email (Risk 7).
5. **Main account first (the user's decision, Dec 10, 2026).** The other MCs' Google accounts can be connected later,
   one at a time, each with its own approval: one connection per Google account, each with its own service account and
   key (a leak then reaches one company only, and each can be turned off alone), chosen by the email's domain. Settings
   would list each connection. Before that, check that a service account from our project can be given admin roles in
   another company's Google account, and how Sign in with Google would accept their domains (the main OAuth client is
   "Internal"). Until then, everything in this section stays as it is.
   **Designed and approved Dec 15, 2026 as Design System section 75** (docs/workflow/sheets/section-75-mc-google-domains.md): one connection per MC Google account, each with its own service account, key and OAuth client stored encrypted (GOOGLE_KEYS_ENCRYPTION_KEY), with checks, actions and Sign in with Google per MC; not built yet.

## Decisions (made Dec 10, 2026: the suggested defaults)

1. **Order.** Decided: read-only checks first (a read-only role, no delegation, no writes), then one-click actions,
   then sign-in, then auto-reply.
2. **Google's 2-Step Verification instead of the workspace's code** for non-administrators. Decided: no.
3. **Password sign-in for linked staff.** Decided: keep passwords for a month, then a per-person switch; never for the
   last active administrator.
4. **A key in Render's secret settings**, since keyless federation doesn't work from Render. Decided: yes, with Google's
   key expiry policy at 90 days and key creation allowed only in this project. If the custom role on the service account
   works, the key needs no Gmail permission at all unless auto-reply is approved.
5. **Units.** Decided: the workspace reads the whole domain and changes users only in `/Dispatch`, `/Support` and
   `/Leavers`; IT moves staff into them first, on purpose.
6. **How often to read.** Decided: hourly from 7 AM to 7 PM Eastern, plus on demand and when a checklist opens.
7. **Actions from a phone.** Decided: yes, except Delete.
8. **Moving Drive files before Delete** (one more permission, Data transfer). Decided: yes.
9. **Auto-reply during leave** (the only domain-wide delegation, which also allows filters on every mailbox).
   Decided: later, after checks and actions.
10. **Forwarding by button.** Decided: no, keep it by hand, with the dated step to remove the rule.
11. **Dispatch group by button.** Decided: no, keep it by hand; the checks confirm it.
12. **Restore by button when someone comes back.** Decided: yes for archived or suspended accounts; by hand for one
    deleted less than 20 days ago.
13. **Other MCs' email domains.** Decided Dec 9: separate Google accounts; Dec 10: the main account first, the others
    later, one at a time.
14. **Leave and suspending in Google.** Decided Dec 10: keep today's rule. IT may suspend the account on the leave
    checklist by hand, as now, except when the manager chose an auto-reply (a suspended account gets no mail, so the
    auto-reply would never be sent); the step says so then. **That exception is true today, not only with the button:**
    a manager can already choose Auto-reply for leave, and IT sets it by hand, yet today's suspend step says "Suspend
    the account and sign it out everywhere. Turn on an auto-reply…". So the line belongs on today's leave step now, as
    a small wording fix apart from this plan: with Auto-reply, sign the account out everywhere but don't suspend it.
    Leave with forwarding has the same open question as Risk 5 (does a routing rule deliver to a suspended user?).
    Otherwise the leave step, its restore and AGENTS.md's "On leave" stay as they are.

## What changes in AGENTS.md when built

- Scope: read-only directory checks, and (part 3) creating and closing Google user accounts by button, become authorized
  integrations; this is the explicit exception to "do not create external accounts".
- Identity: Google sign-in for staff as described in `docs/identity-architecture.md`, with the decisions above.
- Security: the new secrets (service account key, OAuth client secret), validated structurally in `validateEnvironment`
  (real Google endpoints only in production, a localhost fake elsewhere, as for Telegram and Claude).
