// Section 85 in the live demo: Settings › RingCentral, connected to a fictional main company account, the checks on.
// Counts only; nothing names a person. Test connection answers the stored test and changes nothing.
import type { RcCheck, RcLine, RcSettings, RcTest } from '../features/ringcentral/types.ts';
import { itDetail, leaveDetail, removalDetail } from './it.ts';
import { at } from './world.ts';

const TEST = (): RcTest => ({ at: at(0, -0.2), passed: true, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 58 },
  { key: 'READ_NUMBERS', ok: true, count: 54, companyCount: 6 }, { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: true, extension: '990' }] });
export const rcSettings = (): RcSettings => ({ version: 2, checksOn: true, state: 'CONNECTED', configured: true, jwtExpiresAt: at(91), onlyTestUsers: 0,
  lastTestAt: at(0, -0.2), lastTest: TEST(), testPassedAt: at(0, -0.2), refusedAt: null, lastFailureCode: null, lastReadAt: at(0, -0.1), lastGoodReadAt: at(0, -0.1), lastReadUsers: 58, lastReadNumbers: 60, emptiesAt: at(30, -0.1),
  updatedAt: at(-1), updatedBy: 'Morgan Ellis' });
export const rcTest = (): RcTest => ({ ...TEST(), at: at(0) });

/**
 * Slice 2: what RingCentral says on each demo checklist, worked out from its own RingCentral step so they agree, except one
 * removal whose step is Completed while its user is still enabled (the red line and its alert).
 */
export function rcCheck(kind: string, id: string): RcCheck | null {
  const setup = kind === 'setup' ? itDetail(id) : null, removal = kind === 'removal' ? removalDetail(id) : null, leave = kind === 'leave' ? leaveDetail(id) : null;
  const detail = setup ?? removal ?? leave;
  if (!detail) return null;
  const status = detail.tasks.find(task => task.key === 'RINGCENTRAL')?.status;
  const number = setup ? setup.request.assignedRingCentralPhoneNumber ?? null : (removal ?? leave)!.request.profile.ringCentralNumber;
  const email = setup ? setup.request.companyEmail ?? null : (removal ?? leave)!.request.profile.companyEmail;
  const base = { on: true, refused: false, byHand: false, reachable: true, waiting: false, checkedAt: at(0, -0.1), number };
  if (!status || (!number && !email)) return { ...base, checkedAt: null, lines: {} };
  if (email && !email.endsWith('@northwind.example.test')) return { ...base, byHand: true, checkedAt: null, lines: {} };
  const closed = !!detail.request.completedAt, extension = setup?.request.ringCentralExtension ?? removal?.request.profile.ringCentralExtension ?? '214';
  const line = (state: RcLine['state'], expected: RcLine['expected'], judged = true): RcCheck => ({ ...base, lines: { RINGCENTRAL: { state, expected, extension: state === 'NOT_FOUND' ? null : extension,
    verdict: closed || !judged || expected === null ? 'INFO' : state === expected ? 'MATCHES' : status === 'COMPLETED' ? 'DIFFERS' : 'INFO' } } });
  if (setup) return number ? line('ENABLED', 'ENABLED') : { ...line('ENABLED', 'ENABLED', false), lines: { RINGCENTRAL: { ...line('ENABLED', 'ENABLED', false).lines.RINGCENTRAL!, byEmail: true } } };
  if (removal) return line(closed ? 'DISABLED' : 'ENABLED', 'DISABLED');
  return line('ENABLED', null);
}
