## Section 101: One layout for long forms

**Status:** drawn Dec 30, 2026, waiting for the user's approval.

**Why:** the user asked why New load recovery opens in a small window, and why each new form is laid out again. The workspace has one shared window (Dialog), but no rule for its width and no shared layout for a long form, so a form nobody chose a width for gets 560px. New load recovery shows about 20 fields that way.

Screens: Design System section 101 (LongForm*Screen, source docs/form-layout/pages112.cjs).

### Which width a window gets
Counted by the fields it shows at once, not by those a choice may add.
| What it holds | Width |
|---|---|
| A question or a confirmation | Small, 440px |
| Up to 8 fields | Standard, 560px |
| 9 to 12 fields, or a short list to choose from | Large, 720px |
| More than 12 fields | Wide, 1152px, with the shared layout |

A window with a result beside its form (Edit amounts, New announcement) is wide whatever its fields. No new width is added.

### The shared layout
- Titled groups on cards, in two columns. The left column comes first when you press Tab, then the right.
- Under 1024px there is one column, in the same order. On a phone the window fills the screen, as today.
- A group names what its fields are about. Two short fields share a line; a long one has its own. A single long field, such as a note, stands on a card without a title, so its name isn't said twice.
- The title, Cancel and the main button stay in sight; only the groups scroll.
- A warning about one field stands in that field's group, right under it. A refusal of the whole form stands above the groups, scrolls into view and takes the focus.
- A missing field is said at the field, and the first one, in the order of the groups, takes the focus.
- Screen readers hear each group's name.
- Built once, as two shared parts beside the Dialog, and used by every long form. A form only says its groups and fields.

### Load recovery's three forms
| Group | New load recovery | Report a stopped load | Edit details |
|---|---|---|---|
| Driver and truck | driver, truck number and type, phone, trailer | the same | the same |
| The stop | what happened, its reason or claim number, stopped at, exact place | without the claim number | without stopped at |
| The load | load number, broker, MC, dispatcher, delivery due | the same | the same |
| Trip and price | origin, delivers to, price, whole miles | "Trip": origin, delivers to | none |
| (no title) | note | the same | the same |

Fields, words, limits, checks, who may open them and what is sent stay as they are. Only places change: MC and dispatcher move from the driver to the load. "This load may already be reported" stands under the load number, and "Sam Rivera is on LR-0011" under the driver; today both are at the form's end.

### Refused, kept, messages, migration, deploy
Nothing new. The web only: no API change, no migration, nothing to order in a deploy. A form already open keeps its old layout and still saves.

### The automatic check
A script beside the style check, run by GitHub on every push. It counts the fields in each window of the web app and fails when more than 8 have no width chosen, or more than 12 are not in the wide layout. It counts what a window could show, so a window whose choices never show so many together goes on a short list in the script, each with its reason. It finds the windows that exist today and passes on them.

### Live demo
No new records.

### Other long forms today
Of 228 windows, three more show over 12 fields at once, all at 720px:
| Form | Fields | Where |
|---|---|---|
| Add one person | about 20 | Dispatch › Dispatchers |
| Add one existing driver | 17 | Safety › Drivers |
| Add unit, Edit unit | up to 13 | Safety › Units |

### Not included
- Adding older recoveries, one by one or from a spreadsheet: it needs its own approval.
- Forms on pages, applicants' forms, and windows that look right today.

### Slices
1. The shared layout, Load recovery's three forms and the automatic check (1–2 days).
2. The three other long forms, if the user says yes (1–2 days).

### Decisions
1. The three other long forms get the same layout, in slice 2. **Default: yes.**
