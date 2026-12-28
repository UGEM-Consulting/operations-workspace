# Section 97, slice 1: staging test list

Before the set-up (right after the merge to dev):
1. System health › Show other jobs: "Copying the database" says **Not set up**, "The nightly copy isn't set up". The banner and Needs you don't mention it.
2. Keeping records: under the title, "…then deleted from the workspace, files included." Nothing about copies yet.

After docs/backups/setup.md, on staging:

3. Press Trigger Run. The log says "The copy was sent: nightly/…, monthly/…", and the bucket has both files.
4. System health: **Working**, with today's time. Keeping records now ends with "Backup copies can still hold them for about 6 months, and files for about 3."
5. Press Trigger Run again: only one new file, in nightly/.
6. Open one: download it, then in Git Bash `age -d -i my-key.age the-file > opened.dump`. It asks for the passphrase and gives no error. Try the other key too. **Then delete both files and empty the recycle bin.**
7. On the job, change `BACKUP_BUCKET` to a name that doesn't exist, and run it. The run fails, Render sends an email, and System health says **Failing**, "Google Cloud refused the copy", with what to do. Put the name back and run it: Working again.
8. Leave the staging job on, or delete it and tell Claude, who has its line removed. Otherwise staging says Late for good.
9. On this computer, in Git Bash: `"/c/Program Files/PostgreSQL/16/bin/pg_restore.exe" --version`. "Permission denied" means Windows blocks the restore tools here. Tell Claude: slice 2 needs a computer that may run them.
