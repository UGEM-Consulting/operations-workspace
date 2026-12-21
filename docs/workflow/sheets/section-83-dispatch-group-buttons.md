## Section 83: Dispatch group by button (approved by the user Dec 18, 2026 with every suggested default)

**Why:** IT still opens the Admin console for every new dispatcher and every leaver, only to add or remove them in the Dispatch group. Section 71 kept groups by hand because Google's admin group permission reaches every group in the domain. The user asked on Dec 18, 2026 for buttons anyway. Google allows a narrower way: a service account made a **Manager of one group** can add and remove that group's members through the Cloud Identity Groups API, with no admin role and no domain-wide delegation. A leaked key then reaches the Dispatch group only.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the buttons on setup, removal and restore checklists, and on Compared with Google | add to and remove from the Dispatch group, one person at a time |
| System administrator | the same, plus the test step and the guide in Settings › Google Workspace | the same, and run Test connection |
| GM | the Dispatch group line on checklists | nothing (no buttons, as today) |

Everyone else gets nothing; the routes answer 403 (404 for the settings routes, as today).

### How it works
- **Google side, once per company** (by hand; the guide shows how): in the Admin console, add the workspace's service account to the Dispatch group as a **Manager**. Turn on the Cloud Identity API in the same Cloud project. Recommended: the group refuses members from outside the organization.
- **The calls:** a third token with the scope `cloud-identity.groups` (never the Directory group scopes). Add makes a membership with the role MEMBER; Remove deletes a MEMBER membership. Then the workspace reads the group again to confirm, as every other button does.
- **Switch:** no new switch. The buttons are part of **One-click actions** for that company (main or MC). They show only after Test connection's new step **Manage the Dispatch group** passed: it looks the service account up in the group and checks that its role is Manager or Owner (read only, changes nothing). **(default, confirm)**
- **Where:**
  - Setup checklist (dispatchers only): **Add to the Dispatch group**.
  - Removal checklist: **Remove from the Dispatch group**. The Archive, Suspend and Delete dialogs get a tick, **Also remove from the Dispatch group**, ticked when they are a member, so a leaver takes one click. **(default, confirm)**
  - Restore checklist: **Add back to the Dispatch group**.
  - Compared with Google: **Add** on "Not in Dispatch group", **Remove** on "In group, shouldn't be". **(default, confirm)** Never on staging (the user's decision, Dec 21, 2026): staging reads the companies' real Google with only test records; checklists keep their buttons there.
  - Leave: no button (the step isn't on leave checklists).
- A confirmed result completes the checklist step with the person's name and Google's request number, as Create does today.

### States
The Dispatch group line stays as today: Member, Not a member, or unknown (group not read). A button press is: asked first (dialog) → sent → confirmed by reading the group again, or failed with a reason. Nothing runs by itself, and nothing is queued or retried.

### Refused, and why
- Group not set for that company → no button; the line says "Set the Dispatch group in Settings".
- Test step not passed, or the service account isn't a Manager any more → 409 GROUP_NOT_MANAGER: "The workspace isn't a Manager of dispatch@… . Add it in the Admin console (Test connection says how), then run Test connection." The buttons hide until the test passes again.
- Cloud Identity API off in the project → 409 with the same advice, naming the API.
- Add for a support or updater, or for someone at another company's domain → 409 "Only dispatchers at <domain> belong in this group."
- Remove of an Owner or Manager of the group → refused: "<email> manages this group. Change it by hand in the Admin console." The workspace never changes roles.
- Already a member (Add) or already out (Remove) → no change; the step completes and says Google already matched.
- The checklist is finished, cancelled or reversed, or someone changed it meanwhile → 409, the page reloads.
- Key refused, Google not answering → as for the other buttons (the action fails, nothing is assumed; Try again).
- Over 30 actions per person per hour across all Google buttons → 429, as today.

### Kept, and never kept
- Kept: when the test step last passed (per company); each press as a GOOGLE_ACTION history entry (who, when, add or remove, the group, the domain and MC, Google's request number). Slice 2 (built Dec 19, 2026): a press on Compared with Google goes in the dispatch record's History (dispatch_events GOOGLE_ACTION, never the email); for a staff sign-in, or with nobody here, in the security history (GOOGLE_GROUP_CHANGED: action, result, domain, MC, Google's request number; no addresses), the staff member's or the presser's.
- Never kept or sent: the group's settings, other groups, other members' details beyond today's member list read, and nothing about mail.

### Messages and alerts
None new. A failure shows on the checklist only.

### Migration and rollback
Additive: `groupManagePassedAt` on google_settings and on google_connections. The rollback refuses once any company's test step has passed. Slice 2 (DispatchGroupHistory1793870000000): the dispatch_events event list gains GOOGLE_ACTION (a superset, so an older API writes as before); the rollback refuses once one is recorded. GOOGLE_GROUP_CHANGED needs no migration (the security event type has no list).

### During the deploy
API first, then web. An older web shows no buttons (the step stays by hand). An older API answers 404 to the new routes, and the newer web hides the buttons. No quiet time needed.

### Live demo
Alex Kim's setup offers Add; Casey Hart's removal offers Remove and the Archive dialog shows the tick; Compared with Google has one Add and one Remove; Bluebird's MC page shows the passed test step.

### Not included
Any other group; changing a member's role; group settings; creating or deleting groups; supports' or updaters' groups; bulk "fix all" on Compared with Google; leave checklists.

### Slices
1. **Main company** (1–2 days): the migration, the test step, Add, Remove and Add back on checklists, the tick in the removal dialogs, the Settings wording.
2. **Compared with Google and MCs** (1 day): Add and Remove on Compared with Google, the same through each MC's connection, and a new optional step 7 in the MC guide (sign-in client and "Then here" move to 8 and 9).

**To verify while building (staging with Saur first):** that the Admin console lets a service account be added as a group Manager when outside members are off, and the exact error Google gives when it isn't one.
