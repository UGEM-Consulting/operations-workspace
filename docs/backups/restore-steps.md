# Getting the workspace back

> **NOT READY YET. Don't restore production with this page.** If something is lost now: suspend the API on Render, delete nothing, and call the person who maintains the workspace (second page). This box goes when the restore command is built, practised, and live on production.

Draft for section 97. `restore:prepare` is built in slice 2.

**Print this page and the second page.** You may need them when the workspace and GitHub are down. The second page holds names, accounts and where the keys are. It never goes into the code.

## Before anything
1. Don't start the API on a new or empty database. Don't delete the old database.
2. Call the second person. Two people decide, one types.
3. Write down the time things were last right.
4. If the workspace is stopped, tell the department groups: "The workspace is stopped. Please keep notes of what you do, and we'll tell you when it's back and what to enter again."

## Which way back
| What happened | Use |
|---|---|
| Only the API or the website is down | No restore. Look at Render's and Vercel's status first |
| Records are wrong or gone, Render works, within the last 3 or 7 days | A. Render's recovery |
| The database is gone, or the damage is older | B. A nightly copy |
| The whole Render account is gone | B, starting with its step 1 |
| Files are gone, the records are fine | C. Deleted files |
| Nothing is wrong, it's time to practise | D. Practising |

## Get ready (set up once, checked at each practice)
On one computer of one of the two people, with an encrypted disk:
- Git Bash, Node, `age`, and PostgreSQL's tools, the database's version or newer (`pg_restore --version`).
- A copy of the workspace's code, installed, at the version production runs. It is there in case GitHub is down.
- Your private key file for the copies, and its passphrase.
- No Claude session open while a real copy is used.

A new database on Render refuses other computers. Allow only this one: Render › the new database › Networking › add this computer's address. **Remove it when you finish.**

Type every command in Git Bash, not in PowerShell: PowerShell damages the copy. **Not tried yet (slice 2's practice): age may not be able to ask for the passphrase in Git Bash. If so, use `cmd /c "…"` from PowerShell.**

## A. Render's recovery
1. Render › the production API › Suspend.
2. Render › the database › Recovery. Choose a time just before it went wrong. Render makes a new database, and the old one stays.
3. Go to "Prepare and start".

## B. A nightly copy
1. Only if the Render account is gone: make a new one. **Don't use render.yaml: it makes an empty database and starts the API on it.**
2. If the API still runs, suspend it.
3. On Render, make a new, empty PostgreSQL database, the same version or newer. Nothing else yet.
4. In Google Cloud, in the backup project, download the copy you need. Choose by the time Google shows for it, at about 3 AM (4 AM in summer). Two copies for one night, or one at another hour that nobody made by hand: don't use it, call the second person.
5. Open and restore it in one go, so that the opened copy is never saved on the computer. It asks for your key's passphrase, then the database's password:
   `age --decrypt -i my-key.age the-copy.age | pg_restore --no-owner --no-privileges --exit-on-error --dbname "<the new database's address, without its password>"`
   No error means it worked. If it stops: delete this new database, make another and try once more. If it stops again, use the copy of the night before.
6. Delete the downloaded copy. Go to "Prepare and start".

## Prepare and start (after A or B)
The API stays stopped until step 5.

1. In the code's folder run `npm run restore:prepare`. Paste the **new** database's address when it asks. It shows which server that is and when its newest record was made. Check the server's name on Render's page (dpg-…), then type it.
2. Compare the newest dates and the counts with the time you wrote down. **Wrong? Stop, and start again with a new database:** another time (A) or another night (B).
3. It lists everyone who can sign in. Mark everyone who, since the copy:
   - left, or had their account turned off;
   - was given a smaller role;
   - had their account secured, or their password or two-step verification reset.

   **Not sure? Type ALL.** Then only the administrators you name can sign in. An administrator you don't know: stop, and call the second person.
4. It also lists last days and leave that will happen as soon as the API starts. Write down any that were cancelled since, to correct afterwards. Then it asks both of you once more, and does its work.
5. Start the API on the new database:
   - **Render works:** API › Environment: set DATABASE_URL to the new database. Check that GCS_BUCKET is production's own. Then Resume.
   - **New Render account:** make the API service by hand with the settings listed below, their old values, and the new database. Copy the build and start commands from render.yaml. Only read that file, don't apply it. Then on Vercel set API_BASE_URL to the new API's address and deploy the website again.
6. Point the nightly job at the new database.
   - **After a nightly copy (B):** first make the job's own database sign-in again. The copy doesn't bring it.
   - **New Render account:** make the job again too, with its settings listed below.

   System health says Failing, "The database was restored", until its next good copy. Run it by hand once.

From here, new work goes into the restored database.

## Straight after
1. Sign in as an administrator. For each person you marked who still works here: Staff accounts › correct the role, turn the account on with a new password.
2. Put back what was taken away or changed since the copy: View only access, cancelled links for applicants and drivers, Telegram groups, MC connections and switches, and MCs' keys that were replaced.
3. **Holds.** Put back every hold on a person's records and every litigation hold on a claim made since the copy. Deleting is off. Turn it on again in Keeping records only when they are all back: the 14 days' notice starts again.
4. System health › Clearing leftover files. "Failing: Stopped: too many files have no record" is expected. Delete no files. It stays that way until someone has reviewed them.
5. Correct the last days and leave you wrote down.
6. Tell each department the time the records go back to, and what to enter again: applications, claims, driver documents, signatures. Say that some reminders may arrive twice, and that a few claim and help numbers may be used again.
7. Repeat deletions made since the copy, if anyone made any.
8. Take this computer's address off the new database.
9. Keep the old database 2 weeks, 30 days at the most. Write on the second page who deletes it, and when.

## C. Deleted files
1. If the file clean-up may be deleting them, suspend the API first.
2. Google Cloud › the files' bucket › menu › Create restore job. Choose the time range. It can take an hour to begin. Then resume the API.
3. If the bucket itself is gone: restore the bucket in Google Cloud. If that isn't possible, copy the files back from the second copy (its name is on the second page).

## D. Practising
**Don't touch the API, the website or DATABASE_URL.** Write down the time you start.
1. Go through "Get ready".
2. Do B, steps 3 to 5, with last night's copy, into a throwaway database in the production Render account. Then delete the downloaded copy and come back here. **Don't go to "Prepare and start".**
3. Run `npm run restore:prepare -- --check`. It changes nothing. It shows the counts and the newest dates.
4. Compare them with the workspace. A day's difference is right.
5. Write down the time it took and what was unclear. Correct this page.
6. Delete the throwaway database, and check that the downloaded copy is gone.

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

## If a key is stolen, or one of the two people leaves
The same day:
1. Take away their access to the backup project, and to the files' second copy.
2. Make a new key pair for the person who replaces them, and change the public key in the nightly job's settings.
3. Know that the old key still opens every older copy, up to about 6 months back. Without access to the project it can't reach them.
4. If the **job's** Google key was stolen: turn that key off in Google Cloud, make a new one, and write down the last copy made before it.

## The API's settings
Their values are in the password manager. Never make new values for the first five.
- **Keys:** PII_ENCRYPTION_KEY, MFA_ENCRYPTION_KEY, GOOGLE_KEYS_ENCRYPTION_KEY, RINGCENTRAL_KEYS_ENCRYPTION_KEY, PHONE_HASH_KEY
- **Website and sign-in:** WEB_ORIGIN, CORS_ORIGINS, BFF_SHARED_SECRET (the same value on Vercel), SESSION_SECRET (a new one is fine), SESSION_TTL_SECONDS
- **Database:** DATABASE_URL, DATABASE_SSL
- **Files:** STORAGE_DRIVER, GCS_BUCKET, GCS_CREDENTIALS_BASE64
- **Email:** EMAIL_DELIVERY, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM, STAFF_EMAIL_FROM
- **Telegram:** TELEGRAM_DELIVERY, TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME
- **Google Workspace:** GOOGLE_WORKSPACE_DOMAIN, GOOGLE_SERVICE_ACCOUNT_KEY_BASE64, GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_DRIVE_TRANSFER
- **Claude:** ANTHROPIC_API_KEY
- **Server:** NODE_ENV (production), NODE_VERSION, DEPLOYMENT_PURPOSE (production)

## The nightly job's settings
- Its own database sign-in and the database's address
- The two public keys
- The add-only key for Google Cloud, and the copies' bucket

## The second page, kept outside the code
- For Render, Vercel, GitHub, Google Cloud (files and backups, and who pays for them), Google Workspace, Telegram's BotFather, Anthropic, RingCentral and the domain: the account, its owner, the second owner, and where its recovery codes are.
- The name of the backup project, both buckets, and the person who maintains the workspace.
- The password manager, and who can open it.
- After a restore: who deletes the old database, and when.
