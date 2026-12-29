# Testing section 98, slice 6 (receipts) on staging

**Deployed:** dev at the merge commit; it needs the API (Render, migration 1794080000000) and the web (Vercel). Staging has its own file storage.
**Before you start:** a made-up PDF and a few photos that show nothing real.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Recovery manager | On a load On the way, Edit amounts, add a Tow of $600, save | Costs so far on the estimate, with "Add receipt" under Tow | Computer |
| 2 | Recovery manager | Add receipt, choose the PDF, Add receipt | "Receipt added"; the line says "1 receipt"; History says "Tow receipt 1 added" | Computer |
| 3 | Recovery manager | On a phone, add a receipt from 2 photos | "2 receipts"; it opens as one PDF of 2 pages, the right way up | Phone |
| 4 | Recovery manager | Open "2 receipts", press Tow receipt 1 and close it, then press Download beside its date | The PDF opens in a window on the page; Download saves tow-receipt-1.pdf | Computer |
| 5 | Recovery manager | Clear Tow receipt 1, give a reason | It says who cleared it and when; History says why; it can't be opened any more | Computer |
| 6 | Recovery manager | Mark as delivered, approve the amounts, open the receipts | No Add receipt and no Clear; it says to ask someone else | Computer |
| 7 | GM | Open the same receipts, clear one | It is cleared; the approved amounts stay the same | Computer |
| 8 | Dispatch manager, then a Safety manager | Open the same load | Nothing about receipts, also in History | Phone |

**Edge cases from the rules sheet**
- [ ] Two Tow costs with a receipt each → Tow receipt 1 and Tow receipt 2
- [ ] Choose a file, then look at Clear → it can't be pressed, and the page says why
- [ ] Add a receipt to a Tow, then change that cost to Repair → it is still called Tow receipt 1
- [ ] Five receipts on one cost → "This cost has 5 receipts, the most it can have."
- [ ] A PDF over 3 MB, a PDF with a photo, 5 photos → each is refused beside the field, and nothing is sent
- [ ] Remove a cost that has a receipt → History keeps "Open receipts" on the step that added it
- [ ] Two people: one has Edit amounts open while the other adds a receipt → saving Edit amounts asks to reload
- [ ] An approval's Open → only the receipts that approval was based on

**Send back:** the step number and what you saw, one line each.
