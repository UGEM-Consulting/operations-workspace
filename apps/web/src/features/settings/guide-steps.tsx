import { Fragment, type ReactNode } from 'react';
import { Disclosure } from '@/components/ui/disclosure';
import { Badge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';

/**
 * An ordered "how to connect" guide (section 79's, shared with section 89): each step's title, where it happens, one line, and
 * How to do it with the exact clicks. Fixed text, kept nowhere. A step at 'here' is done in the workspace.
 */
export interface GuideStep { title: string; where: string; optional?: boolean; line: string; clicks: string[] }

/** `code` and **bold** in the guide's fixed text; a line starting with ~ is a note. */
function Rich({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).filter(Boolean).map((part, index) => part.startsWith('`') ? <code key={index} className="break-all text-xs">{part.slice(1, -1)}</code>
    : part.startsWith('**') ? <b key={index} className="font-semibold">{part.slice(2, -2)}</b> : <Fragment key={index}>{part}</Fragment>)}</>;
}

/** The steps as an ordered list, every "How to do it" closed. extra: anything more a step's clicks end with. */
export function GuideSteps<S extends GuideStep>({ steps, where, label, extra }: { steps: S[]; where: Record<S['where'], [string, 'info' | 'neutral']>; label: string; extra?: (step: S) => ReactNode }) {
  return <ol role="list" className="m-0 list-none rounded-md border border-border p-0" aria-label={label}>
    {steps.map((step, index) => { const [place, tone] = where[step.where as S['where']]; return <li key={index} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2 border-t border-border p-3 first:border-t-0 sm:grid-cols-[1.75rem_minmax(0,1fr)] sm:gap-3 sm:p-4">
      <span className={cn('relative grid size-6 place-items-center rounded-full text-sm font-semibold sm:size-7', step.where === 'here' ? 'bg-primary text-primary-foreground' : 'bg-muted')}><span className="sr-only">Step </span>{index + 1}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{step.title}</h3><Badge label={place} tone={tone}/>{step.optional && <Badge label="Optional"/>}</div>
        <p className="mb-2 mt-1 text-sm text-muted-foreground"><Rich text={step.line}/></p>
        <Disclosure title="How to do it">
          <ol className="grid list-decimal gap-2 pl-5 text-sm">
            {step.clicks.filter(click => !click.startsWith('~')).map((click, line) => <li key={line}><Rich text={click}/></li>)}
          </ol>
          {step.clicks.filter(click => click.startsWith('~')).map((note, line) => <p key={line} className="mt-2 text-sm text-muted-foreground"><Rich text={note.slice(1)}/></p>)}
          {extra?.(step)}
        </Disclosure>
      </div>
    </li>; })}
  </ol>;
}
