import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';

interface HandedMember { sharing?: { uses: { kind: string; value: string; handedOver: boolean }[] }; companyAccounts?: { companyEmail: string | null; ringCentralNumber: string | null; status: string }[] }
/**
 * The email or number that was handed over to them (section 35): theirs, though their record doesn't hold it. As the API's
 * handedOverMain: not one already listed as an open account at another company.
 */
export function handedOverTo(member: HandedMember, kind: 'EMAIL' | 'RINGCENTRAL') {
  const key = (value: string | null) => !value ? null : kind === 'EMAIL' ? value.trim().toLowerCase() : phoneKeyOf(value);
  const listed = (value: string) => (member.companyAccounts ?? []).some(account => account.status !== 'CLOSED' && key(kind === 'EMAIL' ? account.companyEmail : account.ringCentralNumber) === key(value));
  return member.sharing?.uses.find(item => item.kind === kind && item.handedOver && !listed(item.value))?.value ?? null;
}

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
