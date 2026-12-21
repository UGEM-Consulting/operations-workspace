// Section 85 in the live demo: Settings › RingCentral, connected to a fictional main company account, the checks off until slice 2.
// Counts only; nothing names a person. Test connection answers the stored test and changes nothing.
import type { RcSettings, RcTest } from '../features/ringcentral/types.ts';
import { at } from './world.ts';

const TEST = (): RcTest => ({ at: at(0, -0.2), passed: true, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 58 },
  { key: 'READ_NUMBERS', ok: true, count: 54, companyCount: 6 }, { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: true, extension: '990' }] });
export const rcSettings = (): RcSettings => ({ version: 2, checksOn: false, state: 'CONNECTED', configured: true, jwtExpiresAt: at(91), onlyTestUsers: 0,
  lastTestAt: at(0, -0.2), lastTest: TEST(), testPassedAt: at(0, -0.2), refusedAt: null, lastFailureCode: null, lastReadAt: null, lastGoodReadAt: null,
  updatedAt: at(-1), updatedBy: 'Morgan Ellis' });
export const rcTest = (): RcTest => ({ ...TEST(), at: at(0) });
