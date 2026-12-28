# Setting up the nightly copy

For section 97, slice 1. Do **staging first**: it proves that Render can run the job. Claude can't do these steps: they make accounts, keys and cloud parts. About 45 minutes for staging, the same again for production.

**Never** paste a key into a chat, an email or the code. Keep each one in the password manager.

## 1. Two key pairs
Each person makes their own, on their own computer. For staging, one person may make both.
1. Install age: `winget install FiloSottile.age`, then open a new Git Bash window.
2. Run `age-keygen | age -p -a -o my-key.age`. It asks for a passphrase twice.
3. It shows a line that starts with "Public key: age1…". Write that line down: it isn't secret.
4. Put `my-key.age` and its passphrase in the password manager. Test it: `age -d my-key.age` shows a line that starts with AGE-SECRET-KEY after you type the passphrase. Then clear the window.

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
8. Production only: only the two people have access to this project, both with 2-step verification. IAM › Audit logs › Google Cloud Storage: turn on Data Read.

## 3. The job's own database sign-in
On Render, open the API service's **Shell** (staging's API for staging) and run these two, one after the other:
1. `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/backup/job-sign-in.sql`
   It should end with GRANT. If it says "permission denied to create role", stop and tell Claude.
2. `psql "$DATABASE_URL" -c '\password workspace_backup'`
   Type a new long password twice: letters and numbers only. Put it in the password manager.

If the service has no Shell, stop and tell Claude: there is another way.

## 4. The job on Render
1. New › Cron Job › the workspace's repository. Branch `dev` for staging, `main` for production. The same region as the database.
2. Language **Docker**. Dockerfile path `apps/api/backup.Dockerfile`. Build context: the repository's root (`.`).
3. Schedule `0 8 * * *`. That is 3 AM Eastern in winter and 4 AM in summer.
4. The smallest instance.
5. Environment, these and nothing else:

| Name | Value |
|---|---|
| `DATABASE_URL` | The database's **internal** address, with the name `workspace_backup` and its new password in place of the ones in it |
| `BACKUP_PUBLIC_KEYS` | The two public keys, with a comma between them |
| `BACKUP_BUCKET` | The bucket's name |
| `BACKUP_CREDENTIALS_BASE64` | The line from step 2.7 |

6. Settings › Notifications: failures by email, to an address two people read.
7. Create it, wait for the build, then press **Trigger Run**.

**It worked** when its log says "The copy was sent: nightly/…, monthly/…", the bucket has those two files, and System health says **Copying the database: Working**.

If the build fails, copy its last 20 lines to Claude. They hold no secrets.

## When the database is upgraded
Raise `PG_MAJOR` in `apps/api/backup.Dockerfile` first, and let the job build. Its tools refuse a database newer than themselves.
