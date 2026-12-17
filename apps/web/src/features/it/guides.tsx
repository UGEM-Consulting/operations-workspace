'use client';
// Section 68 part 3 (AiGuidesSettingsScreen, AiGuideScreen), built as section 76 slice 1: how to do each IT checklist step. Claude may
// draft one from the step's words and the manager's choice only; a guide shows on checklists only once someone marked it checked.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { PageCrumb } from '@/components/shell-context';
import { PageHeader } from '@/components/workspace-ui';
import type { ItGuides } from '@/lib/api-schemas';
import { errorMessage, mutate } from '@/lib/client-api';

type Step = ItGuides['items'][number] | NonNullable<ItGuides['help']>[number];
const GUIDE_MAX = 4000;
const CHECKLIST_WORDS = { SETUP: 'Setup', REMOVAL: 'Removal', HELP: 'Help requests' } as const;
/** A mark left from a Co-driver answer ([the person], [name 2]): replaced before the guide is checked (section 81 slice 2). */
export const GUIDE_MARK = /\[(?:name|the person|group|email|code|number)(?: \d+)?\]/i;
const stepName = (step: Step) => `${step.label} · ${CHECKLIST_WORDS[step.checklist]}`;

function GuideState({ step }: { step: Step }) {
  if (!step.guide) return <Badge label="No guide" tone="neutral" />;
  if (step.guide.checked) return <Badge label={`Checked${step.guide.checkedByName ? ` · ${step.guide.checkedByName}` : ''}`} tone="success" />;
  const mark = step.guide.body.match(GUIDE_MARK) ? ' · a mark to replace' : '';
  // A kind's guide is never drafted: kept with fromClaude, it came from a Co-driver answer.
  return <Badge label={step.guide.fromClaude ? `${step.checklist === 'HELP' ? 'From the Co-driver' : 'Drafted by Claude'} · not checked${mark}` : `Not checked${mark}`} tone="warning" />;
}

/** IT tasks › IT guides: every step, its state, and one dialog to write, draft, check or remove a guide. */
export function ItGuidesView({ data, tab }: { data: ItGuides; tab?: string }) {
  const [open, setOpen] = useState<Step | null>(null);
  const checked = data.items.filter(step => step.guide?.checked).length, help = data.help ?? [], helpChecked = help.filter(step => step.guide?.checked).length;
  const table = (rows: Step[], caption: string, first: string) => <Table<Step> caption={caption} className="mt-3 border-t border-border" rows={rows} rowKey={step => `${step.checklist}:${step.stepKey}:${step.choice}`} columns={[
    { key: 'step', label: first, primary: true, cell: step => <span className="font-medium">{step.checklist === 'HELP' ? step.label : stepName(step)}</span> },
    ...(rows.some(step => step.checklist !== 'HELP') ? [{ key: 'for', label: 'For', cell: (step: Step) => step.choiceLabel ?? 'Every one', muted: true, hideBelow: 'md' as const }] : []),
    { key: 'state', label: 'State', cell: step => <GuideState step={step} /> },
    { key: 'open', label: 'Actions', srOnly: true, action: true, align: 'right', cell: step => <Button size="sm" variant="outline" onClick={() => setOpen(step)}>
      {!data.canEdit ? 'Read' : step.guide ? (step.guide.checked ? 'Edit' : 'Review') : 'Write'}<span className="sr-only">: {stepName(step)}{step.choiceLabel ? `, ${step.choiceLabel}` : ''}</span></Button> },
  ]} />;
  const steps = <Card>
    <CardHeader title="Checklist steps" description={`${checked} of ${data.items.length} steps have a checked guide.`} />
    {table(data.items, 'IT guides', 'Step')}
  </Card>;
  return <div className="space-y-6">
    <PageCrumb label="IT guides" />
    <PageHeader title="IT guides" description={data.help ? 'How IT does each checklist step and each kind of help request. Only checked guides show on checklists and are read by Co-driver.' : 'How to do each checklist step in Google Admin, RingCentral and the load boards. Only checked guides show on checklists.'} />
    {!data.canEdit && <Alert tone="info" title="Read only"><p>IT and administrators write and check guides.</p></Alert>}
    {/* Section 81 slice 2: a tab for each kind of help request beside the checklist steps (an older API sends none: steps only). */}
    {data.help ? <Tabs label="Guides" onValueChange={value => window.history.replaceState(null, '', value === 'help' ? '?tab=help' : window.location.pathname)} defaultValue={tab === 'help' ? 'help' : 'steps'} items={[{ key: 'steps', label: `Checklist steps · ${checked} of ${data.items.length}` }, { key: 'help', label: `Help requests · ${helpChecked} of ${help.length}` }]}
      panels={{ steps, help: <Card>
        <CardHeader title="Help requests" description={`${helpChecked} of ${help.length} kinds have a checked guide. On a ticket, Co-driver reads the checked guide for its kind first.`} />
        {table(help, 'Help request guides', 'Kind of request')}
      </Card> }} /> : steps}
    <Alert tone="info" title="Checked before it shows"><p>A guide stays Not checked until someone reads it, changes what our setup needs, and presses Mark as checked. Changing a checked guide makes it Not checked again. Claude doesn’t know how our Google Admin or RingCentral are set up, and a wrong step there can lose an account.</p></Alert>
    {open && <GuideDialog key={`${open.checklist}:${open.stepKey}:${open.choice}`} step={open} canEdit={data.canEdit} draftOn={data.draftOn} onClose={() => setOpen(null)} />}
  </div>;
}

function GuideDialog({ step, canEdit, draftOn, onClose }: { step: Step; canEdit: boolean; draftOn: boolean; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const saved = step.guide?.body ?? '';
  const [body, setBody] = useState(saved), [fromClaude, setFromClaude] = useState(step.guide?.fromClaude ?? false);
  const [sent, setSent] = useState<string | null>(null), [pending, setPending] = useState<'save' | 'check' | 'draft' | null>(null), [error, setError] = useState('');
  const changed = body.trim() !== saved.trim(), mark = body.match(GUIDE_MARK)?.[0];
  const ids = { checklist: step.checklist, stepKey: step.stepKey, choice: step.choice };
  async function draft() {
    setPending('draft'); setError('');
    try {
      const answer = await mutate<{ text: string; sent: string; shortened: boolean }>('it/guides/draft', 'POST', ids);
      setBody(answer.text); setFromClaude(true); setSent(answer.sent);
      if (answer.shortened) setError(`Claude’s draft was longer than ${GUIDE_MAX.toLocaleString('en-US')} characters and was cut. Shorten it before saving.`);
    } catch (failure) { setError(errorMessage(failure, 'Claude couldn’t draft this guide. Try again, or write it yourself.')); }
    finally { setPending(null); }
  }
  async function save() {
    setPending('save'); setError('');
    try {
      await mutate('it/guides', 'PATCH', { ...ids, version: step.guide?.version, body: body.trim(), fromClaude: fromClaude && !!body.trim() });
      toast({ title: body.trim() ? 'Guide saved, not checked yet' : 'Guide removed' }); router.refresh(); onClose();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the guide.')); }
    finally { setPending(null); }
  }
  async function check() {
    if (!step.guide) return;
    setPending('check'); setError('');
    try { await mutate('it/guides/check', 'POST', { ...ids, version: step.guide.version }); toast({ title: step.checklist === 'HELP' ? 'Guide checked: Co-driver reads it on requests of this kind now' : 'Guide checked: it shows on checklists now' }); router.refresh(); onClose(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to mark the guide as checked.')); }
    finally { setPending(null); }
  }
  const title = stepName(step) + (step.choiceLabel ? ` · ${step.choiceLabel}` : '');
  if (!canEdit) return <Dialog open onClose={onClose} title={title} description={step.description} closeLabel="Close" protectChanges={false}>
    {step.guide ? <GuideBody body={step.guide.body} /> : <p className="text-sm text-muted-foreground">No guide yet.</p>}
  </Dialog>;
  // Mark as checked is offered for the guide as saved: changes are saved first, and a saved guide is never checked by saving.
  const canCheck = !!step.guide && !step.guide.checked && !changed && !mark;
  return <Dialog open onClose={onClose} size="lg" title={title} description={step.description} busy={!!pending} protectChanges={changed}
    actions={<>
      {canCheck && <Button type="button" variant="outline" disabled={!!pending} onClick={() => void check()}>{pending === 'check' ? 'Checking…' : 'Mark as checked'}</Button>}
      <Button type="button" disabled={!!pending || !changed} onClick={() => void save()}>{pending === 'save' ? 'Saving…' : body.trim() || !step.guide ? 'Save' : 'Remove guide'}</Button>
    </>}>
    <div className="space-y-4">
      {step.guide && <p className="text-sm text-muted-foreground">{step.guide.checked ? <>Checked by {step.guide.checkedByName ?? 'someone who left'}{step.guide.checkedAt ? <> on <LocalTime iso={step.guide.checkedAt} format="date" /></> : null}. Saving a change makes it Not checked until someone checks it again.</>
        : <>{step.guide.fromClaude ? 'Drafted by Claude, not checked yet.' : 'Not checked yet.'} Last saved by {step.guide.updatedByName ?? 'someone who left'} on <LocalTime iso={step.guide.updatedAt} format="date" />.</>}</p>}
      <Textarea label="How to do it" rows={10} maxLength={GUIDE_MAX} value={body} onChange={event => setBody(event.target.value)}
        hint="One step per line, as you would do it. Never write passwords or codes here. Leave it empty and save to remove the guide." />
      {mark && <Alert tone="warning" title={`Replace ${mark} before it is checked`}><p>This came from a Co-driver answer, which hides names. Write the step as it applies to anyone (for example “the person”), save, then mark it as checked.</p></Alert>}
      {draftOn && step.checklist !== 'HELP' ? <div className="space-y-2">
        <Button type="button" variant="outline" disabled={!!pending} onClick={() => void draft()}><CoDriverIcon />{pending === 'draft' ? 'Drafting…' : body.trim() ? 'Draft again with Claude' : 'Draft with Claude'}</Button>
        <p className="text-sm text-muted-foreground">Claude reads only this step’s words{step.choiceLabel ? ' and the manager’s choice' : ''}, never anything about a person. The draft replaces what’s in the box; nothing is saved until you save.</p>
        {sent && <Disclosure title="What Claude read"><pre className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-sm leading-6">{sent}</pre></Disclosure>}
      </div> : null}
      <Notice message={error} error /><PendingHint pending={!!pending} />
    </div>
  </Dialog>;
}

/** A guide's lines, as written: numbered lines stay a list to read. */
function GuideBody({ body }: { body: string }) {
  return <div className="whitespace-pre-line text-sm leading-6">{body}</div>;
}

/** On a checklist step (AiGuideScreen): the checked guide for the manager's choice, folded so the step stays short. */
export function TaskGuide({ guide }: { guide?: { body: string; checkedAt: string; checkedByName: string | null } | null }) {
  if (!guide) return null;
  return <div className="mt-1 w-full"><Disclosure title="How to do it" summary={`Checked${guide.checkedByName ? ` by ${guide.checkedByName}` : ''}`}>
    <div className="rounded-md border border-border bg-muted/40 p-3"><GuideBody body={guide.body} /></div>
  </Disclosure></div>;
}
