# Rules sheet: Section 82, refusing applicants who already work here

**Status:** drawn Dec 17, 2026, revised after its design review and two outside reviews (Dec 17 and 18), for approval together with the screens (Design System section 82, group "Already here: refused": HereNowStoppedAtCodeScreen, HereNowCodeMessagesScreen, HereNowWelcomeBackScreen, HereNowStoppedExpectedLinkScreen, HereNowStoppedAtSubmitScreen, HereNowLockedSubmitScreen, HereNowInvitationsScreen, HereNowLockedInvitationsScreen, HereNowInvitationsPhoneScreen, HereNowLetThroughScreen, HereNowLetThroughDoneScreen, HereNowLetThroughReviewScreen, HereNowEarlierStoppedReviewScreen, HereNowExpectedEmailScreen, HereNowExpectedLeftScreen, SameNameReviewScreen, SameNameReviewPhoneScreen). Changes section 37's Already here check (docs/areas/onboarding.md); everything not named here stays as it is.

**Why:** an updater who already had a record, a company email and a RingCentral number could fill in a new application, because today the check only warns the manager on the review page. The user decided (Dec 17): refuse anyone who works here now, by email or phone; let people who left apply and come back as today; and warn the manager, never refuse, when only the name matches.

### Who counts as "here now"
A dispatcher, support or updater whose record is Onboarding, Active (on notice too) or On leave. Someone who Left isn't: they can apply, and approval links the new record to the old one, as today. After the code they see "Welcome back to UGEM. We have your earlier record. Fill in this application as usual; your manager links it to your earlier record when they review it" above Continue (HereNowWelcomeBackScreen; the user's decision, Dec 18), only when their own personal email matched (a company email may be shared). Nothing stops them, and a phone match at Submit with someone who left says nothing to the applicant. A match is found the way section 37 finds it: personal emails and phones (application or corrected), what a manager recorded, contacts staff added, company emails IT recorded and open accounts at other companies. Load board sign-ins are never compared.

### What changes
1. **Refused at the code (email).** After the correct code, before the link is claimed: if the verified email belongs to someone here now, the applicant reads a message about their own record, by its position and status (the user's decision, Dec 18; every one on HereNowCodeMessagesScreen). Safe here: the code proved the inbox is theirs, so it tells them only about themselves. Each names their position in words (dispatcher, updater or support), never a manager, MC or team:
   - **Updater or support, Active:** "You're already in the UGEM workspace as an updater. You don't need a new application. If you're moving up to dispatching, your manager can promote you in the workspace. Talk to the manager who sent you this link."
   - **Dispatcher, Active:** "… as a dispatcher. You don't need a new application. If your MC, team or job title is changing, your manager can update your record. …"
   - **On notice (Leaving):** "… If you're staying after all, your manager can cancel your notice. …"
   - **Onboarding:** "You're already joining UGEM as a dispatcher. Your application is approved and your setup is under way, so there's nothing more to send here. Your manager will tell you when you're ready to start."
   - **On leave:** "… as an updater, on leave. You don't need a new application. When you're back, your manager records your return. …"
   - **General:** "You're already in the UGEM workspace. This email is already on file, so you don't need a new application. Talk to the manager who sent you this link." Used when the match is on a company email (it may be shared with someone else under section 35, so the inbox owner may not be that person), or when the email matches more than one record.
    The code field and Verify go; the one button is "Use a different email", and a link made for one expected email shows the same message with no button. They never see which record, position or manager matched. The link stays unclaimed; the code is used up.
2. **Refused at Submit (phone).** At Submit and Resubmit: if the personal phone belongs to someone here now, a warning at the top of Review says "This phone number is already on file with us. If it's yours, you may already be in the workspace: talk to the manager who sent you this link. If someone in your family uses this number, your manager can let you send. Your answers are saved", with Change phone. It says the number is on file, never whose: the phone isn't verified, so anyone could type it (decision 6). Warning, not danger: family may share a phone.
3. **Invitations says why.** A stopped row has the status **Stopped** (once, in the Status column) and one plain line in the applicant cell: "Email already here, Dec 17: Casey Morgan, Active dispatcher" or "Phone already here, …". Stopped rows come first, and a **Stopped** tab counts them. The name and position show to anyone who sees that invitation; the MC, status and link to the page only when they may open that record (the same in the Let them send dialog). The manager then promotes the person, or corrects their record, instead of a second application.
4. **A stop is kept.** When a link stopped at the code is later claimed with another email, the row keeps "Earlier stopped, Dec 15: first verified an email of Casey Morgan", the review page's Already here? card lists it, and **approval needs the "different person" tick** for that match, as a phone match does today. So a person here now can't get through with a new email and a new phone.
5. **Let a different person through (phone only).** On a phone stop the manager has "Let them send…": a confirm dialog (Cancel or Let them send) naming who matched. It covers that one phone and that one matched person: a different phone that matches anyone stops Submit again. It also clears the probing lock (point 6). Who and when are kept; the row says "Let through by you, Dec 16: not Riley Santos" with **Undo** until they submit (Undo puts the stop back). The review page still shows the phone match, read-only ("Personal phone, let through"), and asks no tick. An email stop can't be let through: an administrator corrects the other record's email, as today.
6. **No phone probing.** After 3 different phones are stopped on one link, Submit stays locked (HereNowLockedSubmitScreen: "We can’t send this application. Talk to the manager who sent you this link", no Change phone, Submit disabled) until the manager acts. The Invitations row says "3 phones stopped, Submit locked. The latest, Dec 17: Riley Santos" with **Let the latest send…** (HereNowLockedInvitationsScreen); only the latest number’s match is shown, and letting it through unlocks Submit for that phone. Or the manager revokes the link. The count is per link: different numbers are told apart by their keyed hashes (see Kept). The phone warning says the number is on file, never whose (decision 6).
7. **Same name: a warning on the review page.** The first and last name of the legal or American name are compared with everyone's American, legal and other names, here now or Left, using the spelling keys Co-driver's masking already uses (name-variants.ts: case, accents and common spellings fold, so Aibek, Aybek and Айбек match). The keys are worked out in the API on each review (the workspace has a few hundred people; no key column is stored), and name-variants.ts moves from the IT module to a shared folder (apps/api/src/common) in slice 3, so onboarding doesn't import IT code. Matches not already listed by email or phone show as "Sam may already be here" (section 37's words) and a **Possibly the same person** card: name, position, MC, status and which name matched. It never refuses. A match with someone who **Left** offers "Sam is Sammy Rivera coming back", which links the records as a rehire does (decision 7), on the phone too. Two guards, because the keys lean towards matching: the server works the name match out again at approval and accepts "coming back" only for someone who left and still matches (as it does today for an email or phone match); and when two or more people who left match, the manager picks one from a list instead of ticking one box.
8. **Approval keeps today's checks** as the backstop: an email of someone here now refuses; a phone, or an earlier email stop (point 4), needs "different person" unless the manager let that phone through.
9. **Creating the link.** Create with options checks the expected email as the manager types it, and, the manager being staff, names the person and the next step:
   - **Someone here now: refused** (Create link disabled), by position and status: an updater or support, "Casey Morgan already works here as an updater (Northwind Freight). To make them a dispatcher, promote them from their page; no new application is needed"; a dispatcher, "… If their MC, team or job title is changing, change it on their page"; on notice, "… cancel their notice instead"; on leave, "… record their return instead"; Onboarding, "… already being set up". With Open their page (HereNowExpectedEmailScreen). MC shown only when the manager may open that record.
   - **Someone who left: not refused.** A note: "Jesse Lin worked here before. Dispatcher at Blue Ridge Logistics until Oct 31, 2026. You can bring them back with Rehire on their page (same record; IT can restore their email and number), or create this link to collect new details, photos, NDA and SOP. Approval links the two records" (HereNowExpectedLeftScreen).
   - **Create link with no expected email** (anyone with the link) can't be checked before it's opened; the applicant is checked at the code and at Submit as above.

### States
An invitation's states stay as today (Not opened, In progress, Submitted, Expired, Revoked); **Stopped** is shown on top of them while a stop is open:
- **Not opened or In progress → Stopped:** a refusal at the code (the link stays unclaimed) or at Submit.
- **Stopped → Not opened:** never; a code stop stays shown until the link is claimed, expires or is revoked.
- **Stopped → In progress:** the link is claimed with another email (the stop becomes "Earlier stopped"), or the manager lets the phone through. **Undo** goes back to Stopped.
- **Expired or Revoked win:** an expired or revoked link shows that status, with the stop line kept for the record.
- **The same person matched again** on the same link (the same email, or another email of theirs) keeps the one stop, its time moved on, since the email itself isn’t kept; a match with a different person adds another stop. A phone stop counts once per different number (by its keyed hash).

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Applicant | at the code, their own position and status in words; at Submit, only that the number is on file; never a name, manager, MC or team | use another email (not on an expected-email link); change their phone |
| Dispatch manager | stopped rows and matches for invitations in their scope; MC, status and link only for records they may open | let a different person through (phone); undo it; tick "different person" or "coming back" at approval |
| Administrator, GM | as today on Invitations and review | as a dispatch manager |
| Team lead (no Invitations), IT, Safety, Claims, View only | nothing new | nothing |

### Refused, and why
- Email of someone here now at the code → 409 with the applicant text above; nothing names the person.
- Phone of someone here now at Submit → 409, unless that phone was let through for that person; a fourth different stopped phone on one link → 409 until the manager acts.
- Approval with an earlier email stop or an unlet phone match and no "different person" tick → 400, as section 37's phone rule.
- Let through on an email stop, on a row not stopped, or by someone outside the invitation's scope → 400 / 404 as for other invitation actions. Undo after they submitted → 409. A stale row (someone else acted) → 409, the page reloads.
- Expected email of someone here now in Create with options → 400 with the text in point 9.
- Catch-up paperwork links are never checked (the record already exists), as today.

### Kept, and never kept
- In invitation_stops: each stop (the matched member, on email or phone, when) and, for a phone stop, a keyed hash of the number's digits (HMAC with a server secret, so the number can't be read back or looked up), only to tell a new number from one already stopped. If the matched person's record is later deleted under the keeping-records rules, the stop keeps its kind and time and shows "someone whose record was deleted". On the invitation: who let a phone through, that phone and when, or that they undid it. The phone is kept only once a manager lets it through (the application already holds that number). Kept as long as the invitation (its retention rules apply).
- Never kept: the email the applicant tried when it was refused, or a refused phone in readable form (only its keyed hash). Never shown to the applicant: who matched.
- The applicant activity log records "Stopped: already here" without the matched person's name.

### Messages and alerts
None new: the applicant goes back to their manager anyway, and Invitations shows stops first, in their own tab and status.

### Migration and rollback
Additive: invitation_stops (invitation, member matched (set to empty if that record is deleted), on, phoneHash for a phone stop, when), and on invitations letThroughBy, letThroughPhone and letThroughAt. The probing count is the number of different phone hashes on the link, so nothing else is stored for it. Rollback refuses while any stop is recorded.

### During the deploy
API first, then the web right after, at a quiet time. Until the web updates, an applicant stopped at the code or at Submit sees the older web's general "couldn't continue" message instead of the refusal text, and managers see no Stopped status, tab or Let them send (the schemas keep unknown fields; Stopped gets the neutral fallback label). The web sends Let them send and Undo only when the API sent the stop.

### Live demo
One link stopped at the code (email, Casey Morgan), one stopped at Submit (phone, Riley Santos), one claimed later with "Earlier stopped" and its review needing the tick, one let through with Undo, and an application under review with a same-name match, one of them someone who left.

### Not included
- Refusing on a name match (names repeat).
- Telling the applicant who matched, or alerting the person who matched.
- Driver applications (Safety) and staff accounts: dispatcher onboarding only.
- Merging two records that already exist.
- Names with no common spelling key (a nickname, a changed last name): only what name-variants.ts folds.
- Kyrgyz patronymic surnames written with "uulu" or "kyzy" (Azamat Bekov against Azamat Bek uulu) may not match: first and last name are compared as written.

### Decisions (default, confirm)
1. **Phone stops can be let through** by the manager for that phone and person, and undone until they submit (point 5). Alternative: a phone stop is final.
2. **After a let-through, approval shows the match read-only and asks no tick** (point 5). Alternative: ask again.
3. **Three different stopped phones lock Submit** on that link (point 6). Alternative: no limit.
4. **"Use a different email" stays** after a refusal at the code, with the stop carried forward and the tick at approval (points 1 and 4). Alternative: remove it.
5. **No new alert**: the Stopped tab and status show stops. Alternative: a bell message to the link's manager.
6. **The Submit warning says the number is already on file** (the user chose this wording Dec 18), never whose. It does tell anyone who types a number that UGEM knows it; the limit in decision 3 (three numbers per link) keeps that from being used to look numbers up. Alternative: a vaguer "We can't send this application" that doesn't mention the phone. At the code the message says plainly "You're already in the UGEM workspace", since the code proved the email is theirs.
7. **A same-name match with someone who left can be taken as them coming back** (point 7). Alternative: names only warn; a returning person with a new email and phone gets a new, unlinked record.

### Slices
1. Refused at the code (email, both kinds of link), invitation_stops, Invitations status, line, tab and Earlier stopped, and point 9 (about 1 day).
2. Refused at Submit (phone), the phone hashes and the probing lock with its two screens, Let them send and Undo, and approval's tick for an earlier stop or a phone, and the review page after a let-through (about 1½ days).
3. Same name on the review page: name-variants.ts moved to a shared folder, the keys worked out in the API, "coming back" with its two guards (about 1 day).
