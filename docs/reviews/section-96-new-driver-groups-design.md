# Section 96, New driver groups wait for a person: design review (Dec 25, 2026)

Rules sheet: docs/workflow/sheets/section-96-new-driver-groups.md. Screens: Design System section 96 (8 NewGroup*Screen; source docs/new-driver-groups/pages107.cjs). Nothing is built.

## Pass 1
- **Reviewers:** UX, accessibility, wording, architect, privacy, security and database. 54 findings with repeats.
- **No Blockers.** 17 Should fix and 6 Later after the judge joined the repeats.
- **The main changes that came from it:**
  - One card, Driver groups to check, for waiting groups and those that turned themselves on.
  - One window, whose warning always shows: a matching name doesn’t prove whose group it is.
  - The earlier group is a question in that window, never a one-click button on the row.
  - The setting goes away; only the name pattern stays.
  - The security fix is slice 1 on its own, and the Telegram message is slice 2.

## Pass 2: the judge read the revised sheet and screens
- **No Blockers.** 8 Should fix, all written into the sheet and the screens on Dec 25. The judge said no third pass is needed.
  1. Not the same group? never turns the earlier group on.
  2. The older web opens a waiting group with its box unticked, because the API answers what the name says.
  3. Edit asks the earlier group question too, and Yes locks that group’s driver, truck and MC.
  4. With pinning off, the window and the message after it both say the bot posts nothing.
  5. Rules for a group’s new id, the bot coming back, and a name that no longer fits.
  6. Linking a claim to Safety skips groups nobody checked.
  7. Rolling back refuses while any group waits or was left off by a person.
  8. A group that was on and now waits counts as new for the Telegram message.
- The author’s changes for these 8 were checked by the author against the sheet and new pictures, not by another reviewer.

## Left for the user
1. Groups already on stay on until someone checks them. The hole stays open for those groups until then.
2. The switch goes away.
3. The claims manager also gets a Telegram message, at most one an hour.
4. Not included: leaving many groups off at once, and showing whether a person the workspace knows added the bot. The second would be the best evidence for the person who decides.
5. The Russian answer needs a check by someone who writes Russian before slice 1 ships.
