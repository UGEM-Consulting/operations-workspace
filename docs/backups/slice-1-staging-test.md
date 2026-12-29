# Section 97, slice 1: staging test list

Before the set-up (right after the merge to dev):
1. System health › Show other jobs: "Copying the database" says **Not set up**, "The nightly copy isn't set up". The banner and Needs you don't mention it.
2. Keeping records: under the title, "…then deleted from the workspace, files included." Nothing about copies yet.

After docs/backups/setup.md, on staging:

3. Look at the run you made at the end of the set-up (don't press Trigger Run again yet). Its log says "The copy was sent: nightly/…, monthly/…", and the bucket has both files.
4. System health: **Working**, with today's time. Keeping records now ends with "Backup copies can still hold them for about 6 months."
5. Press Trigger Run: only one new file, in `nightly/`.
6. Prove that each key opens a copy, **without saving an opened one**. Download one from the bucket and move it to your own folder, beside `my-key.age` (get that from your vault if it isn't there). In PowerShell, `cd $HOME`, then with the file's real name:
   `cmd /c "age -d -i my-key.age the-file > NUL && echo It opens"`
   It asks for the passphrase and says "It opens". Do the same with the other key (`my-key-2.age`, if you made both). Then delete the downloaded file and empty the recycle bin.
7. On the job, change `BACKUP_BUCKET` to a name that doesn't exist, and run it. The run fails, Render sends an email, and System health says **Failing**, "Google Cloud refused the copy", with what to do. Put the name back and run it: Working again.
8. Leave the staging job on, or take it out with "Taking it out again" in setup.md. If only the job is deleted, System health keeps saying Late.
9. On this computer, in PowerShell: `& "C:\Program Files\PostgreSQL\16\bin\pg_restore.exe" --version`. "An Application Control policy has blocked this file" means Windows blocks the restore tools here. Tell Claude: slice 2 needs a computer that may run them.
