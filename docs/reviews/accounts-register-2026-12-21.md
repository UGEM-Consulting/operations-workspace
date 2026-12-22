# Accounts register: review of the page as built (Dec 21, 2026)

Review only, on `origin/dev` 15e03bf5. No product code changed. The bar is docs/workflow/review.md.

**How it was checked:** the code and area docs were read. Ten scenarios ran through the API on a local test database with fictional people, in a throwaway test that wasn't kept. The page was opened in the live demo at 1366, 768 and 390px, as an administrator and as an IT specialist. Production and staging weren't opened, so how many real rows are affected isn't known.

"Proved" means the scenario was run or seen. "Read" means it follows from the code.

## Answers
1. **Is the data right?** Mostly for people working here with one email and one number. It can be wrong for people who left, moved MC or were promoted: five wrong states were proved.
2. **Can IT act from here?** Hardly. The only button on a flagged row is Company mailbox, and an IT specialist gets Access denied on every person link.
3. **What is missing?** Extensions, Open removal, free paid seats, and office staff.
4. **Is it a base for RingCentral?** Not yet. Findings 1–5 would carry into that comparison, and extensions and office staff aren't in the register at all.

## What works
- Read live, so there is no second copy to go stale.
- A plain rehire then a second leaving shows correctly (LEFT_OPEN while the second removal is open).
- A shared sign-in counts once; paid seats are version-checked; the CSV leaves out load board sign-ins.
- Managers get 403; company mailbox history never keeps the address.
- Fast enough: 600 people made 1,202 rows in 20 ms and 264 kB on this computer. No paging needed.

## Blockers
None. Findings 1 to 3 come closest: they can hide an account that is still open, but the removal checklist, or Compared with Google for emails at a domain it reads, still shows most of them.

## Should fix
**1. Closed can mean "never closed". Proved.** `apps/api/src/modules/it/accounts-register.ts:46`
- `removed` asks whether the person has a finished removal, not whether that removal covered this account.
- Example: Sky had (202) 555-0181 as a support and got 0182 when promoted. The removal named only 0182. Once it finished, 0181 also showed Closed, though nobody was asked to close it.
- The same happens to an email on the manager's record that differs from IT's.
- Fix: an account is closed only when a finished removal's own list (`profile`: main accounts and accounts at other companies) names that email or number.

**2. Someone who quits during setup disappears. Proved.** `accounts-register.ts:47`
- Leaving cancels an unfinished setup, and the register skips cancelled setups. The removal still lists the account.
- Example: IT records mid@example.test and a number, and the new hire quits before setup finishes. Both rows vanish while the removal is open.
- Compared with Google would then say "Nobody here" and offer to record it as a company mailbox (read).
- Fix: also read the setup a removal names, as `memberSetups` in `it/removal.ts:43` does.

**3. Company mailbox hides a real holder or leaver. Proved.** `accounts-register.ts:84`
- MAILBOX is decided before every other state.
- Example: a recorded mailbox is later given to a dispatcher, who leaves with the removal still open. It still says Company mailbox and isn't counted.
- It is also the only button on a leaver's row, so one press clears a warning about an account they may still be able to use.
- Fix: someone working here, or a leaver whose account isn't closed, comes before MAILBOX. The row can still say it is a company mailbox.

**4. A recorded mailbox can vanish with no way back. Proved.** `accounts-register.ts:64-88`; the promise is in `apps/web/src/features/google/compare.tsx:210`
- Rows are built only from people's records, so a mailbox nobody's record names isn't listed.
- Example: IT records desk@ from Compared with Google, which says "It joins the Accounts register". It doesn't, and it leaves the comparison too, so it can't be seen or removed anywhere.
- Fix: list every recorded mailbox.

**5. After a move, closed accounts still show In use. Proved.** `apps/api/src/modules/company-accounts/account-requests.ts:230-236`
- The move updates only the newest setup. The manager's record keeps the old email and number.
- Example: a dispatcher with both a manager's record and an IT setup moves MC, and IT closes the old accounts. They show In use beside the new ones.
- Compared with Google would call the old email "Suspended, still working" (read).
- Fix: retire the old values on the record and earlier setups, as a rehire does (`dispatch/bring-back.ts:337`). In the register, treat a value as closed when that person's closed account at another company has it.

**6. An account at another company stays "Still open" for good. Proved.** `accounts-register.ts:53-54`; `apps/api/src/modules/it/it.service.ts:471`
- Finishing a removal doesn't close these accounts, and the register never counts them as closed.
- Example: the removal lists other@example.test, IT finishes it, and the register still flags it.
- The docs describe this rule, but the result is a false warning. Recording it closed is on a page an IT specialist can't open.
- Fix: the rule in finding 1 covers it.

**7. Flagged rows lead nowhere. Proved.** `apps/web/src/features/it/accounts-register.tsx:64, 70, 76, 94`
- The page says to close accounts "from the person's page". An IT specialist gets Access denied there (API 403). Administrators can open it.
- The approved screen (section 67) had Open removal on these rows. It wasn't built.
- Fix: send the open removal or setup id, as Compared with Google does, and show Open removal. Link names only for those who can open the page.

**8. The green message says too much. Read.** `accounts-register.tsx:77`
- "Every email, number and seat has someone here who holds it" also shows with company mailboxes, closed accounts, seats on "account not recorded" and accounts with no paid count.
- Fix: say "Nothing flagged", and name what can't be checked, such as "2 accounts have no paid seat count".

**9. Search skips load boards. Proved.** `accounts-register.tsx:93-94, 98`
- Searching "zzzz" still lists all 4 load board accounts and the over-paid line.
- Fix: search account, company, holder and sign-in there too.

**10. "Not a mailbox" can fail silently. Read.** `accounts-register.tsx:50, 69`
- Errors show only inside the two dialogs, and this button has none. It also deletes the note with no confirmation.
- Fix: show the error on the page and confirm first.

## Later
- Tab counts don't follow the search (proved, `accounts-register.tsx:86-88`).
- "Also used by" is hidden from 640 to 1023px, and load board "Who" from 640 to 767px, with no other way to see them. Both show on phones and laptops (`:66, :103`).
- At 390px the "Still open for someone who left" badge spills past its edge, and at every width the over-paid line touches the card's edge (`:92`).
- A closed account at another company disappears instead of showing Closed (`accounts-register.ts:53`).
- The demo lists sign-ins used but no names under Who, so it can't show that column (`apps/web/src/demo/admin.ts`).
- Tests cover only LEFT_OPEN and MAILBOX. IN_USE, NO_OWNER, CLOSED and accounts at other companies have none.

## Judgement calls for the user
- **Access removed before the last day:** the account says In use although IT has turned it off (proved). Suggest a state "Access removed". It needs a design.
- **An older email or number that was replaced:** it shows In use beside the new one (proved). Suggest "Replaced, check it's closed". It needs a design.
- **Added as Left, IT never asked:** "Still open" is a guess for these. Suggest "Nobody asked IT to close it".
- **One number held by a leaver and by someone here:** it says In use and isn't flagged (proved). The removal is still open in IT tasks, so this may be enough.
- **Free seats:** the approved screen showed "17 of 18, 1 free". The page shows only Over, so paid seats nobody uses aren't pointed out.
- **Office staff:** the page says "every company email", but managers, Safety, claims and IT staff sign-ins aren't in it.

## For section 85 (RingCentral)
- Fix findings 1–6 before its slice 2 exports `accountHolders()`.
- **Extensions:** the register doesn't read them, and the "another extension" check needs them. Take the extension only from the record that holds the same number, as `mainAccounts` does.
- **Office staff numbers:** the workspace doesn't record them, so every staff member with a direct number would show as "nobody here". The sheet offers only Mark as known or Record as company line, and a person's number isn't a company line. The sheet needs an answer before it is approved.

## Leads checked
| Lead | Result |
|---|---|
| Search misses load boards; counts don't follow | Confirmed |
| Replaced values still In use | Confirmed for a move and for a promotion; a rehire is handled |
| Rehired, leaves again, shows Closed | Dropped: the rehire reverses the first removal |
| Mailbox with no record vanishes | Confirmed |
| MAILBOX hides other states | Confirmed |
| No direct way to act | Confirmed, and IT specialists are refused on the person's page |
| Green message | Confirmed by reading |
| Extensions missing | Confirmed |
| Columns hidden on small screens | Partly: only between phone and laptop widths |
| No paging | Dropped: not a problem at this size |

## Recommended first slice: the states tell the truth
Findings 1–6 with a test for each state. One API rule file, a small change to the move, and tests. No migration, no new screen and no new wording, so no design is needed. After it ships, some accounts now shown as Closed will be flagged; each is one to check.

Second slice, designed first: findings 7–10, extensions, free seats and the new states from the judgement calls.

## Findings 1–6 fixed (Dec 22, 2026)
Built as recommended: no migration, no new screen or wording. A test covers each state (offboarding.integration "the Accounts register's states", account-requests.integration "retires the old email and number…").
- **1 and 6:** an account is closed only when a finished removal's own list names it, accounts at other companies included.
- **2:** a setup the leaving cancelled counts while the removal lists what IT recorded on it.
- **3:** someone working here comes before Company mailbox. For a leaver, IT's answer stands only when it was recorded after they were marked as left, so the button on a leaver's row still works.
- **4:** every mailbox is listed. Compared with Google doesn't call one "not in Google" when nobody holds or uses it: it may be a group.
- **5:** a finished move retires the old values from the record and other setups. Moves finished earlier are read correctly by the register; their records aren't changed.

**After it ships:** some accounts shown as Closed will be flagged as still open, because no removal ever named them. IT checks each one. There is still no way to say "checked, it's closed" except Company mailbox; a proper button belongs to the designed second slice (findings 7–10). Marks as known on Compared with Google come back once for a row whose state changed.

### Code review of the fixes (c0918294)
Engineer, architect, database and tests; no page was changed, so no page reviewers. The building session judged the findings itself against the code (no separate judge). No Blockers. All fixed:
- An account handed to someone who later left showed Closed while still open (engineer, tests).
- Finishing a move could fail every time for someone with a dispatcher setup from before company emails were recorded (database).
- "Retire an old account" was written twice; moves and rehires now share retireAccounts (architect).
- After a move, Compared with Google called a correctly suspended old email "nobody here" (engineer).
- IT's setup page said "replaced when they came back" after a move: now "replaced later" (engineer, architect, database).
- A mailbox recorded before someone left couldn't be confirmed again: recording it again now counts, and the row keeps its Company mailbox button (engineer).
- Tests that couldn't fail for the other setups and older moves (tests).
- Taken too: setups are locked before the person, as elsewhere; leaving times are read once, only when a mailbox exists.

Pass 2 (7d9f0f13): every finding fixed, no Blocker. One more, fixed: on those old setups the number now retires too (an empty retired email says none was recorded), so a rehire never keeps it as theirs. And a handed-over account closed at an earlier leaving isn't flagged again when its receiver comes back and leaves once more.

Later: in a two-step hand-over, the last receiver leaving while the middle one's removal is open can leave the number flagged; and moves finished before Dec 22 leave their old values on the records; once they are retired (count them first), the register's movedAway rule can go.
