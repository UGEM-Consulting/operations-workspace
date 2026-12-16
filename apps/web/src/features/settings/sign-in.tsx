'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/alert';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { PartCodeDialog, signInNeeds } from '@/features/google/connections';
import type { GoogleConnection, GoogleConnections, GoogleSettings } from '@/features/google/types';
import { UnsavedMark, useSettingsPart } from './save-bar';
import { DangerRow, DangerZone } from './danger-zone';

/** Settings › Sign-in (section 78): who must use two-step verification, as a statement; changing it is in the Danger zone. */
export function TwoStepCard({ policy, security }: { policy: string; security: boolean }) {
  return <Card>
    <CardHeader title="Two-step verification" description="A code from an app or an email, after the password." />
    <CardBody className="space-y-3">
      <DescriptionList layout="rows" items={[{ label: 'Administrators', value: 'Always required' },
        { label: 'Everyone else', value: policy === 'ALL_STAFF' ? 'Required (Danger zone, below)' : 'Their own choice, in Account security' }]} />
      {security && <p className="text-sm text-muted-foreground">To reset someone’s two-step verification or unlink their Google, use <Link href="/staff-security" className="text-foreground underline underline-offset-4">Security › People</Link>.</p>}
    </CardBody>
  </Card>;
}

/** The Danger zone of Sign-in: requiring two-step verification for all staff, or going back to administrators only. Applies at once. */
export function SignInDangerZone({ policy }: { policy: string }) {
  const router = useRouter(), toast = useToast();
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const all = policy === 'ALL_STAFF';
  async function change() {
    setBusy(true); setError('');
    try {
      await mutate('settings/security', 'PATCH', { mfaRequiredFor: all ? 'ADMINS' : 'ALL_STAFF' });
      toast({ title: all ? 'Two-step verification is required for administrators only' : 'Two-step verification is required for all staff',
        description: all ? 'Everyone else can still turn it on in Account security.' : 'Anyone who hasn’t set it up is asked to at their next click.' });
      setAsking(false); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'That didn’t save. Try again.')); }
    finally { setBusy(false); }
  }
  return <DangerZone description="These change how everyone signs in. Each asks first and takes effect at once.">
    <DangerRow id="danger-two-step" title="Require two-step verification for all staff" state={<Badge label={all ? 'On' : 'Off'} tone={all ? 'success' : 'neutral'} />}
      text={all ? 'Everyone must use it. Turning this off leaves it required for administrators only; nobody loses what they set up.' : 'Anyone who hasn’t set it up is stopped at their next click until they do. Today only administrators must.'}
      shared={false} action={all ? 'Back to administrators only…' : 'Require for all staff…'} onAction={() => { setAsking(true); setError(''); }} />
    {asking && <Dialog open size="sm" tone={all ? undefined : 'danger'} onClose={() => setAsking(false)} busy={busy} protectChanges={false}
      title={all ? 'Require two-step verification for administrators only?' : 'Require two-step verification for all staff?'}
      description="Takes effect at once, for every staff account."
      actions={<Button variant={all ? 'default' : 'destructive'} disabled={busy} onClick={() => void change()}>{busy ? 'Saving…' : all ? 'Administrators only' : 'Require for all staff'}</Button>}>
      <div className="space-y-3 text-sm"><p>{all ? 'Staff who use it keep it; those who don’t aren’t asked any more. Administrators always need it.' : 'Anyone without it is stopped at their next click and asked to set it up before they can go on.'}</p>
        <p className="text-muted-foreground">You can change this back from the same place.</p><Notice message={error} error /></div>
    </Dialog>}
  </DangerZone>;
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
  return <Card id="google-sign-in">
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
