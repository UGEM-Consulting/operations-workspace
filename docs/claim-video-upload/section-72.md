
## 72. Adding a video to a claim — drawn Dec 10, 2026, waiting for approval

Drawn Dec 10, 2026 after the user asked for the claims roles to add a video to a claim from a computer or phone. Until now claims got videos only from drivers' Telegram groups (section 54, which left "adding a video from the computer" out). A video can't pass through the workspace's own pages (Vercel takes 4.5 MB at most), so the browser sends it straight to the private bucket, through an upload the API starts and checks.

**1. Add video on the claim** (ClaimVideoAddCardScreen, ClaimVideoChooseScreen, ClaimVideoReadyScreen)
1. The Photos and files card gets Add video beside Add, for the claims manager, the GM and administrators, wherever Add shows today (only with file storage).
2. Add a video asks what it shows (the same list as Add, optional) and a name (optional), then one MP4 or MOV, up to 250 MB, chosen or dropped. Once chosen it shows the file's name, size and length (read by the browser), with Change.
3. Size and type are checked in the browser before anything is sent, and again by the API.

**1b. Rate confirmation in What it shows** (ClaimFileRateConScreen)
1. What it shows in Add (photos and PDFs) offers Rate confirmation, after the items the claim's kind needs, for every kind of claim. Add video doesn't, since a rate confirmation is a document. The added file's row and its timeline entry say Rate confirmation.
2. It is an option, not one of the things a claim needs before filing, so What it needs doesn't list it (the user decided Dec 10: optional, never required).
3. Built as a new item RATE_CONFIRMATION in EVIDENCE_ITEMS (insurance.dto.ts), its words in evidenceNames and EVIDENCE_WORDS, and the Add dialog offering it beside the kind's items. Rate confirmation alone needs no migration (claim_files.item is text checked by the DTO); the API deploys first, since an older one refuses the new item (400).

**2. Uploading** (ClaimVideoUploadingScreen, ClaimVideoInCardScreen)
1. Upload shows progress in MB and time left, with Cancel upload. When the last piece is in, the dialog says it is checking the video and adding it.
2. Closing the window keeps the upload going as a row at the top of the card (with its progress and Cancel) while you stay on this claim; Add video waits until it ends. Other changes to the claim are allowed meanwhile.

**3. When something goes wrong** (ClaimVideoProblemsScreen)
1. Too large: says its size and the limit, and how to make it shorter. Nothing is sent.
2. Not an MP4 or MOV (AVI, MKV, WebM…): says so, and that photos and PDFs go in with Add.
3. The connection dropped: progress stops where it was; Try again goes on from there (for 24 hours, while the page stays open).
4. The check refused it (not a video the workspace can play): nothing is added and the file is removed.
5. Storage isn't answering: nothing was sent, try again later.
6. Ten videos already added to this claim: remove one first. Telegram videos don't count toward this.

**4. Leaving mid-upload** (ClaimVideoLeaveScreen)
1. Leaving the claim inside the workspace, or Cancel upload, asks Stop uploading the video? (Keep uploading, Stop and leave). Closing the tab or reloading gets the browser's own Leave site? question.
2. Stopping removes what was sent; the clean-up removes anything left over.

**5. Added** (ClaimVideoAddedScreen, ClaimVideoAddedViewerScreen)
1. The video is a row like any other: Added by <name>, the day, its length and size, with Play and Remove. A toast says Video added; the timeline gets Video added with what it shows; it counts toward What it needs like a photo.
2. Play opens the viewer section 54 built, with arrows between the claim's videos, Download, and who added it. Remove works as for photos: off the claim, the file kept.

**6. On a phone** (ClaimVideoAddPhoneScreen, ClaimVideoUploadPhoneScreen, ClaimVideoStoppedPhoneScreen, ClaimVideoAddedPhoneViewerScreen)
1. One Add menu holds Photos or PDFs and Video. Choosing a video offers the camera roll or the camera.
2. The upload fills the screen and asks to keep the screen on, since a phone stops uploads when it locks or switches apps; Try again goes on from where it stopped.
3. An added video plays full screen, as section 54's.

**7. How it works, and what to decide** (ClaimVideoUploadRulesScreen; revised Dec 10 after two reviews)
1. Start: POST claims/:id/videos/uploads (claims roles) with the type, size, length, what it shows and name. The API checks the claim, type, size (at most 250 MB), the count and the rate limits, makes the key claims/<claim>/videos/<file>.(mp4|mov) itself (claimFileKey), records a waiting upload (a new table, so a migration: claim, key, type, declared size, who, when, expires in 24 hours) and opens a resumable upload in the bucket for exactly that key, type and size (X-Upload-Content-Length), only if nothing is stored there (ifGenerationMatch 0), with the workspace's address as its origin. Storage refuses anything beyond the declared size. The upload's address goes to the browser once and is never stored or logged.
2. Upload: the browser sends 8 MB pieces straight to storage, never through Vercel, keeping the address in memory only; after a dropped connection it reads storage's Range header to learn how much arrived and goes on, so Try again works while the page stays open.
3. Confirm: POST claims/:id/videos/uploads/:uploadId/done. The API reads the stored object's size (exactly the declared size) and its first bytes (an MP4 or MOV box, section 54's check), never the whole file, then, locking the claim, counts its added videos again and refuses at 10 (up to 3 uploads may run at once). The count is the claim's videos added on the page (source UPLOAD, a video type) and not removed; Telegram videos stay out, as part 3.6 says. Then it records the claim file (source UPLOAD, durationSeconds from the browser, display only) and a VIDEO_ADDED event. The confirm neither takes nor moves the claim's version (as section 54's videos), so a long upload is never wasted and Edit details open meanwhile still saves; confirming again answers the same and adds nothing (as built, after the code review). A file that fails is removed.
4. Fingerprint: claim_files.sha256 may be empty only for an uploaded video (a CHECK: sha256 IS NOT NULL OR (source = 'UPLOAD' AND "contentType" IN ('video/mp4','video/quicktime'))); a background job (as section 54's claim video job: one run at a time, a few videos a run, waited for at shutdown) reads the stored file once and fills it in, so confirm never outlasts the BFF's 90 seconds on Render. Nothing reads sha256 back today. The new migration's rollback refuses while any waiting upload or empty fingerprint exists.
5. Cancel: the browser ends the upload in storage itself (whoever holds the address may end it, and the API never keeps the address), then POST .../cancel marks the waiting upload cancelled and removes the file if one was stored. A closed tab or dropped connection never gets to end it: the waiting upload expires after 24 hours, and ScanSweeper already removes a file under claims/<claim>/videos/ that no claim file names once it is a day old, so a video that can still be confirmed is never removed.
6. Playing and downloading reuse section 54's signed links and limits.
7. Staging has its own bucket and works as production once its CORS rule is set and tested there. Development has no bucket: pieces go through the BFF to an API route as JSON, about 3 MB a piece (about 4 MB as text, under the BFF's 4.4 MB), allowed only with local storage, like today's local video route.
8. CORS: each bucket needs a rule allowing PUT (send) and DELETE (stop) from its own web address (production and staging separately) and letting the browser read Range; playing needs none. A resumable upload may follow the address given when it was opened as well as the bucket's rule, so the first step of the build is a real upload on staging (computer and phone, with a dropped connection) before production relies on cors.json. The user sets it with gcloud storage buckets update gs://<bucket> --cors-file=cors.json; the workspace never changes bucket settings.
9. Decisions: Rate confirmation optional, in Add only; 250 MB a video; 10 added per claim (videos added on the page and not removed; Telegram videos apart; a removed video stops counting, so stored videos have no overall limit); 20 started per person per hour; one video at a time on a page, and at most 3 uploading at once per person, across tabs and devices (an upload whose page hasn't said it's still sending for 5 minutes stops counting); the claims roles only. Not part of this: making videos smaller or converting other formats, videos elsewhere, uploads that go on after the page is closed.
10. Registering: the development route (about 4 MB bodies, local storage only) sits under claims/, which configure-app's UPLOAD_ROUTES already gives 5 MB bodies (a test confirms it); the BFF gets it in its upload size limits (4.4 MB) and allowlist only with local storage, as isVideoEndpoint does. The new table links only to claims and users, which the retention job never deletes from (DELETED_FROM), so KNOWN_REFERENCES needs nothing; a link to anything in DELETED_FROM (a driver, a member) would have to be added there first, or the job stops.
11. Deploy the API first (new routes, table and item). AGENTS.md's upload list adds videos the claims roles add to a claim (MP4 or MOV, up to 250 MB), once approved.
