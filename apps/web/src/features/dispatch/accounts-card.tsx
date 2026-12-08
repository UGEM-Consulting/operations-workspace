'use client';
import Link from 'next/link';
import { Badge } from '@/components/ui/status-badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { DescriptionList } from '@/components/ui/description-list';
import { LocalTime } from '@/components/ui/local-time';
import { Progress } from '@/components/ui/feedback';
import { OwnValue, SharedValue, usedOf, usersOf } from './shared-accounts';
import { signInItems } from './sign-in-status';
import type { MemberProfile } from './types';

/**
 * One Accounts card for everyone (section 47: AccountsCardNewHireScreen, AccountsCardAddedScreen, AccountsCardRehireScreen,
 * AccountsCardMovedScreen, AccountsCardMixedScreen, AccountsCardPhoneScreen; approved 2026-11-30). Every dispatcher, support and
 * updater gets the same card: their company email and RingCentral number, each saying where it came from, with IT's progress
 * inside it. Edit (for people added by hand) changes only what a manager recorded; IT changes what it set up, from its tasks.
 */
export type AccountSource =
  | { from: 'IT' | 'RESTORED'; at: string | null }
  | { from: 'MOVE'; at: string | null; mc: string | null }
  | { from: 'MANAGER'; at: string | null; by: string | null; file: boolean }
  | { from: 'WORKING'; action: 'RESTORE' | 'NEW' | 'SETUP'; at: string; purpose: string };
export interface AccountLine { value: string | null; extension?: string | null; source: AccountSource | null }
export interface AccountsCardData {
  email: AccountLine; number: AccountLine; recorded: boolean; fromIt: boolean;
  setup: { purpose: string; done: number; total: number; createdAt: string; requestedBy: string | null } | null;
}

// Dates go through LocalTime, never toLocaleString while the page is drawn on the server.
const day = (iso: string) => <LocalTime iso={iso} format="date" />;
const dated = (text: string, iso: string | null) => iso ? <>{text} · {day(iso)}</> : text;
const WHY: Record<string, string> = { REHIRE: 'rehire', RESTORE: 'leaving undone' };
const SETUP_LABEL: Record<string, string> = { REHIRE: 'Rehire setup', RESTORE: 'Restoring access', SUPPORT: 'IT setup', DISPATCHER: 'IT setup' };
const BADGE = { RESTORE: { label: 'Restoring', tone: 'info' as const }, NEW: { label: 'New', tone: 'info' as const }, SETUP: { label: 'Being set up', tone: 'info' as const } };

/** "Set up by IT · Nov 3, 2026", "Recorded by Avery Quinn · Mar 6, 2024", "IT is restoring it · rehire Nov 30, 2026". */
export function sourceText(source: AccountSource, kind: 'email' | 'number') {
  if (source.from === 'MOVE') return dated(`Set up by IT for the move${source.mc ? ` to ${source.mc}` : ''}`, source.at);
  if (source.from === 'MANAGER') return dated(source.file ? `From a file added by ${source.by ?? 'a manager'}` : `Recorded by ${source.by ?? 'a manager'}`, source.at);
  if (source.from !== 'WORKING') return dated(source.from === 'IT' ? 'Set up by IT' : 'Restored by IT', source.at);
  const doing = source.action === 'RESTORE' ? 'IT is restoring it' : source.action === 'NEW' ? `IT is setting up a new ${kind === 'email' ? 'email' : 'number'}` : 'IT is setting it up';
  return WHY[source.purpose] ? <>{doing} · {WHY[source.purpose]} {day(source.at)}</> : doing;
}

function Line({ label, line, kind, member, empty }: { label: string; line: AccountLine; kind: 'email' | 'number'; member: MemberProfile; empty: string }) {
  const shared = !line.value ? usedOf(member, kind === 'email' ? 'EMAIL' : 'RINGCENTRAL') : null, source = line.source;
  const working = source?.from === 'WORKING' ? BADGE[source.action] : null, value = line.value;
  return <div className="grid gap-0.5">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <div className="flex min-w-0 items-center justify-between gap-2 text-sm">
      {value ? <span className="min-w-0 break-all"><OwnValue value={value} users={usersOf(member, kind === 'email' ? 'EMAIL' : 'RINGCENTRAL', value)} mono={kind === 'number'} />
        {line.extension ? <span className="font-mono text-[13px]"> · ext {line.extension}</span> : null}</span>
        : shared ? <SharedValue use={shared} mono={kind === 'number'} /> : <span className="text-muted-foreground">{working ? 'Not set up yet' : empty}</span>}
      {value && <span className="shrink-0"><CopyButton text={line.extension ? `${value} ext ${line.extension}` : value} label="Copy" size="sm" variant="ghost" /></span>}
    </div>
    {source && <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">{working && <Badge label={working.label} tone={working.tone} />}<span>{sourceText(source, kind)}</span></span>}
  </div>;
}

/** The card's body; ExistingAccountsCard wraps it for people added by hand, so Edit keeps its dialog. */
export function AccountLines({ member, data }: { member: MemberProfile; data: AccountsCardData }) {
  const gone = member.status === 'LEFT', support = member.position === 'SUPPORT', accounts = member.accounts;
  const nothing = !data.email.value && !data.number.value && !data.email.source && !data.number.source && !usedOf(member, 'EMAIL') && !usedOf(member, 'RINGCENTRAL');
  const empty = data.recorded ? 'Not recorded' : 'Not set up';
  const sources = [data.email.source, data.number.source].filter(Boolean);
  const foot = gone ? null : data.recorded && data.fromIt ? 'Edit changes what a manager recorded. IT changes what it set up.'
    : data.recorded && sources.length ? `Recorded by a manager, not set up by IT here. IT removes these when ${member.firstName} leaves.`
    : sources.length ? `IT changes accounts it set up, and removes them when ${member.firstName} leaves.` : null;
  const items = signInItems(member);
  return <CardBody className="space-y-4">
    {support && nothing && !data.setup ? <><p className="text-[13px] leading-5 text-muted-foreground">Most supports work with their dispatcher’s accounts.{member.itSetup && !gone ? ' If they need their own, use More actions › Ask IT to set up.' : ''}</p>
      {/* Their own accounts may be none, while a manager recorded something IT set up: the note still says who changes what. */}
      {foot && <p className="text-xs leading-4 text-muted-foreground">{foot}</p>}</>
      : <div className="grid gap-4"><Line label="Company email" line={data.email} kind="email" member={member} empty={support ? 'None of their own' : empty} /><Line label="RingCentral number" line={data.number} kind="number" member={member} empty={empty} />
        {/* Under the email and number it is about, never under the team lead sign-in below (Dispatch review). */}
        {foot && <p className="-mt-2 text-xs leading-4 text-muted-foreground">{foot}</p>}</div>}
    {items.length > 0 && <DescriptionList layout="rows" stacked items={items} />}
    {data.setup && <div className="grid gap-2 border-t border-border pt-4">
      <Progress label={SETUP_LABEL[data.setup.purpose] ?? 'IT setup'} value={data.setup.done} max={data.setup.total} />
      <p className="text-xs leading-4 text-muted-foreground">{data.setup.requestedBy ? <>Asked by {data.setup.requestedBy} on {day(data.setup.createdAt)}.</> : <>Asked on {day(data.setup.createdAt)}.</>}
        {member.status === 'ONBOARDING' ? ` ${member.firstName} becomes Active when IT finishes.` : ''}</p></div>}
    {accounts?.cancelledAt && !data.setup && <p className="text-[13px] leading-5 text-muted-foreground">IT setup was cancelled {day(accounts.cancelledAt)}: they left before it finished.</p>}
    {member.canOpenApplication && member.applicationId && <Link href={`/onboarding/applications/${member.applicationId}`} className="inline-block text-sm text-primary underline-offset-4 hover:underline">Open onboarding record</Link>}
  </CardBody>;
}

/** Someone with no record a manager keeps: the same card, without Edit. */
export function AccountsCard({ member, data }: { member: MemberProfile; data: AccountsCardData }) {
  return <Card><CardHeader title="Accounts" /><AccountLines member={member} data={data} /></Card>;
}
