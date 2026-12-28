# Getting the workspace back

Draft for section 97. The commands marked (slice 1) or (slice 2) don't exist yet. Until review fix 1 is on main, don't restore production.

**Print this page, or keep it where you can open it when the workspace and GitHub are down.** Names, accounts and where the keys are kept go on a second page outside this repository.

## Before anything
1. Don't start a new or empty database under the API. Don't delete the old one.
2. Tell the second person. Two people decide, one types.
3. Write down the time things were last right.

## Which way back
| What happened | Use |
|---|---|
| Records are wrong or gone, Render works, within the last 3 or 7 days | A. Render's recovery |
| The database or the Render account is gone, or the damage is older | B. A nightly copy |
| Files are gone, the records are fine | C. Deleted files |
| Only the API or the website is down | No restore. Look at Render's and Vercel's status and logs first |

## A. Render's recovery
1. Render › the production API › Suspend. Everyone sees that the workspace is unavailable.
2. Render › the database › Recovery. Choose a time just before it went wrong. Render makes a new database; the old one stays.
3. Do "Prepare and start" below.

## B. A nightly copy
1. If the API still runs, suspend it.
2. Make a new, empty PostgreSQL database, the same version or newer.
3. In Google Cloud, in the backup project, download the copy you need to one computer.
4. Open it with your own private key: `age --decrypt -i my-key.txt -o copy.dump <the copy>`
5. Restore it: `pg_restore --no-owner --no-privileges --exit-on-error --dbname "<the new database>" copy.dump`
6. If the Render account is gone too, set up the API again from render.yaml. Take the secret settings from the password manager. **The five encryption keys must be the old ones.**
7. Do "Prepare and start" below. Then delete the opened copy and empty the recycle bin.

## Prepare and start (after A or B)
1. Run `npm run restore:prepare` (slice 2) on the new database. Read what it prints, then type the database's name.
2. Compare the counts and newest dates it prints with what you expect. If they look wrong, stop here.
3. Put the new database's address in the API's settings on Render (DATABASE_URL). Check that the storage bucket is production's own.
4. **Before you start it, write the list of people whose access ended since the copy.** Look in Google Workspace, email and the IT group.
5. Start the API. Sign in as an administrator.
6. **At once: turn off the accounts on that list,** and look at roles changed since then.
7. Point the nightly job at the new database (slice 1). System health says Late until its next copy.
8. System health: look at Clearing leftover files. If it says Stopped, leave it and delete nothing.
9. Tell each department the time the records go back to, so they enter again what came after: applications, claims, driver documents, signatures.
10. Keep the old database for at least 2 weeks.

## C. Deleted files
1. If the file clean-up may be deleting them, suspend the API first.
2. Google Cloud › the files' bucket › menu › Create restore job. Choose the time range. It can take an hour to begin.
3. If the bucket itself is gone, restore it in the same place. Failing that, use the second copy (step 4 of section 97).

## If a key is lost
| Key | What it means |
|---|---|
| PII_ENCRYPTION_KEY | Stored SSNs can't be read again. Ask each driver again |
| MFA_ENCRYPTION_KEY | Authenticator apps stop working. People sign in with a recovery code and set up a new one |
| GOOGLE_KEYS_ENCRYPTION_KEY | Each MC's Google key has to be entered again |
| RINGCENTRAL_KEYS_ENCRYPTION_KEY | Each MC's RingCentral credentials have to be entered again |
| PHONE_HASH_KEY | Only the count of stopped phones on open links starts again |
| One person's key for the copies | Use the other person's, and make a new pair the same week |
| Both people's keys for the copies | Every copy made so far is useless. Make new keys and a new copy the same day |

## The second page, kept outside the repository
For Render, Vercel, GitHub, Google Cloud (files and backups), Google Workspace, Telegram's BotFather, Anthropic, RingCentral and the domain: the account, its owner, the second owner, and where its recovery codes are.
