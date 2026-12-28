## Section 97: Backups and a practised restore

**Status:** designed Dec 28, 2026, for approval. Nothing is built and nothing is set up.

**Why:** today the only way back from a lost database is Render's own recovery: the last 3 or 7 days, in the same account, and gone if the database is deleted. There is no other copy, no written steps, and nobody has tried a restore (findings REL-1 and REL-7 of the Dec 24 review).

Restore steps: docs/backups/restore-steps.md. Screens: Design System section 97 (Backup*Screen, source docs/backups/pages108.cjs).

### Four layers
| | Protects from | Goes back | Set up by |
|---|---|---|---|
| 1. Render's own recovery | a bad change or a broken database | any minute of the last 3 days (Hobby) or 7 (Pro), up to 10 minutes ago | already there on a paid database: the user confirms the plan |
| 2. A copy every night, outside Render | a lost Render account, a deleted database, damage found late | a night of the last 35, or the first of a month for 6 months | slice 1 |
| 3. Deleted files kept 30 days in Google Cloud | files deleted by mistake | 30 days | the user, one setting |
| 4. A daily second copy of the files | a lost project or bucket | today's files, and deleted ones for 90 days | the user, no code (step 4) |

**What can still be lost:** with layer 1, about the last 10 minutes. With layer 2, up to a day of work.

### The nightly copy
- A separate small job on Render, once a night at 3 AM Eastern (4 AM in summer). It isn't inside the API: Render's ready-made servers only have database tools up to version 14, and new databases there are version 18. So the job brings its own tools, never older than the database.
- In order: copy the database to the job's own temporary disk; check that the copy can be read and has staff accounts in it; lock it; send it; say how it went. The unlocked copy goes when the job ends.
- **Locked for two people.** The job holds only the two public keys, which lock but can't open. Each of the two people has their own private key and either one opens a copy (the tool is age, an open standard). The job, Render and Google can't read a copy.
- **It can only add.** The key the job uses in Google Cloud can create files there, never read, list, replace or delete them.
- **Nobody can delete a copy for its first 30 days,** an owner of the project included, once that rule is locked in step 3. Locking can't be undone.
- The copies are in a Google Cloud project of their own, apart from the workspace's files.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrators | the copy's line on System health, and in Needs you when it is late or failing | nothing there: it runs by itself |
| Two named people outside the app (default: the user and one more, confirm) | the copies | open a copy with their own key and restore |
| Everyone else | nothing | nothing |

No page downloads a copy, starts one or restores one. A stolen administrator's sign-in can't reach the copies.

### States on System health: "Copying the database"
| State | When |
|---|---|
| Not set up | it has never run for this database |
| Working | last night's copy was sent |
| Failing | the last try failed. The line says why |
| Late | no good or failed run for 36 hours: about 3 PM on the day one was missed |

- It reaches Needs you when Late, or when there has been no good copy for 36 hours.
- Render also emails when the job fails. That covers the hours when the workspace itself is down.
- **After a restore it says Late** until the job is pointed at the new database. That is on purpose: otherwise it would go on copying the old one.

### Refused, and why
| When | What happens |
|---|---|
| The copy can't be read back, or has no staff accounts | Nothing is sent. Failing: "The copy came out empty or damaged" |
| Google Cloud refuses it | Failing: "Google Cloud refused the copy" |
| A public key is missing, or there is only one | Nothing is copied. Failing: "The copy can't be locked" |
| Two runs at once | Render never runs two together |
| Preparing a restored database while an API uses it | The command stops and says so |

### Restoring
The steps are in docs/backups/restore-steps.md. The rules behind them:
- **Never start any API on a database that hasn't been restored and prepared.** Until review fix 1 is on main, don't restore production at all.
- A restore always goes into a new database. The old one is kept until the new one is checked.
- **One command prepares it** (`npm run restore:prepare`), before the API starts. It shows what it will do and asks for the database's name. It:
  - signs everyone out, and forgets trusted devices and open sign-in codes;
  - marks messages that were waiting or being sent as "Not sent: the database was restored", so people don't get old messages twice. System health lists them;
  - prints how many records each area has and when the newest was made, so a person can compare.
- **What happened after the copy has to be done again by hand.** Most urgent: people whose account was turned off since then are on again. The steps start with that list, from the emails, Telegram and Google Workspace.
- Files uploaded after the copy have no record. The file clean-up doesn't delete them for 14 days, and stops if there are many (review fix 1).
- The encryption keys aren't in the copy. Without them SSNs, authenticator sign-ins and MCs' connections can't be read, so the keys are kept with a second person too.

### Practising
- First with fictional data, by the build session: copy, lock, open, restore, prepare, and start an API on it, timed.
- Then once with a real copy, by the user, into a throwaway database in the production Render account. **No API is started on it.** The check command compares the counts, then the database and the opened copy are deleted. Claude doesn't take part in this one.
- Again every 6 months, and when one of the two people changes: a calendar reminder, not a feature.
- **The goal to test:** back at work within 3 hours. It is a goal until it has been timed.

### Kept, and never kept
- **In a copy:** the whole database, personal details included. SSNs stay encrypted inside it.
- **Left out:** sign-in sessions.
- **How long:** each night's copy 35 days; the first of the month's 190 days. Google deletes them by itself.
- **So a record deleted by Keeping records can stay in a copy for about 6 months.** Keeping records says this. After a restore, Keeping records deletes what is due again on its next Monday run. Anything deleted by hand since the copy must be deleted again.
- **Never:** in a log, email or alert: names, record contents, addresses of databases, keys. The job writes only that it ran, when, and a fixed failure word.
- **Never on a developer's computer or staging:** a production copy.

### Messages and alerts
No new Telegram or email from the workspace. Render's own failure email goes to the address set there: one that two people read.

### Migration and rollback
None. The job uses the record every background job already has. Taking it out again: stop the job on Render; its line then says Late until the version without it is live.

### During the deploy
- **API and web first, then the job is set up.** Until then the line says Not set up.
- **Older web, new API:** it shows the job by its code name. **Older API:** it doesn't show the line.
- The job never changes the database's structure and never blocks anyone's work. At 3 AM a deploy is unlikely; if one is changing tables, one waits for the other, at most a minute.

### Live demo
The line as Working. The other states only in tests.

### Cost
Render's smallest job, at least $1 a month, and Google storage that depends on the size, likely a few dollars at most. The user sees the real numbers in the first month.

### Not included
- A button to restore, download or start a copy.
- Copying the secret settings. Which ones exist is listed in the restore steps; their values stay in the password manager.
- Moving to a second host by itself when Render is down.
- An outside monitor that says the site is down (REL-5): a separate small step, still recommended.
- Changing an encryption key (REL-4).

### Slices
0. **Settings only, the user, about 30 minutes, needs no build:** confirm the Render plan; make one export by hand and keep it safe; keep deleted files 30 days; give the second person the encryption keys.
1. **The nightly copy** (2 days): the job, its line on System health, the sentence on Keeping records. Tried on staging first, with its own bucket.
2. **The way back** (2 days): the prepare and check commands, the final steps, the timed practice with fictional data.
3. **The real practice** (the user, about 2 hours, with the steps), then locking the 30-day rule.
4. **The second copy of the files** (the user, about 30 minutes, with steps): Google's own transfer service, daily.

### Defaults to confirm
1. **The copies go to Google Cloud, in a project of their own** (default, confirm). The other way is a second company, such as Amazon: safer if Google closes the whole company account, and one more account to look after.
2. **Nightly, kept 35 days, and monthly for 6 months** (default, confirm). Longer helps with damage found late, but keeps deleted people's details longer. Ask the lawyer in the same session as the other privacy questions.
3. **Two people can open a copy: you and one more person you name** (default, confirm). With one, losing that key makes every copy useless.
4. **The files get a second copy too** (default, confirm). Without it, layer 3 still covers files deleted by mistake.
