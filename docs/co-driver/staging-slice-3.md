# Co-driver slice 3 (screenshots): staging test list

Sign in on staging as the IT Manager (an everyday administrator). Use only fictional pictures: a screenshot of a test page, never a real person's account. Each question with a picture costs about $0.06.

1. **Off by default:** Settings › Claude › Co-driver shows Screenshots off. Open a help ticket that has a photo, open Co-driver: no screenshot list and no picture button; the footer says "Masked before sending · never type passwords".
2. **Turn it on:** switch Screenshots on and save. Its note no longer says "come in a later update". The monthly line says "$0.01 more with each screenshot".
3. **The list on a ticket:** with the staging bot, send a photo to a ticket's group (or use a ticket that has one). Open the ticket and Co-driver: "Screenshots on H-00xx" lists it with its time and "Up to 3 at a time". Opening the chat doesn't load the picture.
4. **Next to a password:** in the test group, send a message that looks like a password (the bot hides it), then a photo within 10 minutes. Its screenshot shows "Not offered: next to a message hidden as a password", greyed and not tickable.
5. **Tick and ask:** tick the offered screenshot. The box says "1 screenshot ticked goes with your next question. Masking can't hide what a picture shows." Ask "What does the screenshot show?". The answer mentions what is in the picture. Under the question: "1 screenshot, not kept". The tick is cleared afterwards.
6. **What Claude read:** shows "[screenshot 1]" on the message line and "[screenshot 1: from the ticket, sent …, image, … KB]" at the end. "Read …" lists "1 screenshot" and the cost is about $0.06.
7. **Paste:** copy a screenshot (Win Shift S) and press Ctrl V in the box: a small preview with × appears, with its size. The picture button opens a file picker that takes JPEG or PNG only. Ask; then "the pasted picture (not kept)" shows in Read …, and the preview is gone.
8. **Text paste still works:** copy a few cells from Excel or text from a web page and paste into the box: the text pastes; no picture appears.
9. **Refused picture:** try a file over 5 MB or a GIF/WebP with the picture button: "Picture refused. Only a JPEG or PNG up to 5 MB…" above the box; nothing sent; today's count unchanged.
10. **Switch off meanwhile:** with a picture pasted, switch Screenshots off in another tab and ask in the first: the question goes back into the box with "Picture refused" above it; nothing counted. Reopen the chat: no picture button.
11. **Settings counts:** Reports or Settings › Claude still count the question once; nothing of the picture is kept (reload: the conversation shows "1 screenshot, not kept" but no picture).
12. **Phone (390 px):** the chat is full screen; a ticket with several screenshots scrolls its list without hiding the conversation.

Afterwards: switch Screenshots back off if it shouldn't stay on.
