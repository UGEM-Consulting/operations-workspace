'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/components/shell-context';

// A team lead's sign-in names it so, and labels the email as the company email they sign in with.
// Section 92, both given by phone or in person and with what was done (done): secured, after Secure account, with the Google step
// first; twoStep, after Reset two-step verification.
export interface ReadyPassword { kind: 'created' | 'reset' | 'secured' | 'twoStep'; done?: string; name: string; firstName: string; email: string; password: string; title?: string; emailLabel?: string }
const WARNING = 'Leave without copying this password? It can’t be shown again.';

function CopyRow({ label, value, onCopied }: { label: string; value: string; onCopied?: () => void }) {
  return <div><p className="mb-1 text-sm font-medium">{label}</p><div className="flex flex-wrap items-center gap-2 max-sm:[&_button]:min-h-10"><p className="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 font-mono text-[13px]">{value}</p><CopyButton text={value} label="Copy" about={label.toLowerCase()} size="sm" onCopied={onCopied} /></div></div>;
}
/**
 * A generated staff password, shown once and held only here. Until it is copied, closing, reloading or leaving the page asks first
 * (shell links never fire beforeunload, so the shell asks the leave guard), like an uncopied invitation link.
 */
export function PasswordReadyDialog({ ready, onClose }: { ready: ReadyPassword; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  useUnsavedChanges(!copied, WARNING);
  const close = () => { if (copied || window.confirm(WARNING)) onClose(); };
  const label = ready.kind === 'created' ? 'First password' : 'New password';
  const signIn = `${window.location.origin}/login`, secured = ready.kind === 'secured', twoStep = ready.kind === 'twoStep', byHand = secured || twoStep;
  return <Dialog open onClose={close} protectChanges={false} closeLabel="Close" title={ready.title ?? (secured ? `${ready.name}’s account is secured` : twoStep ? `${ready.name}’s two-step verification is reset` : ready.kind === 'created' ? `Account created for ${ready.name}` : `New password for ${ready.name}`)}
    description={secured ? `One more step, then give ${ready.firstName} the new password.` : twoStep ? `Give ${ready.firstName} the new password by phone or in person.` : `Copy these and send them to ${ready.firstName}.`}
    actions={<Button type="button" onClick={byHand ? onClose : close}>{byHand ? `I’ve given it to ${ready.firstName}` : 'I’ve copied it'}</Button>}>
    <div className="space-y-3">
      {secured && <div className="space-y-2 rounded-md bg-muted p-4 text-sm"><h3 className="font-semibold">Next</h3><ol className="list-decimal space-y-1 pl-5">
        <li>Reset {ready.firstName}’s Google password in Google Admin, in case their email is taken too.</li>
        <li>Give {ready.firstName} the password below by phone or in person.</li></ol></div>}
      <CopyRow label="Sign-in page" value={signIn} />
      <CopyRow label={ready.emailLabel ?? 'Email'} value={ready.email} />
      <CopyRow label={label} value={ready.password} onCopied={() => setCopied(true)} />
      {!byHand && <CopyButton text={`Sign-in page: ${signIn}\n${ready.emailLabel ?? 'Email'}: ${ready.email}\n${label}: ${ready.password}`} label="Copy all three" onCopied={() => setCopied(true)} />}
      <Alert tone="warning" title="You won’t see this password again"><p>{secured ? 'Don’t send it to their email or Telegram: those may be taken too. They choose their own password when they sign in.' : twoStep ? 'Don’t send it to their email or Telegram. They choose their own password when they sign in.' : 'Send it to them privately, not in a group chat. They choose their own password when they first sign in.'}</p></Alert>
      {ready.done && <p className="text-xs leading-5 text-muted-foreground">{ready.done}</p>}
    </div>
  </Dialog>;
}
