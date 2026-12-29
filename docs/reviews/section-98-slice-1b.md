# Section 98 slice 1b, the Load recovery group and its messages: code review (Dec 29, 2026)

Rules sheet: [section-98-load-recovery.md](../workflow/sheets/section-98-load-recovery.md). Range reviewed: a72747b1..ca40a1b4. Reviewers: engineer, architect, database, security, privacy, tests and wording, then the judge. No page staff can see changes, so there are no screenshots.

**Verdict:** ready to merge after the Should fix items. No Blockers, 5 Should fix (all fixed) and 5 Later (4 fixed). Security found nothing.

## Should fix, all fixed
1. **The fifth try cut off by a restart** was marked failed and nobody was told. Recovery managers are now told in the same step, and tests cover five failed tries.
2. **The note that slice 4 must not ship in the same deploy** as this slice now shows in `npm run release:list`.
3. **Taps on old buttons** in the group are tested: nothing changes and no alert goes.
4. **/claim or /it written under a photo** is answered as the plain command is.
5. **"New load recovery"** replaces "a load recovery starts", since Start is a button on the page. The alerts card is also true when an administrator chooses people or both.

## Later
- **Open, for slice 4:** a group that was on for claims or IT before it was linked keeps the bot's pinned how-to, old buttons and open requests. The Link dialog must say to use a group of its own.
- Fixed: "Not the same group?" can't turn claims on again there; the GM and turned-off managers are tested as not told; one switch opens Load recovery; clearer words in three places.

## Dropped
- "Lincoln, NE." without "stopped at", and a bare ZIP: the approved sheet's words.
- A staging test list for this slice: the group can't be linked before slice 4. The cases with a real Telegram group (the bot removed and added back, a group upgraded, old buttons, /it and /claim) go on slice 4's list.

## Pass 2 (fix commit 70950e56)
The five reviewers who raised something checked their own findings: all five Should fix items are fixed, nothing nearby broke, nothing new. One comment in the wrong place was moved.
