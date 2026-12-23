import Link from 'next/link';
import { ChevronRight, CircleAlert, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/status-badge';
import type { AreaState, Need, SettingsPage } from './status';
import { NeedMark } from './settings-nav';

/** Section 78: each Settings page's name, address and one plain line, in the list's order. */
export const SETTINGS_PAGES: { page: SettingsPage; href: string; label: string; line: string }[] = [
  { page: 'signin', href: '/settings/sign-in', label: 'Sign-in', line: 'Who must use two-step verification, and signing in with Google.' },
  { page: 'it', href: '/settings/it', label: 'IT work', line: 'When IT tasks are due, and who covers when IT is away.' },
  { page: 'help', href: '/settings/help', label: 'Help requests', line: 'How staff ask IT for help on Telegram, and how fast IT answers.' },
  { page: 'claude', href: '/settings/claude', label: 'Claude', line: 'What Claude reads for claims, IT help and Co-driver, and each monthly limit.' },
  { page: 'google', href: '/settings/google', label: 'Google Workspace', line: 'The company’s and each MC’s Google account: checks, sign-in and one-click actions.' },
  { page: 'ringcentral', href: '/settings/ringcentral', label: 'RingCentral', line: 'Read-only connections to RingCentral accounts, each MC’s own.' },
];

/** Things that stop a setting from working, broken first, each with the button that fixes it. Nothing shows when all is well. */
export function NeedsYou({ needs }: { needs: Need[] }) {
  if (!needs.length) return null;
  return <Card>
    <CardHeader title="Needs you" description="Things that stop a setting from working. They go away once fixed." />
    <ul className="mt-3 border-t border-border">{needs.map(need => <li key={need.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3 last:border-b-0 sm:px-5">
      {need.tone === 'danger' ? <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-danger" /> : <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-warning" />}
      <div className="min-w-0 flex-1 basis-60"><p className="text-sm font-medium">{need.title}</p><p className="text-sm text-muted-foreground">{need.text}</p></div>
      <Button asChild size="sm" variant="outline" className="max-sm:ml-8 max-sm:min-h-10"><Link href={need.href} aria-label={need.actionLabel}>{need.action}</Link></Button>
    </li>)}</ul>
  </Card>;
}

/** One row per Settings page with its state. On a phone this is Settings' home, since the list is hidden there. */
export function SettingsAreas({ areas, marks }: { areas: Partial<Record<SettingsPage, AreaState>>; marks: Partial<Record<SettingsPage, 'warning' | 'danger'>> }) {
  const shown = SETTINGS_PAGES.filter(item => areas[item.page]);
  return <Card>
    <CardHeader title="Everything in Settings" />
    <ul className="mt-3 border-t border-border">{shown.map(item => <li key={item.page} className="border-b border-border last:border-b-0">
      <Link href={item.href} className="flex items-center gap-4 px-4 py-4 hover:bg-accent focus-visible:bg-accent sm:px-5">
        <div className="min-w-0 flex-1"><p className="flex items-center gap-2 text-sm font-semibold">{item.label}{marks[item.page] && <NeedMark tone={marks[item.page]!} />}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{item.line}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 md:hidden">{areas[item.page]!.states.map(state => <Badge key={state.label} label={state.label} tone={state.tone} />)}</div></div>
        <div className="hidden shrink-0 flex-wrap justify-end gap-1.5 md:flex lg:max-w-md">{areas[item.page]!.states.map(state => <Badge key={state.label} label={state.label} tone={state.tone} />)}</div>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link></li>)}</ul>
  </Card>;
}

/** The Admin pages Settings used to link to; the sidebar has them, and this line keeps them one click away. */
export function ElsewhereInAdmin({ has }: { has: (key: string) => boolean }) {
  const links = [['telegram', '/telegram', 'Telegram groups and alerts'], ['staffsecurity', '/staff-security', 'Security (each person’s two-step, Google link and devices)'],
    ['systemhealth', '/system-health', 'System health'], ['retention', '/retention', 'Keeping records'], ['it', '/it/guides', 'IT guides']].filter(([key]) => has(key));
  if (!links.length) return null;
  return <p className="text-sm text-muted-foreground">Elsewhere in Admin: {links.map(([key, href, label], index) => <span key={key}>{index ? ', ' : ''}
    <Link href={href} className="text-foreground underline underline-offset-4">{label}</Link></span>)}.</p>;
}
