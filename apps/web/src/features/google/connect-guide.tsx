'use client';
import { useState, type ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { GuideSteps } from '@/features/settings/guide-steps';
import { GUIDE_INTRO, WHERE, guideSteps } from './connect-guide-steps';
export { GUIDE_INTRO, guideStepFor } from './connect-guide-steps';

/**
 * Section 79 (approved Dec 16, 2026; McGoogleGuideScreen, McGoogleGuideAllOpenScreen, McGoogleGuidePhoneScreen): how to connect
 * an MC's Google account, as nine ordered steps (eight before section 83 slice 2) with where each happens, one line, and "How to do it" with the exact clicks.
 * Fixed text: nothing is kept, and only the redirect addresses come from the API. Step 1 of the Add dialog shows it, and the
 * "How to connect" link opens it on its own (also on a phone, where adding waits for a computer).
 */
/** The nine steps as an ordered list, every "How to do it" closed. */
export function ConnectGuide({ mcName, domain, redirectUris }: { mcName?: string; domain?: string; redirectUris?: string[] }) {
  return <GuideSteps steps={guideSteps(mcName, domain)} where={WHERE} label={`Steps to connect ${mcName ? `${mcName}’s` : 'an MC’s'} Google account`}
    extra={step => step.copies && !!redirectUris?.length && <div className="relative mt-3 space-y-1 text-sm">
      {redirectUris.map(uri => <div key={uri} className="flex flex-wrap items-center gap-2"><code className="break-all text-xs">{uri}</code><CopyButton text={uri} label="Copy address" size="sm"/></div>)}
    </div>}/>;
}

/** "How to connect an MC's Google account": the guide on its own, at every width (decision 1), with Close only. */
export function ConnectGuideLink({ redirectUris, children, icon = true }: { redirectUris?: string[]; children?: ReactNode; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="link" className="h-auto p-0" onClick={() => setOpen(true)}>{icon && <BookOpen aria-hidden="true" className="size-4"/>}{children ?? 'How to connect an MC’s Google account'}</Button>
    {open && <Dialog open size="lg" onClose={() => setOpen(false)} protectChanges={false} closeLabel="Close" title="How to connect an MC’s Google account"
      description="Read it here while you click in Google. Adding the key is on a computer: it needs the key file.">
      <div className="space-y-4"><p className="text-sm text-muted-foreground">{GUIDE_INTRO}</p><ConnectGuide redirectUris={redirectUris}/></div>
    </Dialog>}
  </>;
}

