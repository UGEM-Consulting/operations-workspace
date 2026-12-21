# Review: masking corpus check (review log check 1)

Range b1e7730..d38482f, branch `claude/check-masking-94aa3c`, 2026-12-18. Reviewers: engineer, architect, privacy, tests (no pages changed, so no UX, accessibility or wording; no screenshots). Judge's verdict: **ready to merge after the Should fix items.** All four were fixed in the next commit.

## Should fix (all fixed)
1. **privacy-masking:** short everyday-word names (Max, Sam, Don, Van, Art) are never masked, but docs/areas/it.md and claims.md read as if a capitalised one is. Fixed: both docs now state the limit. The code fix (mask such a name when it is capitalised and not the first word of a sentence) is the user's call; it stays in KNOWN_GAPS as an open row.
2. **test-gap:** the Kyrgyz plate case listed only the half that gets masked ("01KG"); "123ABC" reached Claude. Fixed: maskPlates now takes a later group of up to 6 characters, so 01KG 123ABC is masked whole. "plate 01 KG 123 ABC" (four spaced groups) is a new case, in KNOWN_GAPS, open.
3. **test-gap:** the keep check matched substrings (Line inside Linen), so the ratchet could flip for the wrong reason. Fixed: it now matches whole words.
4. **privacy-masking:** the reviewer's new checklist dropped the check that each call gets full name and own-value lists, which the corpus can't see. Fixed: that check is back in review-privacy.md.

## Later
5. duplicated-rule: the own-value and "ext" regexes appear in maskStepText, maskNumbered and Marks.mask (only the replacement differs). Left as is.
6. test-gap: the "does not promise" test couldn't fail. Fixed anyway (each masker pins its doesNotPromise list).
7. privacy-scope: the boundary test is a text grep, so an alias or a forwarding method gets past it. A later fix: a branded MaskedText type on ClaudeClient's methods. Left as is.

## Dropped
- The new "ie" ending may over-mask a known 4+ letter name plus "ie" (privacy and engineer, unsure): no concrete case was found. It errs toward masking more, never less, and the keep cases would show one.
- Is the Kyrgyz plate format promised (tests, unsure)? Yes: Co-driver for claims promises "plates and VINs too", and claims.md names госномер.
