import { HttpException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { countAttempt } from '../onboarding/rate-limit';
import type { User } from '../users/user.entity';
import { RcError, REFUSED_CODES, type RingCentralAccount } from './ringcentral.client';

/** One step of Test connection: counts and safe codes only. warning: shown, but never fails the test. */
export interface RcTestStep { key: 'SIGN_IN' | 'ACCOUNT' | 'READ_USERS' | 'READ_NUMBERS' | 'FIELDS' | 'ROLE'; ok: boolean; count?: number; companyCount?: number; extension?: string | null; code?: string; warning?: boolean; /** ACCOUNT, already connected: the MC it belongs to. */ mcName?: string }
/** Test connection: at most 10 per person per 15 minutes (each asks RingCentral for a token, and its Auth group allows 5 a minute). */
const TESTS = 10, TEST_WINDOW_SECONDS = 15 * 60;
/** Refuses the person's 11th test in 15 minutes, whichever account it is for. */
export async function countTest(db: DataSource, user: User) {
  if (await countAttempt(db, `rc-test:${user.id}`, TEST_WINDOW_SECONDS) > TESTS) throw new HttpException('Too many tests. Try again in a few minutes.', 429);
}
/**
 * Test connection's steps for one account, changing nothing: signs in (a new token), checks that it is the MC's own (`account`), reads the users and numbers, and looks at the integration user's own role. Counts and safe codes only.
 */
export async function runTest(client: RingCentralAccount, account: () => Promise<RcTestStep>) {
  const steps: RcTestStep[] = [];
  const codeOf = (error: unknown) => error instanceof RcError ? error.code : 'FAILED';
  // Signing in is its own step, so a timeout before a token is never shown as signed in.
  try { await client.signIn(); steps.push({ key: 'SIGN_IN', ok: true }); } catch (error) { steps.push({ key: 'SIGN_IN', ok: false, code: codeOf(error) }); }
  // Whose account comes before reading anything: the wrong one's users are never asked for.
  if (steps[0].ok) { try { steps.push(await account()); } catch (error) { steps.push({ key: 'ACCOUNT', ok: false, code: codeOf(error) }); } }
  if (steps.every(step => step.ok)) {
    try {
      const users = await client.listUsers();
      steps.push({ key: 'READ_USERS', ok: true, count: users.length });
      try {
        const numbers = await client.listNumbers(users);
        steps.push({ key: 'READ_NUMBERS', ok: true, count: numbers.filter(number => number.usageType === 'DirectNumber').length, companyCount: numbers.filter(number => number.usageType !== 'DirectNumber').length });
        // What RingCentral sent beyond the allowlist was dropped in the client before anything kept it.
        steps.push({ key: 'FIELDS', ok: true });
      } catch (error) { steps.push({ key: 'READ_NUMBERS', ok: false, code: codeOf(error) }); }
    } catch (error) { steps.push({ key: 'READ_USERS', ok: false, code: codeOf(error) }); }
  }
  // The integration user's own role: a warning only, never a failure (the checks work either way).
  if (steps.every(step => step.ok)) {
    try {
      const self = await client.self();
      steps.push({ key: 'ROLE', ok: self.moreThanRead === false, extension: self.extension, ...(self.moreThanRead === false ? {} : { code: self.moreThanRead ? 'MORE_THAN_READ' : 'UNKNOWN', warning: true }) });
    } catch (error) { steps.push({ key: 'ROLE', ok: false, code: codeOf(error), warning: true }); }
  }
  const passed = steps.filter(step => !step.warning).every(step => step.ok);
  const failure = steps.find(step => !step.ok && !step.warning)?.code ?? null;
  return { result: { at: new Date().toISOString(), passed, steps }, passed, failure, refused: !!failure && REFUSED_CODES.includes(failure) };
}
