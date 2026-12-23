# Section 87: Accounts register, act from the row

**Status:** drawn Dec 22, 2026, revised after its design review the same day, approved by the user the same day with every default. All three slices are built. Slice 2 was built before section 88's second slice, so it adds the Closed row and the shared closing rule, and section 88 uses them.

**Why:** the review of the register (docs/reviews/accounts-register-2026-12-21.md, findings 7 to 10) found that it flags accounts but gives IT nothing to do about them. The states themselves were fixed on Dec 22 (findings 1 to 6). The user asked for the design, with a "checked, it's closed" button and a warning when two people here hold the same number.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the register, as today | everything below; names are plain text, because the person's page refuses IT |
| Administrator | the register, as today | everything below; names open the person's page |
| Emergency administrator | the register | links to other pages and Export CSV; every button that saves something is hidden, because the API refuses it |
| GM, managers, team leads, Safety, claims, View only | nothing (403, as today) | nothing |

### What each flagged row offers
One button a row, and a ⋯ menu for the rest. "Record as company mailbox" is "Record as company line" for a number.

| Row | Line under the state | Button | Menu |
|---|---|---|---|
| Still open, an open removal lists it | "On their open removal." | Open removal | none |
| Still open, their open removal doesn't list it | "Their open removal doesn't list it." | Record as closed | Open removal, Record as company mailbox |
| Still open, no open removal | "IT's finished removal didn't list it." or "No removal lists it." | Record as closed | Record as company mailbox |
| Still open, but someone here uses it too | "Riley Stone still uses it. If it is Riley's now, ask their manager to record it." | Open removal if one lists it, otherwise Record as company mailbox | none |
| No owner | "People here use it, but it is on nobody's record." | Record as company mailbox | none |
| Held by 2 people, one on an open IT setup | "Correct it on Alex Kim's setup." | Open setup | none |
| Held by 2 people, one on a manager's record | "Ask Jordan Vale's manager to remove it from Jordan's record. If Jordan uses it too, they then add it again as shared." | none | none |
| Held by 2 people, one on an account at another company | "Ask Drew Park's manager to correct the account at Lakeside Logistics." | none | none |
| Held by 2 people, all on finished IT setups | "IT set up both. It can't be corrected here yet." Shown on its own tab, **not counted** in Needs attention | none | none |
| A seat still open for someone who left | "On their open removal." or "No open removal lists it." | Open removal if one lists it, otherwise Open account (Lists, where IT ends it) | none |
| A DAT account over its seats | "End a seat nobody needs, or change the number of seats." | Open account | Edit number of seats (today's dialog) |

- When two people who left held it, the row follows the one whose open removal lists it.
- **Held by 2 people** is new, for two people working here who both have the value on their own records. Someone recorded as using it, someone who took it over, and a holder whose removal is open, or finished before they are marked as left, don't count. Two on managers' records: "Ask the managers of Riley Stone and Chris Banks whose it is. If it isn't their person's, they remove it from the record. If that person uses it too, they then add it again as shared." Two open setups: "It is on the open setups of Alex Kim and Nina Okafor. Correct the wrong one.", with the second one's setup in the menu. With three, it says 3. When several lines fit, the first in the table wins.

### Record as closed
- IT says: I checked in Google or RingCentral, and this account is closed. The workspace changes nothing there.
- **Result:** the state becomes Closed, "Checked by Taylor Brooks, Dec 22, 2026", with the note if there is one.
- **What the dialog promises depends on the account.** If a read covers it: "If it is still on, Compared with Google keeps showing it." If not: "The workspace can't check this account. Once closed here, nothing else will flag it." An email is covered when its domain's checks are on with a good read. A number is covered only when the checks are on and the number itself is in the last read.
- **An account at another company** already has its own Record as closed on the person's page. The register closes that same record, through the same rule, dated today, so the two pages always agree.
  - That record can hold an email and a number with one status, so the dialog names both and asks IT to check both. If the record holds anything the dialog didn't name, the save is refused.
  - The dialog says that only an administrator can open it again, on the person's page.
  - If the email still signs in to a load board seat, the dialog names it, as the person's page does. It is a warning, not a refusal.
  - No note is asked, and the record's own note is never touched.
  - The row then shows Closed, "Recorded as closed by Taylor Brooks, Dec 22, 2026". It has no Not closed: the record is opened again on the person's page, where today's checks are.
  - A closed record at another company is listed only for someone who left, and only when nobody here holds or uses the value. It never makes someone who changed company a holder.
  - If the value is on another record too, both are answered in one save.
  - Section 88 (drawn the same day) closes the same record when a removal finishes. The first of the two built adds the Closed row and the other uses it. **Section 88 slice 2 (merged second, Dec 23, 2026)** uses the Closed row (CLOSED_ELSEWHERE) and closeCompanyAccount, and adds KEPT_FOR and KEPT_OPEN. Record as closed is refused for KEPT_FOR (IT kept it open on purpose, and it isn't flagged), also from that account's number; KEPT_OPEN is flagged and offers it.
- **It answers for the people the dialog named, up to now.** It stops counting when one of them comes back, or when someone marked as left later held it: the rule a company mailbox already follows, in one shared function.
- **One answer per account.** Recording it as closed removes a company mailbox answer, and the other way round, in the same save. An open removal that lists the account always comes first.
- **Not closed** takes it back: it asks first, then the row is flagged again.

### Refused, and why
After a 409 the dialog stays with the reason, its main button and the note go, and the list refreshes behind it. Focus goes to Close (or Open removal), closing asks nothing, and focus then goes to the row's button, or the next row's if it left.

| When | Answer |
|---|---|
| Someone here holds it, or uses it | 409 "Riley Stone holds this now, so it can't be recorded as closed." (or "uses") |
| An open removal lists it | 409 "This is on Sky Martin's open removal. Finish it there.", with Open removal as the button |
| The people who left holding it aren't the ones the dialog named, or the account holds something it didn't name | 409 "This changed meanwhile. Check the row again." |
| Recorded as closed already | saved: the note (empty clears it), who and when are replaced |
| Not closed, but someone checked it again since, or it is undone already | 409 "This changed meanwhile. Check the row again." |
| The note looks like an SSN | 400, as company mailboxes do |

### The rest of the page
- **Nothing flagged (finding 8)** replaces "every account has a holder". Under it, what the register can't check, each a link: DAT accounts with no number of seats (opens the dialog), and sign-ins on "account not recorded" (opens that account). When something is flagged, the same lines sit under the Needs attention card.
- **The description** says office staff aren't in the register.
- **Search (finding 9)** also finds load boards: account, company, person and sign-in. Tab counts are what the search finds; the alert keeps the full counts. "Nothing matches" shows only when the whole tab is empty, with Clear search. A screen reader hears the count.
- **Not a mailbox (finding 10)** asks first, says the note is deleted, and shows an error in its dialog.
- **Also used by** moves under Held by. With no holder it says "Used by".
- **After a save** a line above the tabs says what was recorded and where the row is now, until the next save or search. Focus goes to the next row's button, or the list after the last. Cancel goes back to the row's button or ⋯, and Clear search to the search box.
- **On a phone**, as on Compared with RingCentral: a Show list with counts instead of tabs, and each account as a card with its button on its own line, on every tab. Export CSV stays.

### Kept, and never kept
- **Kept:** kind, the email or number, the note, who and when, until Not closed. Accounts at another company keep only what they keep today. A Mark as known on a compare page ends when the state changes, as its own rule says.
- **Deleted with the person:** when Keeping records deletes a leaver, a closed answer that no remaining record names goes in the same transaction.
- **History:** recorded, recorded again and taken back write list_events (list ACCOUNT_CLOSED) with the kind only, never the address or the note.
- **Never:** passwords, or anything sent to Google or RingCentral. The CSV gains only the new state words.

### Messages and alerts
None.

### Routes
Two POSTs under accounts-register, record and take back, for IT_SPECIALIST and SYSTEM_ADMIN. Each is named exactly in the web's allowlist. Nothing is added for the emergency administrator (a test checks the 403).

### Who decides
The API sends each row its reason code, the removal's or setup's id, whether it can be closed and whether a read covers it, and the page `canChange` and `canOpenMember`. The page only turns them into words. Saving uses the same function that offered the button.

### Migration and rollback (slice 2)
A new table, account_closures, unique by kind and value, additive. list_events gains one list value. The rollback refuses while a row or an event exists.

### During the deploy
API first, no quiet time.
- **Older web:** ignores the new fields. A closed account shows Closed, as today.
- **Older API:** sends no "can be closed", so the new web never shows a button the API doesn't have.
- The two-holders warning is a separate field. The state stays In use, because the Google and RingCentral pages read it.

### Live demo
One row of each kind above, one IT checked, a company mailbox, and a number held by two people.

### Not included
- Correcting a record from the register, or a finished IT setup.
- Office staff emails and numbers, and extensions.
- "Access removed before the last day" and "an older email that was replaced", which still say In use.
- Checking Google or RingCentral from the register: their own pages do it.

### Slices
1. **Open and find** (2 days, no migration): the reasons, Open removal and Open account, plain names for IT, search, Nothing flagged, Not a mailbox asks first, the phone list. Until slice 2, rows meant for Record as closed keep today's mailbox button, and the alert doesn't promise a next step.
2. **Record as closed** (1 to 2 days, with the migration): the button, Not closed, the refusals, Keeping records.
3. **Held by 2 people** (half a day), with Open setup.

### Defaults (approved Dec 22, 2026)
1. Two people who both have the number from finished IT setups: shown, but not counted, because nobody can correct it in the workspace yet.
2. Record as company mailbox goes away on a row whose open removal lists the account. Today it is there, and one press hides a live account from the checks.
3. Record as closed doesn't need a note.
4. IT specialists can use Record as closed, not only administrators.
