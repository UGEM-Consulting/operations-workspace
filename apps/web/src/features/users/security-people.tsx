'use client';
import { useRouter } from 'next/navigation';
import { CircleCheck, Ellipsis, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/feedback';
import { FilterBar } from '@/components/ui/filter-bar';
import { LocalTime } from '@/components/ui/local-time';
import { Person } from '@/components/ui/avatar';
import { Badge, roleLabel } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import type { StaffSecurity } from '@/lib/api-schemas';
import { queueHref } from '@/lib/navigation';
import { SECURITY_PATH } from './history-address';
import { lockOf } from './lock-words';
import { LockBadge } from './locks';
import { emptyPeople, missingTwoStep, PEOPLE_DEFAULTS, PEOPLE_SORTS, PEOPLE_TABS, peopleShown } from './people-list';

type StaffPerson = StaffSecurity['people'][number];
const name = (person: StaffPerson) => `${person.firstName} ${person.lastName}`;
const METHOD: Record<string, string> = { EMAIL: 'Email codes', TOTP: 'Authenticator' };

/**
 * Section 94 slice 2: every staff account by tab, name or email, role and order, with who needs attention first and why on the row.
 * On a phone each person is short: name, badges, then role, two-step and last sign-in in one line; trusted devices and Google are for a computer.
 */
export function SecurityPeopleCard({ people, filters, now, currentUserId, headingRef, menu, onGo }: { people: StaffPerson[]; filters: Record<string, string>; now: number; currentUserId: string;
  headingRef: React.Ref<HTMLHeadingElement>; menu: (person: StaffPerson) => MenuEntry[]; onGo: (href: string) => void }) {
  const router = useRouter(), { shown, counts } = peopleShown(people, filters), nothing = emptyPeople(filters, counts);
  const href = (changes: Record<string, string>) => queueHref(SECURITY_PATH, filters, changes);
  const roles = [...new Set(people.map(person => person.role))].sort((a, b) => roleLabel(a).localeCompare(roleLabel(b)));
  // An API from before this slice sends no Google link: then there is no Google column, rather than Not linked for everyone.
  const google = people.some(person => person.googleLinked !== undefined);
  const you = (person: StaffPerson) => person.id === currentUserId;
  const badges = (person: StaffPerson) => <><LockBadge lock={lockOf(person, now)} />{person.emergency && <Badge label="Emergency account" tone="info" />}{person.status !== 'ACTIVE' && <Badge label="Inactive" tone="neutral" />}</>;
  return <Card>
    <CardHeader title="People" headingRef={headingRef} headingId="security-people" description="Each person’s two-step verification, Google link and last sign-in. Never codes or passwords." />
    <FilterBar path={SECURITY_PATH} filters={filters} defaults={PEOPLE_DEFAULTS} statuses={PEOPLE_TABS.map(tab => ({ ...tab, count: counts[tab.key] }))} tabsLabel="People to show" searchLabel="Search name or email" sortOptions={PEOPLE_SORTS} keepScroll>
      <label className="sr-only" htmlFor="security-role">Role</label>
      <select id="security-role" value={filters.role} className="h-(--control) rounded-md border border-input bg-background px-2" onChange={event => router.push(href({ role: event.target.value }), { scroll: false })}>
        <option value="ALL">Every role</option>{roles.map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}
      </select>
    </FilterBar>
    <Table caption="Staff security" rows={shown} rowKey={person => person.id} className="border-t border-border" columns={[
      { key: 'person', label: 'Person', primary: true, cell: person => <>
        {you(person) && <span className="sm:hidden"><Person name={`${name(person)} (you)`} secondary={person.email} /></span>}
        <span className={you(person) ? 'max-sm:hidden' : undefined}><Person name={name(person)} secondary={person.email} /></span>
        {/* On a phone the other columns are these two lines. */}
        <span className="mt-2 flex flex-wrap items-center gap-2 empty:hidden sm:hidden">{badges(person)}{missingTwoStep(person) && <Badge label="Two-step required, not set up" tone="danger" />}</span>
        <span className="mt-1 block text-xs font-normal text-muted-foreground sm:hidden">{roleLabel(person.role)}{person.method ? ` · ${METHOD[person.method] ?? 'Two-step on'}` : missingTwoStep(person) ? '' : ' · two-step off'} · {person.lastLoginAt ? <>last sign-in <LocalTime iso={person.lastLoginAt} format="dayTime" /></> : 'never signed in'}</span></> },
      { key: 'role', label: 'Role', stacked: false, cell: person => <span className="flex flex-wrap items-center gap-2">{roleLabel(person.role)}{you(person) && <span className="text-xs text-muted-foreground">You</span>}{badges(person)}</span> },
      { key: 'mfa', label: 'Two-step', stacked: false, cell: person => <span className="grid justify-items-start gap-0.5">{person.method ? <Badge label={METHOD[person.method] ?? 'On'} tone="success" /> : <Badge label={missingTwoStep(person) ? 'Required, not set up' : 'Off'} tone={missingTwoStep(person) ? 'danger' : 'neutral'} />}
        {person.devices > 0 && <span className="text-xs text-muted-foreground">{person.devices} trusted device{person.devices === 1 ? '' : 's'}</span>}</span> },
      ...(google ? [{ key: 'google', label: 'Google', hideBelow: 'md' as const, stacked: false as const, cell: (person: StaffPerson) => person.googleLinked ? <Badge label="Linked" tone="success" /> : <span className="text-muted-foreground">Not linked</span> }] : []),
      { key: 'last', label: 'Last sign-in', nowrap: true, muted: true, stacked: false, cell: person => person.lastLoginAt ? <LocalTime iso={person.lastLoginAt} format="dayTime" /> : 'Never' },
      { key: 'action', label: 'Actions', srOnly: true, action: true, align: 'right', cell: person => <span id={`security-row-${person.id}`}><DropdownMenu label={you(person) ? 'Actions for your account' : `Actions for ${name(person)}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={menu(person)} /></span> },
    ]} empty={<EmptyState compact icon={nothing.filtered ? Search : filters.status === 'NEEDS' ? CircleCheck : undefined} title={nothing.title} description={nothing.description}
      action={nothing.filtered ? <Button variant="outline" onClick={() => onGo(href({ status: PEOPLE_DEFAULTS.status, search: '', role: 'ALL' }))}>Clear filters</Button> : undefined} />} />
  </Card>;
}
