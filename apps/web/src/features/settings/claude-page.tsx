'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Disclosure } from '@/components/ui/disclosure';
import { Checkbox, Input, RadioGroup } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { mutate } from '@/lib/client-api';
import type { HelpSettings } from '@/lib/api-schemas';
import type { ClaimsCoDriverSettings, ClaudeSettings, CoDriverSettings, ItAdminSettings, StaffCoDriverSettings, TranslateSettings } from '@/features/insurance/types';
import { TryMessageCard, WhatIsSent } from '@/features/insurance/claude';
import { UnsavedMark, useSettingsPart } from './save-bar';

/** A whole number from 0 to max, as typed in a limit box. */
const wholeUpTo = (value: string, max: number) => /^\d+$/.test(value.trim()) && Number(value) <= max;
const dollars = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value: number) => value.toLocaleString('en-US');
/** About what one sorting or one group-chat check costs; the API sends no price for the help uses. */
const HELP_COST = 0.005;

/** One use of Claude: its switch (or its state, when it's switched elsewhere), this month and the cost, and what is sent. */
function UseRow({ control, month, cost, sent, children }: { control: ReactNode; month: [string, string]; cost: [string, string]; sent?: ReactNode; children?: ReactNode }) {
  return <li className="grid gap-x-4 gap-y-2 border-t border-border px-4 py-4 first:border-t-0 sm:px-5 md:grid-cols-[minmax(0,1fr)_7rem_8rem]">
    <div className="min-w-0 space-y-3">{control}{children}</div>
    <p className="text-sm text-muted-foreground md:text-right"><span className="block font-medium text-foreground tabular-nums">{month[0]}</span>{month[1]}</p>
    <p className="text-sm text-muted-foreground md:text-right"><span className="block font-medium text-foreground tabular-nums">{cost[0]}</span>{cost[1]}</p>
    {sent && <div className="md:col-span-3"><Disclosure title="What is sent to Anthropic"><div className="pt-2">{sent}</div></Disclosure></div>}
  </li>;
}
const SentList = ({ items }: { items: string[] }) => <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{items.map(item => <li key={item}>{item}</li>)}</ul>;
function GroupCard({ title, description, children, foot }: { title: ReactNode; description: string; children: ReactNode; foot?: ReactNode }) {
  return <Card>
    <CardHeader title={title} description={description} />
    <ul className="mt-3 border-t border-border">{children}</ul>
    {foot && <div className="space-y-3 border-t border-border bg-muted/40 px-4 py-4 sm:px-5">{foot}</div>}
  </Card>;
}
function Limit({ id, label, value, onChange, max, hint }: { id: string; label: string; value: string; onChange: (value: string) => void; max: number; hint?: string }) {
  return <Input id={id} label={label} inputMode="numeric" width="sm" value={value} hint={hint}
    error={wholeUpTo(value, max) ? undefined : `A whole number from 0 to ${count(max)}.`} onChange={event => onChange(event.currentTarget.value)} />;
}

/*
 * Each part below holds one record's fields and registers with the page's save bar on its own; the page keys each on its record's
 * version, so after a save it reloads from what the API stored, and a part that wasn't saved keeps what you typed.
 */
function ClaimsPart({ settings, connected }: { settings: ClaudeSettings; connected: boolean }) {
  const start = () => ({ on: settings.on, askOnly: settings.askOnlyClaims, limit: String(settings.monthlyLimit) });
  const [form, setForm] = useState(start);
  const changes = +(form.on !== settings.on) + +(form.askOnly !== settings.askOnlyClaims) + +(form.limit !== String(settings.monthlyLimit));
  useSettingsPart({ label: 'Claude for claims', order: 10, changes, invalidId: wholeUpTo(form.limit, 100_000) ? null : 'claude-claims-limit', discard: () => setForm(start()),
    save: () => mutate('claude-settings', 'PATCH', { version: settings.version, on: form.on, askOnlyClaims: form.askOnly, monthlyLimit: Number(form.limit) }).then(() => undefined) });
  const cost = settings.costPerMessage === null ? null : settings.used * settings.costPerMessage;
  return <UseRow control={<Switch id="claude-claims" label={<>Check flagged claim messages<UnsavedMark show={changes > 0} /></>} description="Claude reads messages the claims keywords flag and says whether each is a claim."
    checked={form.on} disabled={!connected && !form.on} onCheckedChange={on => setForm(current => ({ ...current, on }))} />}
    month={[count(settings.used), 'this month']} cost={cost === null ? ['—', 'no price sent'] : [dollars(cost), `about $${settings.costPerMessage} each`]} sent={<WhatIsSent />}>
    <Checkbox label="Ask “Is this a claim?” in the group only when Claude thinks it’s one" checked={form.askOnly} onChange={event => { const askOnly = event.currentTarget.checked; setForm(current => ({ ...current, askOnly })); }} />
    <Limit id="claude-claims-limit" label="Claims messages a month" value={form.limit} onChange={limit => setForm(current => ({ ...current, limit }))} max={100_000} hint="Then keywords alone decide until the 1st." />
  </UseRow>;
}
function TranslatePart({ translate, connected }: { translate: TranslateSettings; connected: boolean }) {
  const start = () => ({ on: translate.on, limit: String(translate.limit) });
  const [form, setForm] = useState(start);
  const changes = +(form.on !== translate.on) + +(form.limit !== String(translate.limit));
  useSettingsPart({ label: 'Translations and drafts', order: 11, changes, invalidId: wholeUpTo(form.limit, 100_000) ? null : 'claude-translate-limit', discard: () => setForm(start()),
    save: () => mutate('claude-settings/translate', 'PATCH', { version: translate.version, on: form.on, limit: Number(form.limit) }).then(() => undefined) });
  return <UseRow control={<Switch id="claude-translate" label={<>Translate and draft for claims<UnsavedMark show={changes > 0} /></>} description="English for drivers’ messages on From Telegram, and Draft with Claude for the claims manager’s Russian and Kyrgyz words. Claude never writes in a group."
    checked={form.on} disabled={!connected && !form.on} onCheckedChange={on => setForm(current => ({ ...current, on }))} />}
    month={[count(translate.translated + translate.drafted), 'this month']} cost={[dollars(translate.translated * translate.costPerTranslation + translate.drafted * translate.costPerDraft), `$${translate.costPerTranslation} / $${translate.costPerDraft}`]}
    sent={<SentList items={['The text of messages kept in a report, masked as for keywords.', 'For a draft, the claims manager’s English words.', 'Never the sender’s name, photos or files.', 'Names written in a message or in those words aren’t removed.']} />}>
    <Limit id="claude-translate-limit" label="Translations and drafts a month" value={form.limit} onChange={limit => setForm(current => ({ ...current, limit }))} max={100_000} hint="Then messages wait untranslated, and drafts wait, until the 1st." />
  </UseRow>;
}
/** The help uses live in the help settings, so this part sends the other help fields back as they are saved. */
function HelpPart({ help, connected }: { help: HelpSettings; connected: boolean }) {
  const hs = help.settings;
  const keywordsSent = hs.keywordsOn !== undefined && hs.problemWords !== undefined;
  const start = () => ({ sorts: hs.claudeSorts, sortLimit: String(hs.claudeLimit ?? 300), keywordLimit: String(hs.keywordLimit ?? 300) });
  const [form, setForm] = useState(start);
  const changes = +(form.sorts !== hs.claudeSorts) + +(hs.claudeLimit !== undefined && form.sortLimit !== String(hs.claudeLimit)) + +(keywordsSent && form.keywordLimit !== String(hs.keywordLimit ?? 300));
  useSettingsPart({ label: 'Claude for help requests', order: 20, changes,
    invalidId: hs.claudeLimit !== undefined && !wholeUpTo(form.sortLimit, 10_000) ? 'claude-help-sort-limit' : keywordsSent && !wholeUpTo(form.keywordLimit, 10_000) ? 'claude-help-keyword-limit' : null,
    discard: () => setForm(start()),
    save: () => mutate('settings/help', 'PATCH', { version: hs.version, answerHours: hs.answerHours, privateOn: hs.privateOn, perHour: hs.perHour, mentionsOn: hs.mentionsOn, claudeSorts: form.sorts,
      ...(hs.claudeLimit !== undefined ? { claudeLimit: Number(form.sortLimit) } : {}),
      ...(keywordsSent ? { keywordsOn: hs.keywordsOn, problemWords: hs.problemWords, keywordLimit: Number(form.keywordLimit) } : {}) }).then(() => undefined) });
  const checked = help.keywords?.checked ?? 0;
  return <>
    <UseRow control={<Switch id="claude-help-sorts" label={<>Sort unclear mentions of IT<UnsavedMark show={changes > 0} /></>} description="When the fixed rules can’t tell, Claude says whether a mention of IT is a request. Off, or without Claude, unclear mentions become ordinary requests."
      checked={form.sorts} disabled={!connected && !form.sorts} onCheckedChange={sorts => setForm(current => ({ ...current, sorts }))} />}
      month={[count(hs.claudeUsed ?? 0), 'this month']} cost={[dollars((hs.claudeUsed ?? 0) * HELP_COST), `about $${HELP_COST} each`]}
      sent={<SentList items={['The masked text of the one group message, with role-only context lines.', 'Never the sender, the group’s name or anything from the workspace’s records. Names written in the message aren’t removed.']} />}>
      {hs.claudeLimit !== undefined && <Limit id="claude-help-sort-limit" label="Unclear mentions a month" value={form.sortLimit} onChange={sortLimit => setForm(current => ({ ...current, sortLimit }))} max={10_000} />}
    </UseRow>
    {keywordsSent && <UseRow control={<div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium">Read group chats for IT problems</p>
      <p className="text-sm text-muted-foreground">Claude checks each group message with a problem word. Turned on and off on <Link href="/settings/help" className="text-foreground underline underline-offset-4">Help requests</Link> (Danger zone); only its limit is set here.</p></div>
      <Badge label={hs.keywordsOn ? 'On' : 'Off'} tone={hs.keywordsOn ? 'success' : 'neutral'} /></div>}
      month={[count(checked), 'this month']} cost={[dollars(checked * HELP_COST), `about $${HELP_COST} each`]}
      sent={<SentList items={['The masked text of the group message with a problem word, and the claims context lines.', 'Never the sender or the group’s name. Names written in the message aren’t removed.']} />}>
      <Limit id="claude-help-keyword-limit" label="Group chat checks a month" value={form.keywordLimit} onChange={keywordLimit => setForm(current => ({ ...current, keywordLimit }))} max={10_000} hint="Over the limit, the words alone decide." />
    </UseRow>}
  </>;
}
function ItAdminPart({ ia, connected }: { ia: ItAdminSettings; connected: boolean }) {
  const newer = ia.planOn !== undefined && ia.draftsOn !== undefined;
  const start = () => ({ guides: ia.guidesOn, plan: !!ia.planOn, drafts: !!ia.draftsOn, limit: String(ia.limit) });
  const [form, setForm] = useState(start);
  const changes = +(form.guides !== ia.guidesOn) + +(newer && form.plan !== ia.planOn) + +(newer && form.drafts !== ia.draftsOn) + +(form.limit !== String(ia.limit));
  useSettingsPart({ label: 'Claude for IT and admin', order: 30, changes, invalidId: wholeUpTo(form.limit, 100_000) ? null : 'claude-it-limit', discard: () => setForm(start()),
    save: () => mutate('claude-settings/it-admin', 'PATCH', { version: ia.version, guidesOn: form.guides, limit: Number(form.limit), ...(newer ? { planOn: form.plan, draftsOn: form.drafts } : {}) }).then(() => undefined) });
  return <>
    <UseRow control={<Switch id="claude-guides" label={<>Draft IT guides<UnsavedMark show={changes > 0} /></>} description="On IT guides, how to do a checklist step, from the step’s words and the manager’s choice only. Shows on checklists once someone checks it."
      checked={form.guides} disabled={!connected && !form.guides} onCheckedChange={guides => setForm(current => ({ ...current, guides }))} />}
      month={[count(ia.guidesDrafted), 'this month']} cost={[dollars(ia.guidesDrafted * ia.costPerGuide), `about $${ia.costPerGuide} each`]} sent={<SentList items={['The checklist step’s words and the manager’s choice. Nothing about a person.']} />}>
      <Limit id="claude-it-limit" label="IT and admin uses a month" value={form.limit} onChange={limit => setForm(current => ({ ...current, limit }))} max={100_000} hint={newer ? 'Guides, plans and drafts together; then they wait until the 1st.' : 'Then Draft with Claude waits until the 1st.'} />
    </UseRow>
    {newer && <UseRow control={<Switch id="claude-plan" label="Morning plan" description="Write my plan on the home page orders Needs you with a reason for each, as Person 1, 2… Names are put back here and never sent."
      checked={form.plan} disabled={!connected && !form.plan} onCheckedChange={plan => setForm(current => ({ ...current, plan }))} />}
      month={[count(ia.plansWritten ?? 0), 'this month']} cost={[dollars((ia.plansWritten ?? 0) * (ia.costPerPlan ?? 0.02)), `about $${ia.costPerPlan ?? 0.02} each`]} sent={<SentList items={['Needs you’s rows as their kind, Person 1, 2…, dates and steps left. Never names, emails or numbers.']} />} />}
    {newer && <UseRow control={<Switch id="claude-drafts" label="Draft notes and vendor messages" description="On a setup or removal step, from what IT typed in Notes, with numbers and the names the workspace knows hidden; the workspace puts them back in the draft."
      checked={form.drafts} disabled={!connected && !form.drafts} onCheckedChange={drafts => setForm(current => ({ ...current, drafts }))} />}
      month={[count(ia.notesDrafted ?? 0), 'this month']} cost={[dollars((ia.notesDrafted ?? 0) * (ia.costPerNote ?? 0.01)), `about $${ia.costPerNote ?? 0.01} each`]} sent={<SentList items={['What IT typed in the step’s notes, masked and numbered, and the step’s name.', 'Numbers and the names the workspace knows are hidden. Any other name written there can still be in it.']} />} />}
  </>;
}
function CoDriverPart({ cd, connected }: { cd: CoDriverSettings; connected: boolean }) {
  const start = () => ({ on: cd.on, images: cd.images, limit: String(cd.limit), daily: String(cd.daily), effort: cd.effort, replies: cd.replies });
  const [form, setForm] = useState(start);
  const changes = +(form.on !== cd.on) + +(form.images !== cd.images) + +(form.limit !== String(cd.limit)) + +(form.daily !== String(cd.daily)) + +(form.effort !== cd.effort) + +(form.replies !== cd.replies);
  useSettingsPart({ label: 'Co-driver', order: 40, changes, invalidId: !wholeUpTo(form.limit, 100_000) ? 'claude-codriver-limit' : !wholeUpTo(form.daily, 1000) ? 'claude-codriver-daily' : null,
    discard: () => setForm(start()),
    save: () => mutate('claude-settings/co-driver', 'PATCH', { version: cd.version, on: form.on, images: form.images, limit: Number(form.limit), daily: Number(form.daily), ...(form.effort ? { effort: form.effort } : {}), ...(typeof form.replies === 'boolean' ? { replies: form.replies } : {}) }).then(() => undefined) });
  const monthly = wholeUpTo(form.limit, 100_000) ? Number(form.limit) : cd.limit;
  return <>
    <UseRow control={<Switch id="claude-codriver" label={<>Co-driver<UnsavedMark show={changes > 0} /></>} description="Shows the Co-driver button on every page for IT. Off: the button doesn’t show."
      checked={form.on} disabled={!connected && !form.on} onCheckedChange={on => setForm(current => ({ ...current, on }))} />}
      month={[count(cd.used), 'this month']} cost={[dollars(cd.cost ?? cd.used * cd.costPerQuestion), `about $${cd.costPerQuestion} each`]}
      sent={<SentList items={['The question, masked.', 'On a ticket or checklist step: its messages and notes masked, senders as roles only, the group as a kind, and account states (Google 2-step and last sign-in, no addresses).', 'Checked IT guides, and the first and last lines of up to 5 similar closed tickets, masked the same way.', 'Never @usernames, group names, emails, phone numbers, extensions, passwords, codes, SSNs, test results, medical details, ID photos or anything from Dispatch, Safety, Insurance or Onboarding.', 'Names the workspace knows (staff, dispatchers, drivers, applicants) are hidden. Any other name written in a question, message or note can still be in it. What Claude read shows exactly what was sent.']} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Limit id="claude-codriver-limit" label="Questions a month" value={form.limit} onChange={limit => setForm(current => ({ ...current, limit }))} max={100_000} />
        <Limit id="claude-codriver-daily" label="Each person a day" value={form.daily} onChange={daily => setForm(current => ({ ...current, daily }))} max={1000} hint="Resets at midnight Eastern." />
      </div>
      {/* Section 81 slice 3: how hard Claude thinks (an older API sends no effort, and this doesn't show). */}
      {form.effort && <RadioGroup name="claude-codriver-effort" label="Thinking" value={form.effort} onChange={value => setForm(current => ({ ...current, effort: value as 'LOW' | 'MEDIUM' }))}
        options={[{ value: 'LOW', label: 'Quick', description: 'As now.' },
          { value: 'MEDIUM', label: 'Careful', description: `Thinks longer: about twice the cost and a few seconds slower, so the same monthly limit can cost about ${dollars(monthly * cd.costPerQuestion * 2)} instead of ${dollars(monthly * cd.costPerQuestion)}. To test it, run 2 weeks on each and compare in How Co-driver did.` }]} />}
    </UseRow>
    <UseRow control={<Switch id="claude-codriver-images" label="Screenshots" description="IT may tick a ticket’s screenshot or paste one, for one question. Hiding can’t cover what a picture shows."
      checked={form.images} onCheckedChange={images => setForm(current => ({ ...current, images }))} />}
      month={['—', 'counted with questions']} cost={['$0.01', 'more each']} sent={<SentList items={['The one picture, as a JPEG with its metadata removed, for that question only, never stored.']} />} />
    {/* Section 81 slice 5: an older API sends no replies, and the switch doesn't show. */}
    {typeof form.replies === 'boolean' && <UseRow control={<Switch id="claude-codriver-replies" label="Reply drafts" description="Draft a reply under an answer on a ticket: in the person’s language, into the Answer box, never sent by itself. It is asked to say only what IT’s own messages and notes show was done, and to stay general in a group; IT checks it before sending."
      checked={form.replies} disabled={!connected && !form.replies} onCheckedChange={replies => setForm(current => ({ ...current, replies }))} />}
      month={[count(cd.repliesDrafted ?? 0), 'this month, counted with questions']} cost={[dollars((cd.repliesDrafted ?? 0) * cd.costPerQuestion), `about $${cd.costPerQuestion} each`]}
      sent={<SentList items={['Co-driver’s answer, the person’s last 3 messages and IT’s own messages and notes on the ticket, masked and numbered; whether it is a group or a private chat; the language.', 'Never a hidden message. Numbers and the names the workspace knows are hidden, and put back in the draft here. Any other name written there can still be in it.']} />} />}
  </>;
}

/** Section 80: Co-driver for claims, in the Claims group, with its own switch and limits (apart from IT's Co-driver). */
function ClaimsCoDriverPart({ cc, connected }: { cc: ClaimsCoDriverSettings; connected: boolean }) {
  const start = () => ({ on: cc.on, limit: String(cc.limit), daily: String(cc.daily) });
  const [form, setForm] = useState(start);
  const changes = +(form.on !== cc.on) + +(form.limit !== String(cc.limit)) + +(form.daily !== String(cc.daily));
  useSettingsPart({ label: 'Co-driver for claims', order: 15, changes, invalidId: !wholeUpTo(form.limit, 100_000) ? 'claude-claims-codriver-limit' : !wholeUpTo(form.daily, 1000) ? 'claude-claims-codriver-daily' : null,
    discard: () => setForm(start()),
    save: () => mutate('claude-settings/claims-co-driver', 'PATCH', { version: cc.version, on: form.on, limit: Number(form.limit), daily: Number(form.daily) }).then(() => undefined) });
  return <UseRow control={<Switch id="claude-claims-codriver" label={<>Co-driver for claims<UnsavedMark show={changes > 0} /></>} description="Shows the Co-driver button on Insurance pages, for the claims manager and administrators. It fills in forms; a person saves. The claims manager never sees a cost."
    checked={form.on} disabled={!connected && !form.on} onCheckedChange={on => setForm(current => ({ ...current, on }))} />}
    month={[count(cc.used), 'this month']} cost={[dollars(cc.cost ?? cc.used * cc.costPerQuestion), `about $${cc.costPerQuestion} each`]}
    sent={<SentList items={['The question, masked, and this conversation’s earlier questions and answers.', 'On New claim from a report: its messages masked with numbered marks (numbers, emails, codes, VINs, plates and every name the workspace or the report knows), senders as roles, photos and files as counts.', 'Never photos, videos, PDFs, file names, SSNs, test results or MVRs.', 'A name or an injury written in a message by someone the workspace doesn’t know can still be in it. What Claude read shows exactly what was sent.']} />}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Limit id="claude-claims-codriver-limit" label="Questions a month" value={form.limit} onChange={limit => setForm(current => ({ ...current, limit }))} max={100_000} hint="Apart from IT’s Co-driver." />
      <Limit id="claude-claims-codriver-daily" label="Each person a day" value={form.daily} onChange={daily => setForm(current => ({ ...current, daily }))} max={1000} hint="Resets at midnight Eastern." />
    </div>
    {(cc.failed > 0 || cc.useful + cc.notUseful > 0) && <p className="text-sm text-muted-foreground">This month: {cc.failed ? `${count(cc.failed)} couldn’t be answered · ` : ''}marked {count(cc.useful)} useful, {count(cc.notUseful)} not.</p>}
  </UseRow>;
}

/** Section 81 slice 6: Co-driver for staff ("Ask IT how"), its own switch and limits; it turns on only with enough checked guides for staff. */
function StaffCoDriverPart({ sc, connected }: { sc: StaffCoDriverSettings; connected: boolean }) {
  const start = () => ({ on: sc.on, limit: String(sc.limit), daily: String(sc.daily) });
  const [form, setForm] = useState(start);
  const changes = +(form.on !== sc.on) + +(form.limit !== String(sc.limit)) + +(form.daily !== String(sc.daily));
  useSettingsPart({ label: 'Co-driver for staff', order: 45, changes, invalidId: !wholeUpTo(form.limit, 100_000) ? 'claude-staff-codriver-limit' : !wholeUpTo(form.daily, 1000) ? 'claude-staff-codriver-daily' : null,
    discard: () => setForm(start()),
    save: () => mutate('claude-settings/staff-co-driver', 'PATCH', { version: sc.version, on: form.on, limit: Number(form.limit), daily: Number(form.daily) }).then(() => undefined) });
  const short = sc.checkedGuides < sc.needed;
  return <UseRow control={<Switch id="claude-staff-codriver" label={<>Co-driver for staff<UnsavedMark show={changes > 0} /></>} description="Sends only the question and earlier ones in the conversation, masked, and the matching checked guides for staff; with no matching guide nothing is sent. Never a record, a ticket, a page or who is asking."
    checked={form.on} disabled={!form.on && (!connected || short)} onCheckedChange={on => setForm(current => ({ ...current, on }))} />}
    month={[count(sc.used), 'this month']} cost={[dollars(sc.cost ?? sc.used * sc.costPerQuestion), `about $${sc.costPerQuestion} each`]}
    sent={<SentList items={['The question, masked, and this conversation’s earlier questions and answers (up to 10).', 'IT’s checked guides for staff that match the question. With none, nothing is sent and it doesn’t count.', 'Never who is asking, a record, a ticket, the page or a screenshot.', 'Numbers and the names the workspace knows are hidden. Any other name written in a question can still be in it.']} />}>
    {short && <p className="text-sm text-muted-foreground">Write at least {sc.needed} guides for staff first: {sc.checkedGuides} of {sc.needed} checked. <Link href="/it/guides?tab=staff" className="text-foreground underline underline-offset-4">IT guides › For staff</Link></p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Limit id="claude-staff-codriver-limit" label="Questions a month" value={form.limit} onChange={limit => setForm(current => ({ ...current, limit }))} max={100_000} hint="Apart from IT’s Co-driver." />
      <Limit id="claude-staff-codriver-daily" label="Each person a day" value={form.daily} onChange={daily => setForm(current => ({ ...current, daily }))} max={1000} hint="Resets at midnight Eastern." />
    </div>
    {(sc.failed > 0 || sc.useful + sc.notUseful > 0) && <p className="text-sm text-muted-foreground">This month: {sc.failed ? `${count(sc.failed)} couldn’t be answered · ` : ''}marked {count(sc.useful)} useful, {count(sc.notUseful)} not.</p>}
  </UseRow>;
}

/**
 * Settings › Claude (section 78): every use of Claude grouped by who it serves, each with its switch, this month and the cost.
 * Each part saves to its own record with its own version through the page's save bar.
 */
export function ClaudeSettingsPage({ settings, help, helpFailed, keywords, keywordsOn }: { settings: ClaudeSettings; help: HelpSettings | null; helpFailed: boolean; keywords: string[] | null; keywordsOn: boolean }) {
  const connected = settings.connected;
  const { translate, itAdmin: ia, coDriver: cd, claimsCoDriver: cc, staffCoDriver: sc } = settings;
  const hs = help?.settings;
  const total = (settings.costPerMessage === null ? 0 : settings.used * settings.costPerMessage)
    + (translate ? translate.translated * translate.costPerTranslation + translate.drafted * translate.costPerDraft : 0)
    + ((hs?.claudeUsed ?? 0) + (help?.keywords?.checked ?? 0)) * HELP_COST
    + (ia ? ia.guidesDrafted * ia.costPerGuide + (ia.plansWritten ?? 0) * (ia.costPerPlan ?? 0.02) + (ia.notesDrafted ?? 0) * (ia.costPerNote ?? 0.01) : 0)
    + (cd ? cd.cost ?? cd.used * cd.costPerQuestion : 0)
    + (cc ? cc.cost ?? cc.used * cc.costPerQuestion : 0)
    + (sc ? sc.cost ?? sc.used * sc.costPerQuestion : 0);
  return <>
    <Card>
      <div className="p-4 sm:p-5">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{connected ? `Connected · ${settings.model ?? 'Claude'} by Anthropic` : <Badge label="Not connected" tone="neutral" />}</p>
        <p className="text-sm text-muted-foreground">This month about {dollars(total)} across every part. The workspace keeps counts, never the text, except where a page says so.</p>
      </div>
      {!connected && <div className="px-4 pb-4 sm:px-5"><Alert tone="info" title="Not connected"><p>The Claude API key goes in the server’s settings. Until then, keywords and fixed rules decide. A part that is on stays on and can be turned off; one that is off can’t be turned on.</p></Alert></div>}
      <div className="border-t border-border px-4 py-3 sm:px-5"><Disclosure title="How Anthropic keeps what is sent">
        <p className="pt-2 text-sm text-muted-foreground">Claude is Anthropic’s service, outside the company. Under Anthropic’s commercial terms, what the workspace sends isn’t used to train its models and is deleted within 30 days (longer only if it’s flagged for a safety review). Check this against the company’s agreement with Anthropic before turning a use on.</p>
      </Disclosure></div>
    </Card>

    <GroupCard title="Claims" description="Drivers’ Telegram groups and the claims manager." foot={<>
      <p className="text-sm text-muted-foreground">This month: {settings.ignored !== undefined ? `${count(settings.ignored)} ignored as clearly not claims, ` : ''}Claude couldn’t be reached {settings.fellBack === 1 ? 'once' : `${count(settings.fellBack)} times`} (keywords decided).</p>
      <Button asChild size="sm" variant="ghost"><Link href="/settings/claude/results">See how Claude did<ChevronRight aria-hidden="true" className="size-4" /></Link></Button>
      {keywords && <Disclosure title="Try a message" summary="Check a message against the claims keywords, and Claude when it’s on"><div className="pt-2"><TryMessageCard keywords={() => keywords} claude={settings.on} keywordsOn={() => keywordsOn} /></div></Disclosure>}
    </>}>
      <ClaimsPart key={settings.version} settings={settings} connected={connected} />
      {translate && <TranslatePart key={translate.version} translate={translate} connected={connected} />}
      {cc && <ClaimsCoDriverPart key={cc.version} cc={cc} connected={connected} />}
    </GroupCard>

    {(help || helpFailed) && <GroupCard title="IT help" description="Help requests from Telegram. Whether group chats are read at all is on Help requests.">
      {help ? <HelpPart key={help.settings.version} help={help} connected={connected} />
        : <li className="px-4 py-4 sm:px-5"><Notice message="The help request settings couldn’t be loaded just now, so this part is hidden. Reload to try again." error /></li>}
    </GroupCard>}

    {ia && <GroupCard title="IT and admin" description="Drafts for IT’s own work."><ItAdminPart key={ia.version} ia={ia} connected={connected} /></GroupCard>}

    {cd && <GroupCard title={<span className="inline-flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"><CoDriverIcon /></span>Co-driver</span>}
      description={cc ? 'The floating assistant on IT pages, for IT specialists and administrators. Claims has its own row above.' : 'The floating assistant, for IT specialists and administrators.'}
      foot={<><p className="text-sm text-muted-foreground">This month: {cd.failed ? `${count(cd.failed)} couldn’t be answered · ` : ''}marked {count(cd.useful)} useful, {count(cd.notUseful)} not.{cd.cost === undefined ? ' Costs are estimates until measured.' : ''}</p>
        {cd.results && <Button asChild size="sm" variant="ghost"><Link href="/settings/claude/co-driver">How Co-driver did<ChevronRight aria-hidden="true" className="size-4" /></Link></Button>}</>}>
      <CoDriverPart key={cd.version} cd={cd} connected={connected} />
    </GroupCard>}

    {sc && <GroupCard title="Co-driver for staff" description="“Ask IT how” for dispatch managers, team leads and Safety (the claims manager has Co-driver for claims): how-to questions answered from IT’s checked guides for staff. Staff never see a cost.">
      <StaffCoDriverPart key={sc.version} sc={sc} connected={connected} />
    </GroupCard>}
  </>;
}
