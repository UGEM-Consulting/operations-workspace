# Rules sheet (template)

Every Design System section starts with one of these, before its screens. The user approves the sheet and the screens in the same review. The build session codes against the sheet, the review checks the code against it, and the staging test list takes its edge cases from it.

Keep it to one page. Write plain sentences, not code. When a decision has a suggested default, write the default and mark it **(default, confirm)** so the user can accept every default in one reply.

---

## Section NN: <name>

**Why:** one or two sentences: the problem, and who asked.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| e.g. Claims manager | every claim | add, edit, close |
| e.g. GM | every claim | read only |

Name every role that gets nothing, too (for example: View only accounts get nothing, and the routes answer 403).

### States
The states, and what moves a record between them, including what is final (for example: Open → Filed needs X; Closed is final, and only Reopen leaves it).

### Refused, and why
Every action that is refused, with the answer the person sees (for example: "already closed → 409, the page reloads"). Include stale versions, a record someone else changed, a person who left, and missing setup (storage, email, Telegram, Claude).

### Kept, and never kept
- What is stored, and for how long.
- What is never stored, logged, sent to an outside service or shown (passwords, SSNs, test results, personal contacts…).
- Who sees personal details.

### Messages and alerts
Each Telegram, email or bell message: when it goes, to whom, what it says, what it never says, and when it is skipped at send time.

### Migration and rollback
The tables and columns it adds, whether it is additive, and what its rollback refuses.

### During the deploy
What an older API or an older web does while both versions run (for example: an older API answers 404 and the page hides the card; an older sweeper can claim the new alert kind). Say which goes first (usually the API) and whether it needs a quiet time.

### Live demo
The records the demo needs so the pages show.

### Not included
What was considered and left out, so nobody builds it by accident.

### Slices
How the build is cut into parts that each go to production on their own (1–3 days each), in order.
