import type { DataSource } from 'typeorm';
import { openMcAccounts, type OpenMcAccount } from '../company-accounts/accounts';
import { mcDomains } from '../google/google-sources';
import { keyOf, keySqlOf } from '../it/account-closures';
import type { AccountsRegisterService } from '../it/accounts-register';
import { recordedExtensions } from '../it/recorded-extensions';
import { expectedFor, ownEmailsOf } from '../ringcentral/ringcentral-read';

/** Section 99, slice 5: a company of the register's filter. key: MAIN, an MC's id, or other:name for one that isn't one of our MCs. */
export interface RegisterCompany { key: string; name: string }
export const MAIN: RegisterCompany = { key: 'main', name: 'UGEM Consulting' };
type Listed = Awaited<ReturnType<AccountsRegisterService['list']>>;
type ListedAccount = Pick<Listed['accounts'][number], 'kind' | 'value'> & { holders: { memberId: string; status: string; sources: string[] }[]; users: { memberId: string }[] };
/** An account at another company, open or closed, with the keys of what it holds. */
export interface CompanyHeld { memberId: string; closed: boolean; mcId: string | null; name: string | null; email: string | null; number: string | null }
export interface CompanySources { held: CompanyHeld[]; mcs: Map<string, string>; openAt: Map<string, OpenMcAccount[]>; domains: Map<string, { id: string; name: string }>; ownEmails: Map<string, string[]>; mainDomain: string | null;
  /** The MCs whose RingCentral has the number, by the last read; none for the emergency administrator. */ inRingCentral: (key: string) => { id: string; name: string }[] }

/** An MC as a company of the list. One with the main company's name is the main company, wherever it is found. */
export const ofMc = ({ id, name }: { id: string; name: string }): RegisterCompany => name.trim().toLowerCase() === MAIN.name.toLowerCase() ? MAIN : { key: id, name };
/** One name is one company, also when it was typed instead of chosen. */
export function companyNamed(mcs: Map<string, string>, mcId: string | null, name: string | null): RegisterCompany | null {
  const words = (mcId ? mcs.get(mcId) : null) ?? name?.trim(), same = words?.toLowerCase();
  if (!words) return null;
  const id = mcId ?? [...mcs].find(([, mc]) => mc.toLowerCase() === same)?.[0];
  return ofMc({ id: id ?? `other:${same}`, name: id ? mcs.get(id) ?? words : words });
}
/**
 * The companies an email or number belongs to, by the removal checklist's rule: the person's account at that company, then the email's
 * domain, then the RingCentral account that has the number. None: nothing says. Who works here now is asked before who left.
 */
export function companiesOf(account: ListedAccount, { held, mcs, openAt, domains, ownEmails, mainDomain, inRingCentral }: CompanySources): RegisterCompany[] {
  const key = keyOf(account.kind, account.value), working = account.holders.filter(holder => holder.status !== 'LEFT'), people = working.length ? working : account.holders;
  const there = people.flatMap(({ memberId, sources }) => {
    if (!sources.includes('OTHER_COMPANY')) return [];
    const mine = held.filter(one => one.memberId === memberId && (account.kind === 'EMAIL' ? one.email : one.number) === key), one = mine.find(item => !item.closed) ?? mine[0];
    return one ? companyNamed(mcs, one.mcId, one.name) ?? [] : [];
  });
  const found = there.length ? there : account.kind === 'EMAIL' ? domainOf(key, domains, mainDomain) : byNumber();
  return [...new Map(found.map(company => [company.key, company])).values()];
  function byNumber(): RegisterCompany[] {
    const mc = expectedFor(key, people.length ? people : account.users.map(user => ({ ...user, sources: ['RECORD'] })), { openAt, domains, ownEmails });
    return (mc ? [mc] : inRingCentral(key)).map(ofMc);
  }
}
function domainOf(email: string, domains: CompanySources['domains'], mainDomain: string | null): RegisterCompany[] {
  const domain = email.slice(email.lastIndexOf('@') + 1), mc = domains.get(domain);
  return domain === mainDomain?.toLowerCase() ? [MAIN] : mc ? [ofMc(mc)] : [];
}

/** What the workspace has recorded of companies and extensions, read once for the whole register. */
export async function readCompanies(db: DataSource, list: Listed, mainDomain: string | null, inRingCentral: CompanySources['inRingCentral']) {
  const [held, mcRows, boards, openAt, domains, extensions] = await Promise.all([
    db.query(`SELECT "memberId", status = 'CLOSED' AS closed, "mcId", "companyName" AS name, ${keySqlOf('EMAIL', '"companyEmail"')} AS email, ${keySqlOf('NUMBER', '"ringCentralNumber"')} AS number
      FROM member_company_accounts ORDER BY "createdAt" DESC, id`) as Promise<CompanyHeld[]>,
    db.query('SELECT id, name FROM mcs') as Promise<{ id: string; name: string }[]>,
    db.query('SELECT id, "mcId", "companyName" AS name FROM load_board_accounts') as Promise<{ id: string; mcId: string | null; name: string | null }[]>,
    openMcAccounts(db), mcDomains(db), recordedExtensions(db, { closed: true })]);
  const mcs = new Map(mcRows.map(mc => [mc.id, mc.name])), sources: CompanySources = { held, mcs, openAt, domains, ownEmails: ownEmailsOf(list.accounts), mainDomain, inRingCentral };
  return {
    of: (account: ListedAccount) => companiesOf(account, sources),
    board: (id: string) => { const board = boards.find(one => one.id === id), company = board && companyNamed(mcs, board.mcId, board.name); return company ? [company] : []; },
    /** Of who has it here first. One handed over keeps the extension of whose it was: the last of them, since a setup's comes after the rest. */
    extension: (account: ListedAccount): string | null => {
      if (account.kind !== 'NUMBER') return null;
      const key = keyOf(account.kind, account.value), people = [...account.holders].sort((a, b) => Number(a.status === 'LEFT') - Number(b.status === 'LEFT'));
      const own = people.map(holder => extensions.get(`${holder.memberId}:${key}`)).find(Boolean);
      return own ?? (people.some(holder => holder.sources.includes('HANDED_OVER')) ? [...extensions].reverse().find(([id]) => id.endsWith(`:${key}`))?.[1] : undefined) ?? null;
    },
  };
}
