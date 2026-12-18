// Versions, concurrency and refusal contracts (review log, check 2). Past reviews found these 11+ times: two first saves at once
// overwrote each other, a simultaneous add answered 500 instead of 409, a refusal spent an authenticator code or a Claude use
// before refusing, a stop row rolled back with its own 409. Use these helpers for any new versioned route.
//
// Each helper takes a `send` (a supertest request, or a direct service call wrapped in viaService) and plain reads of the database,
// so it works in any integration suite with that suite's own agents, headers and records.
//
// Covered so far (the `contract:` tests in each suite):
//   it-guides            PATCH /api/it/guides (stale, two first saves), POST /api/it/guides/check (stale),
//                        PATCH /api/claude-settings/it-admin and /co-driver (stale), POST /api/it/guides/draft (refusals spend no Claude use)
//   co-driver            POST /api/co-driver/note (stale ticket), POST /api/co-driver/ask (refusals spend nothing; a limit refusal keeps its row)
//   google-connections   POST /api/google/connections (two adds at once; a taken MC or domain spends no code),
//                        POST …/:id/settings, …/:id/key, …/:id/remove (stale; a stale Replace key spends no code)
//   claims-workflow      PATCH /api/claims/:id, POST …/status, …/notes, …/payments, …/dates, …/hold (stale)
//   offboarding          PATCH /api/it/onboarding/:id/tasks/:key, /api/it/removals/:id/tasks/:key, /api/settings/it-targets (stale)
//   help-requests        PATCH /api/settings/help (stale)
//   leave-corrections    POST /api/applicant/submit on a phone of someone here now (the 409 keeps its stop, submits nothing)
//
// Versioned routes not yet covered (December 18, 2026; 166 mutations take a version, about 25 are covered above).
// PATCH/PUT, the scanner's own list: /api/company-accounts/:id, /api/it/accounts/:id/contact, /api/it/accounts/:id/tasks/:key,
//   /api/dispatch/teams/:id, /api/dispatch/members/:id, /api/dispatch/members/:id/existing, /api/google/settings,
//   /api/insurance/policies/:id, /api/claim-reports/groups/:id, /api/claim-reports/settings, /api/claim-reports/:id/kind,
//   /api/claude-settings, /api/claude-settings/translate, /api/claude-settings/claims-co-driver, /api/it/onboarding/:id/contact,
//   /api/it/leave/:id/tasks/:key, /api/lists/mcs/:id, /api/lists/job-titles/:id, /api/lists/load-board-accounts/:id,
//   /api/applicant/draft, /api/safety/drivers/:id, /api/safety/units/:id, /api/safety/owners/:id, /api/driver/application.
// POST with a version, by area: Dispatch members, leave and promotions (about 28), Safety drivers, units and owners (about 50),
//   claims (the rest of /api/claims/:id/…, 13), claim reports (6), policies (4), help tickets and possible requests (10),
//   load board seats and requests (7), company accounts (1), onboarding reviews (1), claims Co-driver note (1).
// Next most valuable: claims Co-driver note, claim reports settings, help ticket reply/close, Dispatch leave and rehire, Safety decision.
import { HttpException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

export interface Answer { status: number; body?: unknown }
/** A supertest request (it is thenable) or any call that resolves to an HTTP-like answer. */
export type Send = () => PromiseLike<Answer>;
/** Reads what must (or must not) change: rows, counters, a version. Compared with toEqual. */
export type Read = () => Promise<unknown>;

/** Runs a service method directly and answers like HTTP would: a thrown HttpException becomes its status, anything else is a 500. */
export async function viaService(call: () => Promise<unknown>): Promise<Answer> {
  try { return { status: 200, body: await call() }; }
  catch (error) {
    if (error instanceof HttpException) return { status: error.getStatus(), body: error.getResponse() };
    return { status: 500, body: { message: error instanceof Error ? error.message : String(error) } };
  }
}

/** One number from SQL: `count(db, 'SELECT count(*) FROM x WHERE y = $1', [id])`. */
export async function count(db: DataSource, sql: string, params: unknown[] = []): Promise<number> {
  const [row] = await db.query(sql, params) as Record<string, unknown>[];
  return Number(Object.values(row ?? { n: 0 })[0]);
}

const describeAnswer = (answer: Answer) => `${answer.status} ${JSON.stringify(answer.body ?? '').slice(0, 200)}`;

/**
 * Sending an older version answers 409 and changes nothing. `unchanged` reads everything the save would write (the record, its
 * version, its activity rows); it must read the same before and after.
 */
export async function expectStaleVersion(send: Send, unchanged: Read): Promise<Answer> {
  const before = await unchanged();
  const answer = await send();
  if (answer.status !== 409) throw new Error(`A stale version should answer 409, got ${describeAnswer(answer)}`);
  expect(await unchanged()).toEqual(before);
  return answer;
}

/**
 * Two identical first saves sent at the same moment: one succeeds (2xx), the other answers 409, never 500 and never two
 * successes (the second overwriting the first). `rows` counts the records the save creates; exactly one must exist after.
 * Returns the index of the save that won, so the suite can check which body was kept.
 */
export async function expectOneOfTwoWins(sends: [Send, Send], rows: () => Promise<number>): Promise<number> {
  const answers = await Promise.all(sends.map(send => send()));
  const server = answers.filter(answer => answer.status >= 500);
  if (server.length) throw new Error(`Two saves at once must never answer 500: ${answers.map(describeAnswer).join(' | ')}`);
  const won = answers.map(answer => answer.status >= 200 && answer.status < 300);
  if (won.filter(Boolean).length !== 1 || !answers.some(answer => answer.status === 409))
    throw new Error(`Two first saves at once should give one success and one 409, got ${answers.map(describeAnswer).join(' | ')}`);
  expect(await rows()).toBe(1);
  return won.indexOf(true);
}

/**
 * A refusal spends nothing: each counter (a used authenticator code, a Claude use row, a rate-limit row, a written row) reads the
 * same after the refusal as before. `status` is the refusal expected (403, 404, 409…).
 */
export async function expectRefusalSpendsNothing(send: Send, status: number, counters: Record<string, Read>): Promise<Answer> {
  const read = async () => Object.fromEntries(await Promise.all(Object.entries(counters).map(async ([name, get]) => [name, await get()] as const)));
  const before = await read();
  const answer = await send();
  if (answer.status !== status) throw new Error(`Expected the refusal ${status}, got ${describeAnswer(answer)}`);
  expect(await read()).toEqual(before);
  return answer;
}

/**
 * The opposite case: a refusal whose own record must survive (a stop, a used code, a counted attempt). `kept` reads the record
 * on another connection after the answer, so it sees it only if it was committed, not rolled back with the refusal.
 * It must read something different after the refusal than before (undefined, 0 or [] before; the record after).
 */
export async function expectRefusalKeeps(send: Send, status: number, kept: Read): Promise<Answer> {
  const before = await kept();
  const answer = await send();
  if (answer.status !== status) throw new Error(`Expected the refusal ${status}, got ${describeAnswer(answer)}`);
  const after = await kept();
  if (JSON.stringify(after) === JSON.stringify(before)) throw new Error(`The refusal's own record was not kept (still ${JSON.stringify(before)})`);
  return answer;
}

/**
 * Known failures (a ratchet). A contract test named here runs with it.failing: it passes while the bug is there and fails the
 * moment the bug is fixed, so the fix also removes its name from this list. Each has an open row in docs/workflow/review-log.md.
 * Never add a name to hide a new failure without that row. Before listing a test that checks several routes, split the failing
 * route into a contract of its own, so the others stay checked meanwhile.
 */
export const KNOWN_CONTRACT_FAILURES: readonly string[] = [];
/** A contract test: an ordinary `it`, or `it.failing` while its name is in KNOWN_CONTRACT_FAILURES. */
export function contract(name: string, test: () => Promise<void>, timeout?: number) {
  (KNOWN_CONTRACT_FAILURES.includes(name) ? it.failing : it)(`contract: ${name}`, test, timeout);
}
