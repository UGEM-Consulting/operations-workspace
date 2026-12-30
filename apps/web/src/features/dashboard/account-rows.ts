import type { AccountsNeedYou } from '../../lib/api-schemas.ts';
import { listHref } from '../it/register-link.ts';
import { whoWords } from '../it/register-words.ts';

export interface AccountRow { key: 'google-left' | 'rc-left' | 'by-hand'; title: string; detail: string; href: string; action: string }
type Counts = Pick<AccountsNeedYou, 'google' | 'ringcentral' | 'byHand' | 'leaving'>;
/** The counts; an older API (OLDER: it has no such route) has only RingCentral's own. Any other failure leaves the rows out, as the home page does with every part it can't load. */
export async function leftAccounts(ask: () => Promise<AccountsNeedYou | 'OLDER' | null>, ringcentral: () => Promise<{ leftEnabled: number } | null>): Promise<Counts | null> {
  const answer = await ask();
  if (answer !== 'OLDER') return answer;
  const status = await ringcentral();
  return status && { google: 0, ringcentral: status.leftEnabled, byHand: 0 };
}
/** Section 99 slice 4: Needs you's rows for accounts of people who left. on: still on, by the last reads (urgent); byHand: no read can check them. */
export function accountRows({ google, ringcentral, byHand, leaving }: Counts): { on: AccountRow[]; byHand: AccountRow[] } {
  return {
    on: [...(google ? [{ key: 'google-left' as const, title: `${google} Google ${google === 1 ? 'account' : 'accounts'} still active for ${whoWords(google, leaving?.google)}`, detail: `They may still be able to sign in and read mail. The register says what to do${google === 1 ? '' : ' with each'}.`, href: listHref('STILL_ON'), action: 'Open' }] : []),
      ...(ringcentral ? [{ key: 'rc-left' as const, title: `${ringcentral} ${ringcentral === 1 ? 'number' : 'numbers'} still enabled in RingCentral for ${whoWords(ringcentral, leaving?.ringcentral)}`, detail: 'They may still be able to call and text. Disable the user in the Admin Portal.', href: '/it/accounts-register/ringcentral?what=left', action: 'Open' }] : [])],
    byHand: byHand ? [{ key: 'by-hand', title: `${byHand} ${byHand === 1 ? 'account' : 'accounts'} of ${whoWords(byHand)} to check by hand`, detail: `The workspace can’t see whether ${byHand === 1 ? 'it is' : 'they are'} off`, href: listHref('BY_HAND'), action: 'Open' }] : [] };
}
