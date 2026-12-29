# Setting up the nightly copy

For section 97, slice 1. Do **staging first**: it proves that Render can run the job. Claude can't do these steps, because they make accounts, keys and cloud parts. About 45 minutes for staging, the same again for production.

**Start only when this slice is live there:** on `dev` for staging, on `main` for production. System health then shows "Copying the database: Not set up" under Show other jobs.

**Never** put a private key, a password or the Google key into a chat, an email or the code.

Use **PowerShell** for the commands on your computer (Start menu › Windows PowerShell), not Git Bash: age may not be able to ask for a passphrase there.

## 1. Two key pairs
Each person makes their own, on their own computer. **A key opens everything in a copy, test results included,** so the second person is an administrator or the GM. For staging, one person may make both: do steps 2 to 5 twice, and the second time write `my-key-2.age` and `my-public-key-2.txt`. Production always gets new pairs, never staging's.

1. Install age, then close PowerShell and open it again:
   `winget install FiloSottile.age`
   `age --version` must say v1.4.0 or newer. If it is older, stop and tell Claude.
2. Go to your own folder, never the code's: `cd $HOME`
3. Make the private key: `age-keygen | age -p -a -o my-key.age`
   It asks for a passphrase twice. It also prints a very long public key, which you can ignore.
4. Make its public key: `age -d my-key.age | age-keygen -y -o my-public-key.txt`
   It asks for the passphrase again. If it works, you typed the right one.
5. Keep them:
   - `my-key.age` and its passphrase: in **your own private vault**, which nobody else can open. The other person never gets your key.
   - `my-public-key.txt`: in the shared password manager, with your name on it. It isn't secret. It is one line of about 2,000 characters that starts with `age1pq1`.

## 2. The place for the copies, in Google Cloud
1. Make a new project, such as `ugem-backups-staging` (production: `ugem-backups`), with billing on.
2. Cloud Storage › Create bucket. Name it, choose the same part of the country as Render, class Standard, **public access prevented**, uniform access. Turn **soft delete off**.
3. Production only: Protection › Retention policy: 30 days. **Don't lock it yet** (that is slice 3).
4. Lifecycle › two rules, both "Delete object": age **35** days for names that start with `nightly/`, and age **190** days for names that start with `monthly/`.
5. IAM › Service accounts › Create, such as `nightly-copy`. Give it no role on the project.
6. The bucket › Permissions › Grant access: that service account, role **Storage Object Creator**, nothing else.
7. The service account › Keys › Add key › JSON. Turn the file into one line, in PowerShell, with the file's real path:
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\key.json")) | Set-Clipboard`
   Put it in the password manager, then delete the file and empty the recycle bin.
8. Production only: only the two people have access to this project, both with 2-step verification. In IAM, look for anyone else who gets access from the company's Google organization. IAM › Audit logs › Google Cloud Storage: turn on Data Read.

## 3. The job's own database sign-in
On Render, open the API service's **Shell** (staging's API for staging) and run these two, one after the other:
1. `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/backup/job-sign-in.sql`
   It should end with GRANT. If it says "permission denied to create role", stop and tell Claude.
2. `psql "$DATABASE_URL" -c '\password workspace_backup'`
   Type a new long password twice: letters and numbers only. Put it in the password manager.

If the service has no Shell, or it says that psql isn't found, stop and tell Claude: there is another way.

## 4. The job on Render
1. New › Cron Job › the workspace's repository. Branch `dev` for staging, `main` for production. The same region as the database.
2. Language **Docker**. Dockerfile Path `apps/api/backup.Dockerfile`. If it asks for a build context, it is the repository's root (`.`).
3. Schedule `0 8 * * *`. That is 3 AM Eastern in winter and 4 AM in summer.
4. The smallest instance.
5. Environment, these and nothing else:

| Name | Value |
|---|---|
| `DATABASE_URL` | The database's **internal** address with its user and password changed: `postgresql://workspace_backup:<the new password>@<leave the rest as it is>`. Don't change the database's name at the end |
| `BACKUP_PUBLIC_KEYS` | What is in the two public key files, with a comma between them |
| `BACKUP_BUCKET` | The bucket's name |
| `BACKUP_CREDENTIALS_BASE64` | The line from part 2, step 7 |

6. Auto-Deploy: **After CI Checks Pass** for production, On Commit for staging.
7. Create it and wait for the build.
8. In the job's Settings › Notifications, choose failures at least. Render sends them where the whole workspace's notifications go (Integrations › Notifications). Check that two people read that address.
9. Press **Trigger Run**.

**It worked** when its log says "The copy was sent: nightly/…, monthly/…", the bucket has those two files, and System health says **Copying the database: Working**.

**If the build fails,** copy its last 20 lines to Claude. They hold no secrets.

**If the run fails,** its log says why in one or two sentences. Check that setting and press Trigger Run again. System health can still say Not set up, until the job has reached the database once. If it fails again, copy those sentences to Claude: they hold no secrets.

## Taking it out again
1. Delete the job on Render.
2. In the API's Shell, turn off its sign-in: `psql "$DATABASE_URL" -c "ALTER ROLE workspace_backup NOLOGIN"`. Before a new set-up, turn it on again with `LOGIN` in place of `NOLOGIN`.
3. Delete the service account's key in Google Cloud.
4. In the API's Shell, remove its line from System health:
   `psql "$DATABASE_URL" -c "DELETE FROM job_runs WHERE job = 'DATABASE_COPY'"`
   It then says Not set up. **On production, wait until the last copy is gone from the bucket** (up to 190 days), because Keeping records stops mentioning copies at that moment. Until then System health says Late, and that is expected.

## When the database is upgraded
Raise `PG_MAJOR` in `apps/api/backup.Dockerfile` first, and let the job build. Its tools refuse a database newer than themselves.
