# Section 105 design review: Connect Telegram

Dec 31, 2026. Design only: nothing is built. Sheet: docs/workflow/sheets/section-105-connect-telegram.md. Screens: docs/telegram-connect/pages116.cjs.

**Reviewers:** UX, accessibility, wording, architect, privacy, security and database, then a judge. 56 findings became 28: no Blocker, 24 Should fix, 4 Later. All 28 are answered in the sheet and the screens.

## What changed because of the review
- **Honest privacy lines.** The step now says what the bot can keep, and who sees it.
- **The step can't get lost** after the Google step: the first sign-in is decided once and remembered.
- **"Is it yours?" works without a username:** their own Telegram should say Connected.
- **Use another account cuts the old chat off fully,** IT's answers too.
- **A new code cancels the older ones.**
- **Urgent alerts keep today's rows and saved choices.** The page marks what is urgent, and administrators can't be switched off for administrator alerts.
- **Exact fallback rules:** when they are checked, once each way, and which alerts never move to a group.
- **The reminder is true for each role,** and says "backup" where the group already does the work.
- **New screens:** the window once connected and after a block, Account security, the page where IT lands, and phone versions.
- **Smaller:** team leads and Safety leads get no step by default.

## Kept against the judge's advice
The judge would drop the Claims group and only tell the GM while no claims manager can be reached. The sheet does both by default, because the user asked that urgent alerts never depend on one person: a claims manager who is connected but doesn't look would still be the only one who knows. It stays the user's choice 1.

## Choices for the user
Approved Dec 31, 2026, with the default for all four.

See Decisions in the sheet: 1 the Claims group, 2 administrator alerts in IT's group, 3 staff who already have an account, 4 the leads' step.

## Second pass, the fixes only
No Blocker. Five small gaps, all fixed: the Connected card for a role with no alerts, the group lines moved to slice 3a, two alerts left out of the fallback to people, when "a backup" is true, and the Telegram username in the privacy line.
