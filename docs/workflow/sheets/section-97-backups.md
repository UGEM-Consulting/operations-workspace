## Section 97: Backups and a practised restore

**Status:** approved by the user Dec 28, 2026, with all four defaults. Slice 1 is built and reviewed (docs/backups/setup.md, docs/reviews/section-97-slice-1.md); nothing is set up. The approval covers the cloud parts it names (a Google Cloud project for backups with two buckets, and one Render job). The user makes them; Claude doesn't.

**Why:** today the only way back from a lost database is Render's own recovery: the last 3 or 7 days, in the same account, and gone if the database is deleted. There is no other copy, no written steps, and nobody has tried a restore (findings REL-1 and REL-7 of the Dec 24 review).

Restore steps: docs/backups/restore-steps.md. Screens: Design System section 97 (Backup*Screen, source docs/backups/pages108.cjs).

### Four layers
| | Protects from | Goes back | Set up by |
|---|---|---|---|
| 1. Render's own recovery | a bad change or a broken database | any minute of the last 3 days (Hobby) or 7 (Pro), up to 10 minutes ago | already there on a paid database: the user confirms the plan |
| 2. A copy every night, outside Render | a lost Render account, a deleted database, damage found late | a night of the last 35, or the first of a month for 6 months | slice 1 |
| 3. Deleted files kept 30 days in Google Cloud | files deleted by mistake | 30 days | the user, one setting |
| 4. A daily second copy of the files | a lost project or bucket | today's files, and deleted ones for 90 days | the user, no code (slice 4) |

**What can still be lost:** with layer 1, about the last 10 minutes. With layer 2, up to a day of work. **Until slice 1 is done, a lost Render account stays uncovered.**

### The nightly copy
- A separate small job on Render, once a night at about 3 AM Eastern (4 AM in summer). It isn't inside the API: Render's ready-made servers only have database tools up to version 14, and new databases there are version 18. So the job brings its own tools. When the database is upgraded, the tools must be upgraded with it (docs/workflow/deploys.md says so).
- In order: copy the database to the job's own temporary disk; check that the copy can be read and has staff accounts in it; lock it; send it; say how it went. The unlocked copy goes when the job ends.
- **Locked for two people.** The job holds only the two public keys, which lock but can't open. Each of the two people has their own private key with a passphrase, and either one opens a copy (the tool is age, an open standard). Google can't read a copy.
- **It can only add.** The key the job uses in Google Cloud can create files there, never read, list, replace or delete them.
- **Nobody can delete a copy for its first 30 days,** an owner of the project included, once that rule is locked (slice 3, within a month of the first good copy). Locking can't be undone. Google's billing must stay active.
- The copies are in a Google Cloud project of their own, apart from the workspace's files.
- **The job's settings, and nothing else:** its own database sign-in (reads everything, writes only System health's job lines, if Render allows such a sign-in), the two public keys, the add-only key and the bucket's name. Never the API's encryption keys or secrets.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrators | the copy's line on System health, and in Needs you when it is late or failing | nothing there: it runs by itself |
| The two people with keys | the database copies and the second copy of the files, in the backup project | open a copy with their own key and restore |
| Everyone else, and the API itself | nothing | nothing |

- No page downloads a copy, starts one or restores one. A stolen administrator's sign-in can't reach the copies.
- **A person with a key can read everything,** drug and alcohol test results included, and SSNs too with the encryption keys. So the second person must be an administrator or the GM. Both Google accounts need 2-step verification. Google records who opens the buckets.
- When one of the two leaves, or a key is stolen: the steps are in restore-steps.md, for the same day.

### States on System health: "Copying the database"
| State | When |
|---|---|
| Not set up | it has never run for this database |
| Working | last night's copy was sent |
| Failing | the last try failed, or the database was restored. The line says why |
| Late | no run has finished for 36 hours: about 3 PM on the day one was missed |

- It reaches Needs you when there has been no good copy for 36 hours. So a failed night is there that same afternoon, unless a run by hand worked first.
- **After a restore it says Failing at once,** in Needs you too: "The database was restored". The job still copies the old database until someone points it at the new one. The first good copy clears it.
- Render also emails when the job fails. That covers the hours when the workspace itself is down, and a database the job can't reach at all.
- Every other job is late after 3 times its interval. This one gets its own time, as an optional field of the same rule.

### Refused, and why
| When | What happens |
|---|---|
| The database can't be copied: it refuses, the job's tools are too old, or its disk is full | Failing: "The database couldn't be copied" |
| The copy can't be read back, or has no staff accounts | Nothing is sent. Failing: "The copy came out empty or damaged" |
| Google Cloud refuses it | Failing: "Google Cloud refused the copy" |
| A public key is missing, or both are the same | Nothing is copied. Failing: "The copy can't be locked" |
| Two runs at once | Render never runs two together |
| Preparing a database that an API is using, or the one in DATABASE_URL | The command stops and says so |
| No administrator would be left who can sign in | The command asks again. If the only administrator is the one who was secured, it gives that person a new password on the screen |

### Restoring
The steps are in docs/backups/restore-steps.md. The rules behind them:
- **Never start any API on a database that hasn't been restored and prepared.** Until review fix 1 is on main and slice 2 is live, don't restore production at all.
- A restore always goes into a new database. The old one is the untouched original. It is deleted after 2 weeks, 30 days at the most.
- **One command prepares it, before the API starts** (`npm run restore:prepare`; with `--check` it only shows). It asks for the new database's address by itself, never takes the API's, and shows the server's name and the newest record. The person types the server's name. It first brings the database up to today's structure, then does all of this together, or none of it. It can be run again:
  - **turns off the accounts the person marks:** who left, got a smaller role, or was secured or reset since the copy. They also lose their Google, Telegram and two-step links. **Not sure: ALL,** and only the named administrators can sign in. An administrator later gives a person their role and a new password in one save;
  - **signs everyone out:** staff, applicant and driver sessions, trusted devices, emailed and pending codes, Telegram and help links not used yet, and authenticators being set up;
  - **turns deleting off in Keeping records.** Holds made since the copy are gone, and deleting would go on without them. A person puts them back and turns it on; then the 14 days' notice starts again;
  - **marks waiting messages as skipped,** so nobody gets old ones, and prints how many of each kind. Announcements and driver reminders say "Not sent: the database was restored". There is no Try again;
  - **puts "The database was restored" on the nightly job's line;**
  - prints the counts and newest dates of each area, the administrators, and the last days and leave that will happen as soon as the API starts.
- **What the copy can't know, a person puts back.** The list is in "Straight after".
- Some reminders may arrive twice, and a few claim and help numbers may be used again. The steps have people told; nothing is built for it.
- **Files uploaded after the copy have no record.** The clean-up deletes such files after 14 days, which is shorter than the copies go back. Slice 2 makes it 200 days, after a look at how many leftovers there are now, because more than 20 stop the clean-up. So real leftovers stay longer too. If it stops because there are many, it stays stopped until someone has reviewed them.
- The encryption keys aren't in the copy. Without them SSNs, authenticator sign-ins and MCs' connections can't be read, so the second person has them too.

### Practising
- First with fictional data, by the build session: copy, lock, open, restore, prepare a copy some versions old, and start an API on it, timed.
- Then once with a real copy, by the two people, into a throwaway database in the production Render account. **No API is started on it.** The steps are D in restore-steps.md. Best typed by the second person, who didn't build it. Claude doesn't take part.
- Again every 6 months, and when one of the two people changes: a calendar reminder, not a feature.
- **The goal to test:** back at work within 3 hours. It is a goal until it has been timed.

### Kept, and never kept
- **In a copy:** the whole database. Full SSNs stay encrypted inside it. **Everything else can be read by whoever opens a copy:** names, dates of birth, the last 4 digits of SSNs, test results, claim details and signatures. The lawyer is asked with these words.
- **Left out:** all sign-in sessions (staff, applicants, drivers).
- **How long:** each night's copy 35 days; the first of the month's 190 days. Google deletes them by itself, and its own undelete is off for that bucket.
- **The second copy of the files** isn't locked with the two keys. It is in the backup project, never public, and only the two people can read it. A file deleted in the workspace is deleted there at the next daily copy and gone 90 days later.
- **So something deleted by Keeping records can stay in copies: records for about 6 months, files for about 3.** Keeping records says so for records once a nightly copy has worked, and for files once slice 4 copies them.
- **Never:** in a log, email or alert: names, record contents, addresses of databases, keys. The job writes only that it ran, when, and a fixed failure word. Only the restore command shows names, on the screen of the person restoring.
- **Never:** an opened copy saved on a computer, on staging, or in a development database.

### Messages and alerts
No new Telegram or email from the workspace. Render's own failure email goes to an address two people read.

### Migration and rollback
None. The job uses the record every background job already has. Taking it out again: stop the job on Render and remove its record; the line then says Not set up.

### During the deploy
- **API and web first, then the job is set up.** Until then the line says Not set up.
- **Older web, new API:** it shows the job by its code name. **Older API:** it doesn't show the line.
- **A deploy that changes tables during the copy may fail and has to be run again.** The version before it keeps working, but staff may see errors for up to a minute. So: no such deploys around 3 AM (4 AM in summer). The job gives up if it has to wait for a table.

### Live demo
The line as Working. The other states only in tests.

### Cost
Render's smallest job, at least $1 a month, and Google storage that depends on the size, likely a few dollars at most. The same again if the job stays on staging. The user sees the real numbers in the first month.

### Not included
- A button to restore, download or start a copy.
- Copying the secret settings. Their names are in the restore steps; their values stay in the password manager.
- Moving to a second host by itself when Render is down.
- An outside monitor that says the site is down (REL-5): a separate small step, still recommended.
- Changing an encryption key (REL-4).

### Slices
0. **The user, about 30 minutes, no build:** confirm the Render plan and the database's version and extensions; keep deleted files 30 days; choose the second person; the two make their key pairs; the second person gets the encryption keys and fills in the second page. **No export by hand:** it would be an unlocked copy of everyone's details on a computer.
1. **The nightly copy** (2 days). It starts with an hour's trial on staging: can Render build such a job, and can it have its own limited database sign-in? If it can't be built there, stop and ask the user. Then the job, its line on System health, the sentence on Keeping records. Staging first, with its own bucket.
2. **The way back** (3 days): the prepare command, the 200 days, the final steps, the timed practice with fictional data.
3. **The real practice** (the two people, about 2 hours), then locking the 30-day rule, after the lawyer's answer on default 2.
4. **The second copy of the files** (the user, about 30 minutes, with steps): Google's own transfer service, daily.

### Defaults to confirm
1. **The copies go to Google Cloud, in a project of their own** (default, confirm). The other way is a second company, such as Amazon: safer if Google closes the whole company account, and one more account to look after.
2. **Nightly, kept 35 days, and monthly for 6 months** (default, confirm). Longer helps with damage found late, but keeps deleted people's details longer. The lawyer confirms it before the lock in slice 3.
3. **Two people can open a copy: you and one administrator or the GM, whom you name** (default, confirm). They could read everything in it. With only one person, losing that key makes every copy useless.
4. **The files get a second copy too** (default, confirm). Without it, layer 3 still covers files deleted by mistake, but not a lost bucket or project.
