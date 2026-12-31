# Load recovery: one-name drivers and "Started" (Dec 31, 2026)

Range 92344590..1067e0ec. Two reviewers covered seven angles: engineer (with architect, tests and privacy) and UX (with accessibility and wording). The judge wasn't run: there were only two points, both Later, and nothing to merge or rank.

**Verdict: no Blocker, no Should fix.**

| # | Severity | Finding | Outcome |
|---|---|---|---|
| S98-N-1 | Later | A filler typed as a driver's name ("Unknown") saves, and that word is then hidden in every question sent to Claude. "Unknown Driver" already did this; one word makes it likelier. Fix: filler words in `NOT_NAMES` | fixed Dec 31: `FILLERS`, for load recoveries' drivers only |
| S98-N-2 | Later | The busy warning compares the whole name: two drivers typed "Ali" match, and "Sam" doesn't match "Sam Rivera". A warning only; the phone and truck are compared too | fixed Dec 31: a one-word match says "may already be on" |

Screenshots of New load recovery, Report a stopped load and Add a driver you asked at 1920, 1366 and 390px: no sideways overflow.

## Fix check (Dec 31, 2026)

One reviewer (engineer, privacy) read 9411ff68. No Blocker or Should fix, four Later: a sure match hidden by a guess on the page, no guess after the driver field was left, and Add a driver you asked showing a guess while typing are fixed; "Na" left the filler words. "Driver" and "New" stay fillers: someone with that last name, typed only on a recovery, keeps their first name hidden and not that word (accepted).

## Label and optional phone (Dec 31, 2026)

One reviewer (engineer, UX, wording) read daa5fcdb. No Blocker or Should fix, two Later, both fixed: the place hint wrapped and put its box lower than Empty miles, and the empty list said "Call drivers".
