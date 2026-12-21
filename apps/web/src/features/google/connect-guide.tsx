'use client';
import { Fragment, useState, type ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { Badge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { GUIDE_INTRO, WHERE, guideSteps } from './connect-guide-steps';
export { GUIDE_INTRO, guideStepFor } from './connect-guide-steps';

/**
 * Section 79 (approved Dec 16, 2026; McGoogleGuideScreen, McGoogleGuideAllOpenScreen, McGoogleGuidePhoneScreen): how to connect
 * an MC's Google account, as nine ordered steps (eight before section 83 slice 2) with where each happens, one line, and "How to do it" with the exact clicks.
 * Fixed text: nothing is kept, and only the redirect addresses come from the API. Step 1 of the Add dialog shows it, and the
 * "How to connect" link opens it on its own (also on a phone, where adding waits for a computer).
 */
/** `code` and **bold** in the guide's fixed text; a line starting with ~ is a note. */
function Rich({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).filter(Boolean).map((part, index) => part.startsWith('`') ? <code key={index} className="break-all text-xs">{part.slice(1, -1)}</code>
    : part.startsWith('**') ? <b key={index} className="font-semibold">{part.slice(2, -2)}</b> : <Fragment key={index}>{part}</Fragment>)}</>;
}

/** The nine steps as an ordered list, every "How to do it" closed. */
export function ConnectGuide({ mcName, domain, redirectUris }: { mcName?: string; domain?: string; redirectUris?: string[] }) {
  return <ol role="list" className="m-0 list-none rounded-md border border-border p-0" aria-label={`Steps to connect ${mcName ? `${mcName}’s` : 'an MC’s'} Google account`}>
    {guideSteps(mcName, domain).map((step, index) => <li key={index} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2 border-t border-border p-3 first:border-t-0 sm:grid-cols-[1.75rem_minmax(0,1fr)] sm:gap-3 sm:p-4">
      <span className={cn('relative grid size-6 place-items-center rounded-full text-sm font-semibold sm:size-7', step.where === 'here' ? 'bg-primary text-primary-foreground' : 'bg-muted')}><span className="sr-only">Step </span>{index + 1}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{step.title}</h3><Badge label={WHERE[step.where][0]} tone={WHERE[step.where][1]}/>{step.optional && <Badge label="Optional"/>}</div>
        <p className="mb-2 mt-1 text-sm text-muted-foreground"><Rich text={step.line}/></p>
        <Disclosure title="How to do it">
          <ol className="grid list-decimal gap-2 pl-5 text-sm">
            {step.clicks.filter(click => !click.startsWith('~')).map((click, line) => <li key={line}><Rich text={click}/></li>)}
          </ol>
          {step.clicks.filter(click => click.startsWith('~')).map((note, line) => <p key={line} className="mt-2 text-sm text-muted-foreground"><Rich text={note.slice(1)}/></p>)}
          {step.copies && !!redirectUris?.length && <div className="relative mt-3 space-y-1 text-sm">
            {redirectUris.map(uri => <div key={uri} className="flex flex-wrap items-center gap-2"><code className="break-all text-xs">{uri}</code><CopyButton text={uri} label="Copy address" size="sm"/></div>)}
          </div>}
        </Disclosure>
      </div>
    </li>)}
  </ol>;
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

