# Section 103, Rows open their record: design review (Dec 31, 2026)

**Reviewers:** UX, accessibility, wording and architect, then the judge. No security, privacy or database reviewer: it adds no roles, routes, data or messages.
**Verdict:** ready to show after the Should fix items. No Blockers. All eleven are fixed in the sheet and the screens.

## Should fix
1. **missing-state:** the "does nothing" area beside a button followed the table's action mark, which is on Claims' and Load recovery's Status and missing on contact controls. Fixed: any cell or group that holds buttons or contact controls; Status is part of the row (RowsOpenClaimsPhoneScreen).
2. **missing-state:** nothing showed that a row opens once its button is removed. Fixed: an arrow on Applications, Getting ready and Missing details, and since pass 2 on the connections.
3. **wording:** Applications' name isn't a link today. Fixed: it becomes the link Review is, for submitted ones only.
4. **design-mismatch:** Getting ready's name and Open go to different places. Fixed: the name's link goes to Ready for the road.
5. **wording:** Next step words were invented and "Open" had no replacement. Fixed: the workspace's own words, and "Finish the paper file" or "Check the catch-up link".
6. **missing-state:** a press inside a window opened from a row would open the row. Fixed: the window isn't part of the row; a test in slice 1.
7. **scope-value:** rows that press a button need a second set of rules and lose the focus. Fixed: not now by default; the screen is dropped.
8. **design-mismatch:** Open unit and the connections' other Open buttons weren't listed. Fixed: one rule and the full list.
9. **accessibility:** no focus ring drawn on return from a task. Fixed, and the sheet says it shows however the window was closed.
10. **wording:** "Buttons that go", "stays as it is", the register's tabs and Replace key. Fixed.
11. **design-mismatch:** badges, tabs and columns the pages don't have. Fixed.

## Pass 2
The reviewers checked the fixes: all closed, with three new Should fix items, fixed too. **wording:** "Waiting for scans" could be untrue when the link had run out. **design-mismatch:** the Claims phone screen drew a shorter status than the real "Filed with insurer"; at its real length it squeezed the claim's text beside the arrow, so on a phone the Status now has its own line. **missing-state:** a working connection lost Open and showed only its More menu. Fixed: connections get the arrow too.

## Later
Fixed too: list names that were hard to find, Supports and updaters, the phone's Show select. For the build: try the middle button and the double-click in each browser first (slice 1), and consider one listener for the whole workspace instead of one per table.

## For the user
1. Expiring documents and Safety home open the driver or unit named, or stay as they are. **Recommended: open.**
2. Staff accounts, Accounts register › People and IT guides: not now, or the name opens the window and the button goes. **Recommended: not now.**
3. Remove buttons that only open what the row opens, or keep them beside it. **Recommended: remove.**
