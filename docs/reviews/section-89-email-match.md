# Section 89: a matching email in one MC's read (Dec 23, 2026)

The user's decision: only MCs have RingCentral, so an email that exactly one MC's last read has says whose account to check. Branch claude/ringcentral-mcs-email-match, on top of slice 2b.

**Verdict:** no Blocker, no Should fix. A small change, so two reviewers ran (engineer, architect), with no judge and no screenshots (two sentences of text changed).

**Later**
1. The sheet's sentence on the main account's read having the email too was inexact. Fixed.
2. The rule goes by the stored read: a user just made in an MC is found after its next read, and a deleted one goes back to checked by hand. Written in the area doc.
3. The order of the rule is written in both placeOf and compareEntry. One function if a fifth step comes.

## Staging test list
Needs one MC connected on staging, with no main company credentials in the server's settings and a test user whose email is at the main company's domain.
1. As IT, open a setup for someone with that email and no number: the RingCentral line names the MC, and Use these offers the user's number and extension.
2. Record a number for them that the MC doesn't have: the line says no user has it, and Compared with RingCentral shows Not in RingCentral under that MC.
3. Give someone a main company email that no MC has: the line still says we don't know which company's RingCentral to check.
