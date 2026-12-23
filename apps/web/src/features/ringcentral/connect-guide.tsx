'use client';
import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { GuideSteps } from '@/features/settings/guide-steps';
import { possessive } from './connection-words';
import { GUIDE_INTRO, WHERE, guideSteps } from './connect-guide-steps';

/** Section 89 (RcMcGuideScreen, RcMcGuidePhoneScreen): the six steps in an MC's own RingCentral, every "How to do it" closed. */
export function RcConnectGuide({ mcName, staging }: { mcName?: string; staging?: boolean }) {
  return <div className="space-y-4"><p className="text-sm text-muted-foreground">{GUIDE_INTRO}</p>
    <GuideSteps steps={guideSteps(mcName, staging)} where={WHERE} label={`Steps to connect ${mcName ? possessive(mcName) : 'an MC’s'} RingCentral account`}/></div>;
}
/** The guide on its own, with Close only. */
export function RcConnectGuideLink({ mcName, staging }: { mcName?: string; staging?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="link" className="h-auto p-0" onClick={() => setOpen(true)}><BookOpen aria-hidden="true" className="size-4"/>How to connect an MC’s RingCentral account</Button>
    {open && <Dialog open size="lg" onClose={() => setOpen(false)} protectChanges={false} closeLabel="Close" focusTitle title="How to connect an MC’s RingCentral account" description="Read it here while you click in RingCentral."><RcConnectGuide mcName={mcName} staging={staging}/></Dialog>}
  </>;
}
