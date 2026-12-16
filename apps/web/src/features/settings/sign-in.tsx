'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/alert';
import { Select } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { PartCodeDialog, signInNeeds } from '@/features/google/connections';
import type { GoogleConnection, GoogleConnections, GoogleSettings } from '@/features/google/types';
import { UnsavedMark, useSettingsPart } from './save-bar';

const POLICIES = [{ value: 'ADMINS', label: 'Administrators only' }, { value: 'ALL_STAFF', label: 'All staff' }];

/** Settings › Sign-in (section 78): who must use two-step verification, saved with the page. Each person's reset is on Security › People. */
export function TwoStepCard({ policy, security }: { policy: string; security: boolean }) {
  const [value, setValue] = useState(policy);
  useSettingsPart({ label: 'Two-step verification', order: 10, changes: value !== policy ? 1 : 0, discard: () => setValue(policy),
    save: () => mutate('settings/security', 'PATCH', { mfaRequiredFor: value }).then(() => undefined) });
  return <Card>
    <CardHeader title={<>Two-step verification<UnsavedMark show={value !== policy} /></>} description="A code from an app or an email, after the password. Administrators always need it; everyone else can turn it on in Account security." />
    <CardBody className="space-y-3">
      <Select id="two-step-policy" label="Required for" width="md" options={POLICIES} value={value} onChange={event => setValue(event.currentTarget.value)}
        hint={value === 'ALL_STAFF' && policy !== 'ALL_STAFF' ? 'Anyone who hasn’t set it up is stopped at their next click until they do.' : undefined} />
      {security && <p className="text-sm text-muted-foreground">To reset someone’s two-step verification or unlink their Google, use <Link href="/staff-security" className="text-foreground underline underline-offset-4">Security › People</Link>.</p>}
    </CardBody>
  </Card>;
}

/**
 * Sign in with Google for every Google account in one place (section 78). The main company's switch is part of the page's form
 * (it saves the main Google settings, sending the others as they are); an MC's asks for an authenticator code and applies at
 * once, as on its own page before. Turning an MC's off also applies at once, so it waits while the page has unsaved changes.
 */
export function GoogleSignInCard({ main, connections }: { main: GoogleSettings | null; connections: GoogleConnections | null }) {
  const router = useRouter(), toast = useToast();
  const signIn = main?.signIn;
  const [on, setOn] = useState(signIn?.on ?? false);
  const [asking, setAsking] = useState<GoogleConnection | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const changes = signIn && on !== signIn.on ? 1 : 0;
  const { pageDirty } = useSettingsPart({ label: 'Sign in with Google', order: 20, changes, discard: () => setOn(signIn?.on ?? false),
    save: async () => {
      if (!main) return;
      await mutate('google/settings', 'PATCH', { version: main.version, checksOn: main.checksOn, dispatchGroup: main.dispatchGroup, signInOn: on,
        ...(main.actions ? { actionsOn: main.actions.on, licensesConfirmed: !!main.actions.licensesConfirmedAt, forwardingOffConfirmed: !!main.actions.forwardingOffConfirmedAt } : {}) });
    } });
  const mcs = (connections?.connections ?? []).filter(connection => connection.state !== 'REMOVED' && connection.signIn);
  if (!signIn && !mcs.length) return null;
  async function turnOff(connection: GoogleConnection) {
    setBusy(true); setError('');
    try { await mutate(`google/connections/${connection.id}/settings`, 'POST', { version: connection.version, checksOn: connection.parts.checks, signInOn: false }); toast({ title: `Sign in with Google off for ${connection.mc.name}` }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'That didn’t save. Try again.')); router.refresh(); }
    finally { setBusy(false); }
  }
  const row = (key: string, title: string, text: string, state: React.ReactNode, end: React.ReactNode) => <div key={key} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
    <div className="min-w-0 flex-1 basis-72"><p className="flex flex-wrap items-center gap-2 text-sm font-medium">{title}{state}</p><p className="text-sm text-muted-foreground">{text}</p></div>{end}</div>;
  return <Card>
    <CardHeader title={<>Sign in with Google<UnsavedMark show={changes > 0} /></>} description="Staff who linked their company Google account can sign in with it. Two-step verification still applies. One row per Google account." />
    <CardBody className="space-y-1">
      {signIn && main && (signIn.configured || signIn.on
        ? <Switch id="google-sign-in-main" label={`Main company${main.domain ? ` · ${main.domain}` : ''}`} checked={on}
          description={`${signIn.linked} ${signIn.linked === 1 ? 'person has' : 'people have'} linked Google. Saved with the page.`} onCheckedChange={setOn} />
        : row('main', `Main company${main.domain ? ` · ${main.domain}` : ''}`, 'Not set up: the sign-in client goes in the server’s settings (Google Workspace › Main company › Technical details).', <Badge label="Not set up" tone="neutral" />, null))}
      {mcs.map(connection => {
        const need = signInNeeds(connection);
        const isOn = connection.parts.signIn;
        const linked = connection.signIn?.linked ?? 0;
        return row(connection.id, `${connection.mc.name} · ${connection.domain}`,
          isOn ? `${linked ? `${linked} linked.` : 'Nobody has linked Google yet.'} Turning on or off applies at once; turning on asks for your authenticator code.${pageDirty ? ' Save or discard your changes first.' : ''}`
            : need ?? 'Turning on asks for your authenticator code and applies at once.',
          <Badge label={isOn ? 'On' : 'Off'} tone={isOn ? 'success' : 'neutral'} />,
          <Button size="sm" variant="outline" disabled={busy || pageDirty || (!isOn && !!need)} onClick={() => isOn ? void turnOff(connection) : setAsking(connection)}>{isOn ? 'Turn off' : 'Turn on…'}</Button>);
      })}
      <Notice message={error} error />
    </CardBody>
    {asking && <PartCodeDialog part="signIn" connection={asking} onClose={() => setAsking(null)} onSaved={() => { const name = asking.mc.name; setAsking(null); toast({ title: `Sign in with Google on for ${name}` }); router.refresh(); }} />}
  </Card>;
}
