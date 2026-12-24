## Section 94: Security, finding people and older history

**Status:** approved by the user Dec 24, 2026, with all four defaults ("Approve, build slice 1"); reviewed the same day (docs/reviews/section-94-security-search-design.md). Slice 1 is on dev (Dec 24). Slice 2 is on dev (Dec 24), staging-tested. The note for someone who used to be an administrator or IT specialist (the user, Dec 24) is built, not merged.

**Why:** the review of Admin › Security (docs/reviews/security-page-2026-12-22.md, findings 6, 7 and 12) found that a role change leaves the page after about 3 days, because every sign-in on a trusted device takes one of the 100 rows; that some rows don't say what changed; and that nobody can search 40 people. The user asked for this design on Dec 24.

Screens: Design System section 94 (SecurityFind*Screen, source docs/security-history/pages105.cjs).

### What changes
| Problem | Today | New |
|---|---|---|
| History runs out | the latest 100 events | every event, 50 to a page |
| Device sign-ins crowd out the rest | mixed in | left out until you tick **Show sign-ins on trusted devices** |
| Finding an event | scroll | by kind, by name, or one person |
| Finding a person | scroll a list ordered by name | the Staff accounts filter bar, and who needs attention first |
| Rows that don't say what changed | "Emergency account changed" | what it was changed to |
| Long page, history at the bottom | one page | two tabs: **People** and **Security history** |

Every action, dialog and refusal from section 92 stays as it is, except the last line of Secure account for an administrator.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator, the emergency administrator included | both tabs | search and filter; the actions of section 92 |
| Everyone else, the GM, IT and View only included | nothing | nothing (403, as today) |

### Where the alerts go
- **Above both tabs:** locks and many wrong passwords, or their one card above 3 people.
- **On People only:** "Nobody is told when an administrator is added or changed", "The workspace is being updated" from section 92, and the two-step alert.
- **The two-step alert** names at most 3 people, then "and 3 more". Its button, **Open Needs attention**, goes to that tab, where the alert is hidden.
- **Links from outside:** the Telegram messages about an administrator added or changed and about an emergency sign-in open Security history. The home page's two-step row opens Needs attention. Lock rows open the page as today.

### People
- **Tabs:** Needs attention, Active (first shown), Inactive, All, each with its count. "Inactive" is Staff accounts' word; "Off" is only for two-step.
- **Needs attention,** for an active account, in this order: locked out after wrong codes; locked out after wrong passwords; 10 to 19 wrong passwords; required to use two-step and hasn't set it up. Each shows its reason as a badge on the row ("12 wrong passwords" is new). Optional two-step that is off isn't a reason.
- **Search** by name or email, **Role**, and **Sort**: Needs attention first (first shown), Name, Longest since last sign-in (never signed in first).
- Last sign-in gets its time.
- **Your own row** gets the "…" menu like the others, with See history and Account security.
- **Google** says Linked or Not linked. "Email differs" goes: the workspace removes a link when either email changes, so it can't happen.
- **No pages:** every account is read at once, as today. The Google link comes with the same read, as yes or no, never the email, so the column no longer depends on Staff accounts' list, which stops at 200.
- **Phone rows:** name, email, badges, then role, two-step and last sign-in in one line. The badge says "Two-step required, not set up". Inactive and Emergency account always show. Trusted devices and Google are left to a computer, as finding 12 asked.

### Security history
- **Order:** newest first; events with the same time are ordered by id, so no page skips one (tested with equal times across a page edge). 50 to a page, back to the first event kept. Pages and filters are in the address.
- **Tabs:**

| Tab | Events |
|---|---|
| All | everything below |
| Accounts | account created, turned on or off, role, name, email, view-only access, emergency account; Account secured; signed out everywhere; saved signature |
| Ways to sign in | password set or changed; two-step set up, reset, turned off, new authenticator, new recovery codes; Google linked or unlinked |
| Sign-ins and locks | many wrong passwords, locked out, unlocked or cleared; recovery code used; emergency administrator signed in; Google sign-in or linking refused (one kind of event); device trusted, forgotten |
| Settings | two-step requirement; Google and RingCentral settings and connections; Dispatch group Add or Remove |

- **One map in the API** says which tab each kind is on, and the Google and RingCentral kinds join the list of event types. A test fails when a kind has no tab or no words. The web sends only the tab's name.
- **Show sign-ins on trusted devices:** off in the full history, on when See history opens one person. It adds them to All and to Sign-ins and locks; the other tabs don't show the tick.
- **Search by name** finds events where the person is the account or the one who did it.
- **See history** joins each person's menu after Sign out everywhere, also for an inactive account.
- **One person:** a line says "Only Riley Stone: what happened to their account and what they did with accounts, sign-in, and Google and RingCentral settings", with **Show everyone**. The search box is hidden meanwhile. The address holds the account's id, never the name, so two people with one name don't mix.
- **What it can't show:** ordinary sign-ins aren't kept at all; the card says so. Changes to Claude settings, Telegram and Keeping records aren't kept here. Google actions on a checklist are in that checklist's history, and Dispatch group changes for a dispatcher are in the dispatcher's History. The view of an administrator says all three; the view of an IT specialist says the last two. Someone who used to be either gets the same words (the user, Dec 24): you look hardest right after taking a role away. Role changes from before Dec 23, 2026 don't say which roles; when the role can't be known, the administrator's words show.
- **An administrator who was taken over:** the Secure account dialog's last line becomes "Riley is an administrator. Afterwards, check what they changed: See history in their menu, the history of the checklists on IT tasks, and the Claude settings, Telegram and Keeping records pages."
- **Focus:** after See history, Open Needs attention, Show everyone, Clear filters, Try again and a page number, the focus goes to the card's heading, and the result is read out ("7 events, only Sam Reed").

### What the rows say now
Settings rows word only what is in the event's list of changed fields: Google events always keep the state of the checks, changed or not.

| Event | Under it |
|---|---|
| Emergency account changed | becomes **Made the emergency account** or **No longer the emergency account** |
| Two-step requirement changed | From administrators to all staff |
| View-only access changed | Safety added with files, Dispatch removed; Files allowed for Safety, or Files no longer allowed |
| Google sign-in refused | Google isn't linked to this account; The account is turned off; or Their Google email changed |
| the same, when linking an account with another email | becomes **Linking Google refused**: They chose a Google account with a different email |
| Google account unlinked | Their workspace email changed, or Their Google email changed; nothing when a person did it |
| Google, MC Google and RingCentral settings | Read-only checks, One-click actions or Sign in with Google turned on or off; Dispatch group's address changed; Confirmed, or no longer confirmed, that licenses are automatic or that forwarding is off |
| Dispatch group Add or Remove | the checklist's own words, shared with it: Added or Removed; Already in or Already out; Didn't work, nothing changed; Not confirmed |
| MC Google account removed | 3 people's Google links removed |
| MC RingCentral rows | the Account column names the MC, not "One MC" |

- Details already kept are used, so older rows get the words too. A row from before its details were kept says only what happened.
- **Email changed and Name changed** never show the old or new value: the history doesn't keep them.
- A kind the page doesn't know shows as Recorded, under All, with no details.

### Refused, and why
| When | Answer |
|---|---|
| Not an administrator | 403, as today |
| A page past the end (an old link) | the last page is shown |
| A person who doesn't exist, or a tab that isn't one | 400 from the API; the page ignores it and shows everyone |
| Nothing matches | People: "Try another name, email or role, or choose All." History: "Try another name, or choose All.", naming All only on another tab and the trusted-devices box only when it hides them (after the review). One person: "Nothing for Riley Stone here. Choose All to see more about them." |
| The history can't be read | "The history couldn't be read", with **Try again**; People still works, and so do any alerts above |

**Clear filters** resets the tab, search, role and tick to how the view opens. It keeps the person; only Show everyone leaves them.

Nothing here changes a record, so there is nothing to undo and no stale version.

### Kept, and never kept
- **One detail more is stored:** whether an MC's RingCentral checks went on or off. Today only "changed" is kept; older rows keep saying that. Nothing is deleted, and Security history still has no end date (section 92, default 5).
- **Less is sent to the browser:** one API function picks the details for each kind, for the old and the new route. Names of changed fields may go; connection, client and Google request numbers never do, and an unknown kind sends none. The page never passes the old 100 events on to the browser.
- **Never shown or kept in the history:** passwords, codes, network addresses, places, device names, old or new emails.
- A name or email typed in a search is in the page's address, as in Staff accounts. The workspace doesn't log it; the hosts' request logs and the browser's history may.
- **Claude and outside services:** nothing is sent.

### Messages and alerts
No new ones. Two existing Telegram messages open another tab (see Where the alerts go).

### Migration and rollback
None. The table grows by about 11,000 rows a year with 30 people. Measured Dec 24, 2026 on 50,000 rows and 40 accounts, count included: the first page 29 ms, the last page 356 ms, one tab 13 ms, a name search 25 ms, one person 8 ms. That is far from the 4-second limit, so no index is added.

### During the deploy
- **Older API, new web:** the history tab says "The workspace is being updated. The history will be here in a few minutes. Reload the page then." People works. In slice 2 the Google column is left out until the API sends it, never "Not linked".
- **Older web, new API:** works as today, because GET security keeps sending its latest 100 events.
- **Later, its own small change:** the API stops sending those events once a web that doesn't need them is live in production. Slice 1 makes them optional in the web, for the home page too. The same change drops `google` from GET users, which no page reads since slice 2.
- Any order; no quiet time needed.

### Live demo
About 130 fictional events over a year with every kind, 12 people with one of each reason to need attention, one administrator with changes to follow. Administrators never sign in on a trusted device.

### Not included
- Recording every sign-in, or where from: decided against in the review.
- Recording changes to Claude settings, Telegram and Keeping records: its own piece of work.
- Choosing a period or dates, downloading or printing.
- Deleting old history: its own piece of work, more useful after this. Sign-ins on trusted devices would be the ones to start with.
- One person's history anywhere else, such as Staff accounts.

### Slices
1. **History** (3 days): the two tabs, GET security/history with tabs, search, one person and pages; See history and the Secure account line; the words; the Telegram links; the demo.
2. **People** (1–2 days): the filter bar, Needs attention, order, the shorter alert and its links, Google with the same read, the phone rows.

### Defaults to confirm
1. **Sign-ins on trusted devices are left out of the full history until you tick the box** (default, confirm).
2. **One person's history opens with them shown,** because they help after a stolen account (default, confirm). The other option is off everywhere, which is shorter.
3. **People opens on Active, with who needs attention first** (default, confirm). The other option is to open on Needs attention, which is usually empty.
4. **No period filter:** tabs, names and pages are enough until someone asks (default, confirm).
