## Section 101: One layout for long forms

**Status:** approved Dec 30, 2026 with its two defaults. Slice 1 built Dec 30, 2026, on dev. Slice 2 built Dec 30, 2026, on dev and tested on staging. Neither is on main.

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

A window with a result beside its form (Edit amounts, New announcement) is wide whatever its fields, and so is a table of rows to check. No new width is added.

The table is written beside the widths in the shared window's code and added to the design review's checklist, so whoever adds a form chooses by it. Windows of 9 or 10 fields that are 560px today get 720px when they are next changed.

### The shared layout
- Titled groups on cards, in two columns. The left column comes first when you press Tab, then the right.
- Under 1024px there is one column, in the same order. On a phone the window fills the screen, as today.
- A group names what its fields are about. Two short fields share a line; a long one has its own. A single long field, such as a note, stands on a card without a title, so its name isn't said twice.
- The title, Cancel and the main button stay in sight; only the groups scroll.
- A warning stands in its group, after the last field it depends on, so nothing being typed moves. Its place is always there for screen readers, so it is read out when it appears; the focus stays where the person types.
- A refusal of the whole form stands above the groups, scrolls into view and takes the focus. A record changed by someone else offers Reload in place of the main button, as today.
- A missing field is said at the field, and the first one, in the order of the groups, takes the focus. The order is read from the form itself, not from a list kept by hand.
- Screen readers hear each group's name.
- Built once: a group (today's Card with its name for screen readers) and the two columns. A form only says its groups and fields. Edit amounts and New announcement keep their own layout, with the result beside the form.

### Load recovery's three forms
| Group | New load recovery | Report a stopped load | Edit details |
|---|---|---|---|
| Driver and truck | driver, truck number and type, phone, trailer | the same | the same |
| The stop | what happened, its reason or claim number, stopped at, exact place | without the claim number | without stopped at |
| The load | load number, broker, MC, dispatcher, delivery due | the same | the same |
| Price and miles | origin, delivers to, price, whole miles | "Trip": origin, delivers to | none |
| (no title) | note | the same | the same |

After the first driver stops again, Edit details keeps its labels Exact place of the first stop and Note on the first stop. Load number stays optional in it. One line is added under its title, as on the page: LR-0014 · Sam Rivera, Truck 112.

Otherwise, fields, words, limits, checks, who may open them and what is sent stay as they are. Only places change: MC and dispatcher move from the driver to the load. "This load may already be reported", with or without a number to open, stands in The load after MC and dispatcher. Every warning about a busy driver (the same name, phone or truck number; there can be several) stands at the end of Driver and truck. Today both are at the form's end.

### Refused, kept, messages, migration, deploy
Nothing new. The web only: no API change, no migration, nothing to order in a deploy. A form already open keeps its old layout and still saves.

### Live demo
No new records.

### Other long forms today
Two more windows show over 12 fields at once, both at 720px:
| Form | Fields | Where |
|---|---|---|
| Add one person | about 20 | Dispatch › Dispatchers |
| Add one existing driver | 17 | Safety › Drivers |

| Form | Left | Right |
|---|---|---|
| Add one person | Person (names, working here now), Work (position, dates, MC, team, job title, or whom they assist), Names | Accounts, Contact, Signed documents |
| Add one existing driver | Driver, with the note on what never to type | From the paper file, Working now |

Only places change here too. "They're different people, add them" stands under the refusal it answers, above the groups. A refusal said twice takes the focus again. A question about an email or number that nobody answered is said beside it and takes the focus, not at the top.

### Not included
- Adding older recoveries, one by one or from a spreadsheet: it needs its own approval.
- Forms on pages, applicants' forms, and windows that look right today.

### Slices
1. The shared layout and Load recovery's three forms (1–2 days).
2. The two other long forms, if the user says yes (1–2 days).

### Decisions
1. The two other long forms get the same layout, in slice 2. **Default: yes.**
2. No automatic check of the width. It was offered to the user, but the review found it can't count well: it adds up small windows that share one place in the code, misses fields kept in another file, and would start with about 14 exceptions. The written rule and the design review do it instead. **Default: no check.**
