# Rules sheet: Section 82, refusing applicants who already work here

**Status:** drawn Dec 17, 2026, revised after its design review the same day, for approval together with the screens (Design System section 82, group "Already here: refused": HereNowStoppedAtCodeScreen, HereNowStoppedAtSubmitScreen, HereNowInvitationsScreen, HereNowInvitationsPhoneScreen, HereNowLetThroughScreen, HereNowLetThroughDoneScreen, HereNowLetThroughReviewScreen, HereNowExpectedEmailScreen, SameNameReviewScreen, SameNameReviewPhoneScreen). Changes section 37's Already here check (docs/areas/onboarding.md); everything not named here stays as it is.

**Why:** an updater who already had a record, a company email and a RingCentral number could fill in a new application, because today the check only warns the manager on the review page. The user decided (Dec 17): refuse anyone who works here now, by email or phone; let people who left apply and come back as today; and warn the manager, never refuse, when only the name matches.

### Who counts as "here now"
A dispatcher, support or updater whose record is Onboarding, Active (on notice too) or On leave. Someone who Left isn't: they can apply, and approval links the new record to the old one, as today. A match is found the way section 37 finds it: personal emails and phones (application or corrected), what a manager recorded, contacts staff added, company emails IT recorded and open accounts at other companies. Load board sign-ins are never compared.

### What changes
1. **Refused at the code (email).** After the correct code, before the link is claimed: if the verified email belongs to someone here now, the applicant sees "We can't start an application with this email. Talk to the manager who sent you this link." The code field and Verify go; the one button is "Use a different email". They never see who matched. The link stays unclaimed; the code is used up.
2. **Refused at Submit (phone).** At Submit and Resubmit: if the personal phone belongs to someone here now, a warning at the top of Review says "We can't send this application yet. Check your personal phone number. If it's right, talk to the manager who sent you this link, then submit again once they've checked. Your answers are saved", with Change phone. Warning, not danger: family may share a phone.
3. **Invitations says why.** A stopped row has the status **Stopped**, a badge ("Stopped: email already here" or "Stopped: phone already here") and a line naming who matched, linked to their page when the manager may open it (a plain name otherwise). Stopped rows come first, and a **Stopped** tab counts them. The dispatch manager then promotes the person, or corrects their record, instead of a second application.
4. **A stop is kept.** When a link stopped at the code is later claimed with another email, the row keeps "Earlier stopped: first verified an email that belongs to Casey Morgan", and the review page's Already here? card lists that match too.
5. **Let a different person through (phone only).** On a phone stop the manager has "Let them send…": a confirm dialog naming who matched, whose main button is "Let them send". Who and when are kept; the row says "Let through by you, Dec 17" with **Undo** until they submit. The review page still shows the phone match, read-only, with who let them through, and asks no tick. An email stop can't be let through: an administrator corrects the other record's email, as today.
6. **No phone probing.** After 3 different phones are stopped on one link, Submit stays locked ("Talk to the manager who sent you this link") until the manager lets them through or revokes the link. The count is per link, kept with the stop.
7. **Same name: a warning on the review page.** When the first and last name of the legal or American name match, ignoring case, spaces and accents, someone's American name, legal name or other name, and nothing matched by email or phone, the review page shows "Sam may already be here" (the same words as section 37) and a **Possibly the same person** card with each match (name, position, MC, status, which name matched). Here now and Left both count. It never refuses and asks for no tick.
8. **Approval keeps today's checks** as the backstop: an email of someone here now refuses; a phone needs "different person" unless the manager let them through.
9. **Create with options** refuses an expected email that belongs to someone here now, before the link exists: "Casey Morgan already works here with this email. Promote them, or correct their record, instead of a new application."

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Applicant | the refusal text only, never a name | use another email; change their phone |
| Dispatch manager | stopped rows and matches for invitations in their scope | open the match's page when in their scope; let a different person through (phone); undo it |
| Administrator, GM | as today on Invitations and review | as a dispatch manager |
| Team lead, IT, Safety, Claims, View only | nothing new | nothing |

### Refused, and why
- Email of someone here now at the code → 409 with the applicant text above; nothing names the person.
- Phone of someone here now at Submit → 409, unless let through; a fourth different stopped phone on one link → 409 until the manager acts.
- Let through on an email stop, on a row not stopped, or by someone outside the invitation's scope → 400 / 404 as for other invitation actions. Undo after they submitted → 409. A stale row (someone else acted) → 409, the page reloads.
- Expected email of someone here now in Create with options → 400 with the text in point 9.
- Catch-up paperwork links are never checked (the record already exists), as today.

### Kept, and never kept
- On the invitation: each stop (the matched member, on email or phone, when) and the count of different stopped phones; who let them through and when, or undid it. Kept as long as the invitation (its retention rules apply).
- Never kept: the email or phone the applicant tried when it was refused. Never shown to the applicant: who matched, or that anyone did.
- The applicant activity log records "Stopped: already here" without the matched person's name.

### Messages and alerts
None new: the applicant goes back to their manager anyway, and Invitations shows the stop first, in its own tab.

### Migration and rollback
Additive: an invitation_stops table (invitation, member matched, on, when) for every stop, so an earlier one survives a later claim, and on invitations stoppedPhones (count), letThroughBy and letThroughAt. Rollback refuses while any stop is recorded.

### During the deploy
API first. An older web shows no badge, tab or Let them send (the API sends new fields; the schemas keep unknown fields, and the Stopped status gets the neutral fallback label). The web sends Let them send and Undo only when the API sent the stop.

### Live demo
One link stopped at the code (email, Casey Morgan), one stopped at Submit (phone, Riley Santos), one claimed later with "Earlier stopped", one let through with Undo, and an application under review with a same-name match.

### Not included
- Refusing on a name match (names repeat).
- Telling the applicant who matched, or alerting the person who matched.
- Driver applications (Safety) and staff accounts: dispatcher onboarding only.
- Merging two records that already exist.

### Decisions (default, confirm)
1. **Phone stops can be let through** by the manager, and undone until they submit (point 5). Alternative: a phone stop is final; the applicant must use another phone.
2. **After a let-through, approval shows the match read-only and asks no tick** (point 5). Alternative: approval asks "different person" again.
3. **Three different stopped phones lock Submit** on that link (point 6). Alternative: no limit.
4. **"Use a different email" stays** after a refusal at the code, with the stop carried forward (points 1 and 4). Alternative: remove it, so they must go through their manager.
5. **No new alert**: the Stopped tab and status show stops. Alternative: a bell message to the link's manager.

### Slices
1. Refused at the code (email), the stops table, Invitations status, badge, tab and Earlier stopped, and point 9 (about 1 day).
2. Refused at Submit (phone), the probing limit, Let them send and Undo, and the review page after a let-through (about 1 day).
3. Same name on the review page (about half a day).
