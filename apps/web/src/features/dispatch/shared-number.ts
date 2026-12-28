import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';

interface NumberAccount { mc: string | null; companyName: string | null; ringCentralNumber: string | null; status: string }
/**
 * A shared RingCentral number, as the leaving form names it. One at another company says which and where, since the form shows
 * only the main number; the main one says so when they have numbers elsewhere too.
 */
export function sharedNumberName(value: string, accounts: readonly NumberAccount[] | undefined) {
  const elsewhere = (accounts ?? []).filter(account => account.ringCentralNumber && account.status !== 'CLOSED');
  const account = elsewhere.find(item => phoneKeyOf(item.ringCentralNumber!) === phoneKeyOf(value)), company = account?.mc ?? account?.companyName;
  return company ? `the number ${phoneLabel(value)} at ${company}` : elsewhere.length ? 'the main number' : 'the number';
}
