import Link from 'next/link';
import { Users } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { Person } from '@/components/ui/avatar';

/**
 * Already here (section 37, designed as AlreadyHereInvitationsScreen, AlreadyHereReviewScreen and AlreadyHereRehireScreen and
 * approved 2026-11-11): people and open applications that share an applicant's verified email or submitted personal phone.
 * The applicant never sees it. Another manager's application shows that manager's name, never the applicant's.
 */
export interface HereMatch { on: 'EMAIL' | 'PHONE' | 'NAME'; kind: 'MEMBER' | 'APPLICATION'; memberId: string | null; name: string | null; position: string | null; supportType: string | null; status: string; leftAt: string | null; applicationId: string | null; manager: string | null;
 /** Section 82 slice 2: an email this link was first stopped on (when), and a phone match a manager let through (who, when). */
 earlierStop?: string | null; letThrough?: { by: string | null; at: string } | null;
 /** Slice 3: a same-name match (a warning only): which of their names matched, their MC and legal name. */
 nameMatched?: 'AMERICAN' | 'LEGAL' | 'OTHER'; mc?: string | null; legalName?: string | null }
export interface HerePerson { name: string | null; status: string; leftAt: string | null; position?: string | null; supportType?: string | null }

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
const positionName = (match: Pick<HereMatch, 'position' | 'supportType'>) => match.position === 'SUPPORT' ? match.supportType === 'UPDATER' ? 'Updater' : 'Support' : 'Dispatcher';
/** Someone working now or on leave counts as here; only people who left can come back. */
export const hereNow = (match: Pick<HereMatch, 'kind' | 'status'>) => match.kind === 'MEMBER' && match.status !== 'LEFT';

function MatchStatus({ match }: { match: Pick<HereMatch, 'kind' | 'status' | 'leftAt'> }) {
 if (match.kind === 'APPLICATION') return <Badge label={match.status === 'DRAFT' || match.status === 'INVITED' ? 'Filling in the form' : match.status === 'CHANGES_REQUESTED' ? 'Changes requested' : 'Waiting for review'} tone="info"/>;
 if (match.status === 'LEFT') return <Badge label={match.leftAt ? `Left ${day(match.leftAt)}` : 'Left'} tone="neutral"/>;
 if (match.status === 'ON_LEAVE') return <Badge label="On leave" tone="info"/>;
 return <Badge label={match.status === 'ONBOARDING' ? 'Onboarding' : 'Active'} tone="success"/>;
}

/** The line under an applicant on Invitations: "Same email as Jesse Lin, left Oct 31". */
export function AlreadyHereTag({ match }: { match: HerePerson }) {
 const when = match.status === 'LEFT' ? match.leftAt ? `, left ${new Date(match.leftAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}` : ', who left'
  : match.status === 'ON_LEAVE' ? ', on leave' : ', who works here';
 return <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-warning-background px-2 py-0.5 text-[12px] font-medium text-warning">
  <Users aria-hidden="true" className="size-3.5"/>Same email as {match.name ?? 'someone here'}{when}</span>;
}

const NAME_WORDS = { AMERICAN: 'American name', LEGAL: 'Legal name', OTHER: 'Other name' } as const;
const openLink = (match: HereMatch) => match.memberId
 ? <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={`/dispatch/dispatchers/${match.memberId}`}>Open<span className="sr-only"> {match.name}</span></Link> : null;
/** Section 82 slice 3 (SameNameReviewScreen): people with the same name whom email and phone didn't list. Never refuses. */
function SameNameCard({ matches, applicant }: { matches: HereMatch[]; applicant: string }) {
 return <Card>
  <CardHeader title="Possibly the same person" description={`Same name, but not the same personal email or phone. Names repeat: check their photo and details. ${applicant} isn’t told about this check.`}/>
  <CardBody flush>
   <Table caption="People with the same name" rows={matches} rowKey={match => `${match.memberId}-name`} columns={[
    { key: 'who', label: 'Who', primary: true, cell: match => <Person name={match.name ?? 'Someone here'} secondary={[positionName(match), match.mc, match.nameMatched === 'LEGAL' && match.legalName ? `legal name ${match.legalName}` : null].filter(Boolean).join(' · ')}/> },
    { key: 'on', label: 'Same', cell: match => NAME_WORDS[match.nameMatched ?? 'AMERICAN'] },
    { key: 'status', label: 'Status', cell: match => <MatchStatus match={match}/> },
    { key: 'open', label: 'Actions', srOnly: true, align: 'right', cell: openLink },
   ]}/>
  </CardBody>
 </Card>;
}
/** The review page's cards: every email or phone match (with Open for people's pages), then same-name matches. */
export function AlreadyHereCard({ matches, applicant }: { matches: HereMatch[]; applicant: string }) {
 const contact = matches.filter(match => match.on !== 'NAME'), named = matches.filter(match => match.on === 'NAME');
 return <>{contact.length > 0 && <ContactCard matches={contact} applicant={applicant}/>}{named.length > 0 && <SameNameCard matches={named} applicant={applicant}/>}</>;
}
function ContactCard({ matches, applicant }: { matches: HereMatch[]; applicant: string }) {
 return <Card>
  <CardHeader title="Already here?" description={`People and applications with the same personal email or phone. ${applicant} isn’t told about this check.`}/>
  <CardBody flush>
   <Table caption="Possible matches" rows={matches} rowKey={match => `${match.memberId ?? match.applicationId}-${match.on}`} columns={[
    { key: 'who', label: 'Who', primary: true, cell: match => match.kind === 'MEMBER'
     ? <Person name={match.name ?? 'Someone here'} secondary={positionName(match)}/>
     : <Person name="An application" secondary={match.manager ? `${match.manager} is the manager` : 'Another application'} avatar={false}/> },
    { key: 'on', label: 'Same', cell: match => match.earlierStop ? `Email first tried on this link, ${day(match.earlierStop)}` : match.letThrough ? 'Personal phone, let through' : match.on === 'EMAIL' ? 'Personal email' : 'Personal phone' },
    { key: 'status', label: 'Status', cell: match => <MatchStatus match={match}/> },
    { key: 'open', label: 'Actions', srOnly: true, align: 'right', cell: match => match.memberId
     ? <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={`/dispatch/dispatchers/${match.memberId}`}>Open<span className="sr-only"> {match.name}</span></Link> : null },
   ]}/>
  </CardBody>
 </Card>;
}

const listed = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] ?? '';
/** Who matched and on what, for the review page's alert: “Their phone matches Riley Santos, an Active dispatcher, and another application.” */
export function hereSentence(matches: HereMatch[]) {
 const who = (match: HereMatch) => {
  const position = positionName(match).toLowerCase(), name = match.name ?? 'someone here';
  if (match.status === 'LEFT') return `${name}, who left${match.leftAt ? ` on ${day(match.leftAt)}` : ''}`;
  return match.status === 'ON_LEAVE' ? `${name}, a ${position} on leave` : match.status === 'ONBOARDING' ? `${name}, an onboarding ${position}` : `${name}, an Active ${position}`;
 };
 const earlier = matches.filter(match => match.earlierStop).map(who), through = matches.filter(match => match.letThrough);
 const named = matches.filter(match => match.on === 'NAME').map(match => match.nameMatched === 'LEGAL' ? `the legal name of ${who(match)}` : match.nameMatched === 'OTHER' ? `a name ${who(match)} used` : who(match));
 const contactless = !matches.some(match => match.on !== 'NAME');
 return [...(['EMAIL', 'PHONE'] as const).flatMap(on => {
  const people = matches.filter(match => match.on === on && match.kind === 'MEMBER' && !match.earlierStop).map(who), applications = matches.filter(match => match.on === on && match.kind === 'APPLICATION').length;
  const items = [...people, ...(applications ? [applications === 1 ? 'another application' : `${applications} other applications`] : [])];
  return items.length ? [`Their ${on === 'EMAIL' ? 'email' : 'phone'} matches ${listed(items)}.`] : [];
 }), ...(earlier.length ? [`This link was first opened with an email that belongs to ${listed(earlier)}.`] : []),
  ...through.map(match => `${match.letThrough!.by ?? 'A manager'} let them send on ${day(match.letThrough!.at)}: not the same person as ${match.name ?? 'them'}.`),
  ...(named.length ? [`Their name matches ${listed(named)}.${contactless ? ' Their email and phone don’t match anyone.' : ''}`] : [])].join(' ');
}

/** What the approval asks, from the matches: nothing, "a different person" for a phone shared with someone here, or a rehire. */
export function approvalQuestion(matches: HereMatch[] | null | undefined) {
 const people = (matches ?? []).filter(match => match.kind === 'MEMBER');
 const current = people.filter(hereNow);
 const email = current.find(match => match.on === 'EMAIL' && !match.earlierStop);
 if (email) return { kind: 'blocked' as const, name: email.name ?? 'someone here' };
 // A phone a manager let through asks nothing more; an email the link was first stopped on asks the same tick (section 82).
 const phone = current.find(match => (match.on === 'PHONE' && !match.letThrough) || match.earlierStop);
 if (phone) return { kind: 'different' as const, name: phone.name ?? 'someone here' };
 // Someone who left may be coming back. More than one (names lean towards matching): the manager picks who, or a different person.
 const left = [...new Map(people.filter(match => match.status === 'LEFT' && match.memberId).map(match => [match.memberId!, match])).values()];
 // One person who left matched by email or phone stays the ticked answer, whatever names also match.
 const strong = left.filter(person => people.some(match => match.memberId === person.memberId && match.on !== 'NAME'));
 if (strong.length === 1) return { kind: 'returning' as const, name: strong[0]!.name ?? 'someone who left', memberId: strong[0]!.memberId!, byName: false };
 if (left.length > 1) return { kind: 'pick' as const, people: left.map(match => ({ memberId: match.memberId!, name: match.name ?? 'Someone who left',
  detail: `${positionName(match)}${match.mc ? ` at ${match.mc}` : ''}${match.leftAt ? ` until ${day(match.leftAt)}` : ''}` })) };
 // A name alone is weaker than an email or phone: the box starts unticked.
 if (left[0]) return { kind: 'returning' as const, name: left[0].name ?? 'someone who left', memberId: left[0].memberId!, byName: people.filter(match => match.memberId === left[0].memberId).every(match => match.on === 'NAME') };
 return null;
}
