# Section 87: Accounts register, act from the row

**Status:** drawn Dec 22, 2026, waiting for the user's approval. Nothing is built.

**Why:** the review of the register (docs/reviews/accounts-register-2026-12-21.md, findings 7 to 10) found that it flags accounts but gives IT nothing to do about them. The states themselves were fixed on Dec 22 (findings 1 to 6). The user asked for the design, with a "checked, it's closed" button and a warning when two people here hold the same number.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the register, as today | everything below; names are plain text, because the person's page refuses IT |
| Administrator | the register, as today | everything below; names open the person's page |
| Emergency administrator | the register | nothing below: no buttons |
| GM, managers, team leads, Safety, claims, View only | nothing (403, as today) | nothing |

### What each flagged row offers
One button a row, and a ⋯ menu for the rest.

| Row | Why it is flagged (one line under the state) | Button | Menu |
|---|---|---|---|
| Still open, their removal is open | "On their open removal." | Open removal | Company mailbox (or Company line) |
| Still open, a finished removal didn't list it | "IT's finished removal didn't list it." | Record as closed | Company mailbox (or line) |
| Still open, no removal at all | "IT was never asked to close it." | Record as closed | Company mailbox (or line) |
| Still open, but someone here uses it too | "Riley Stone still uses it." | Company mailbox (or line), or Open removal when one is open | none |
| No owner | "Used by Riley Stone, held by nobody." | Company mailbox (or line) | none |
| Held by 2 people here | "One of them only uses it, or a record is wrong. Their manager corrects it with Edit on their page." | none | none |
| A seat still open for someone who left | | Open removal, or Open account (Lists, where IT can end it) when no removal is open | none |
| A DAT account over its seats | | Open account | none |

- When two people who left held the same account, the button follows the one whose removal is open.
- **Held by 2 people** is new. Two people working here both hold the same email or number on their own records. It is a warning, counted in Needs attention. Someone recorded as using it, or who took it over from a leaver, is not a second holder.

### Record as closed
- IT says: I checked in Google Workspace or RingCentral, and this account is closed. The workspace changes nothing there.
- **Result:** the state becomes Closed, with "Checked by Taylor Brooks, Dec 22, 2026" and the note if there is one.
- **It answers for the people who left holding it, up to now.** It stops counting when one of them comes back, or when someone marked as left later held it. This is the rule a company mailbox already follows.
- **It never hides a live account elsewhere.** Compared with Google and Compared with RingCentral keep showing an account they still read as on. The dialog says so.
- **Undo closed** is in the row's menu. It asks first, then the row is flagged again.

### Refused, and why
| When | Answer |
|---|---|
| Someone here holds it or uses it | 409 "Riley Stone holds or uses this now, so it can't be recorded as closed." The page reloads. |
| Their removal is open and lists it | 409 "This is on Casey Hart's open removal. Close it there." |
| Nobody who left holds it any more | 409 "This changed meanwhile. Reload and try again." |
| Recorded as closed already | saved again with the new note, never an error |
| Undone already | 404 "Already undone. Reload." |
| The note looks like an SSN | 400, as company mailboxes do |

### The rest of the page
- **Nothing flagged (finding 8):** the green message says "Nothing flagged", and under it what the register can't check: DAT accounts with no number of seats, and sign-ins on "account not recorded". It no longer says every account has a holder. The page's description says it covers dispatchers, supports and updaters, not office staff.
- **Search (finding 9)** also finds load boards: account, company, person and sign-in. Every tab's count is what the search finds, and an empty tab says "Nothing matches" with Clear search. The alert keeps the full counts.
- **Not a mailbox (finding 10)** asks first, says the note is deleted, and shows an error in its dialog.
- **Also used by** moves under Held by, so it shows at every width.

### Kept, and never kept
- **Kept:** kind, the email or number, the note, who and when, until undone. Undo deletes the row.
- **History:** recorded and undone write list_events (list ACCOUNT_CLOSED) with the kind only, never the address or the note.
- **Never:** passwords, or anything sent to Google or RingCentral. The CSV gains nothing but the new state word.

### Messages and alerts
None.

### Migration and rollback (slice 2)
A new table, account_closures, unique by kind and value, additive. list_events gains one list value. The rollback refuses while a row or an event exists.

### During the deploy
API first, no quiet time.
- **Older web:** ignores the new fields. An account recorded as closed shows Closed, as today.
- **Older API:** sends none of them, so the new web shows today's buttons only.
- The two-holders warning is a new field. The state stays In use, because the Google and RingCentral pages read it.

### Live demo
One row of each kind above, a closed one IT checked, a company mailbox, and a number held by two people.

### Not included
- Correcting a record from the register, or IT opening people's pages.
- Office staff emails and numbers, and extensions.
- "Access removed before the last day" and "an older email that was replaced", which still say In use.
- Checking Google or RingCentral from the register: their own pages do it.

### Slices
1. **Open and find** (1 to 2 days, no migration): Open removal and Open account, plain names for IT, the reason line, Held by 2 people, search, Nothing flagged, Not a mailbox asks first.
2. **Record as closed** (1 day, with the migration): the button, Undo closed, and its refusals.

### Defaults to confirm
1. Two people holding one number is a warning with no button for IT; their manager corrects it. **(default, confirm)**
2. Record as closed doesn't ask for a note; it is optional. **(default, confirm)**
3. IT specialists can use Record as closed, not only administrators. **(default, confirm)**
