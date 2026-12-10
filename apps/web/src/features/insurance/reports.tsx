'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image as ImageIcon, Play, Plus, RefreshCw, Settings, VideoOff } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/feedback';
import { Checkbox, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { TabLinks, Tabs } from '@/components/ui/tabs';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageCrumb, useLeaveGuard } from '@/components/shell-context';
import { PageHeader } from '@/components/workspace-ui';
import { PhotoButton, type ViewablePhoto } from '@/features/documents/photo-modal';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { errorMessage, mutate, readApi } from '@/lib/client-api';
import { claimKinds, claimLabel, megabytes, readable, videoLength, withFallback, type AiFallback, type AiKind, type AiSure, type AiVerdict, type ClaimKind, type ClaimRow, type ClaudeState, type KeywordResults } from './types';
import { KeywordResultsCard } from './claude-results';
import { Chip, ClaudeReadsCard, SuggestedWordsDialog, TryMessageCard, WhatClaudeReadDialog, claudeWords, keywordLines } from './claude';

export interface ClaimReport {
  id: string; number: number; numberLabel: string; how: 'COMMAND' | 'REPLY' | 'HASHTAG' | 'KEYWORD'; possible: boolean; status: 'WAITING' | 'CLAIMED' | 'ADDED' | 'NOT_A_CLAIM';
  claimId: string | null; claimNumber: number | null; reason: string | null; senderName: string | null; senderUsername: string | null; senderStaff: string | null; senderDispatcher?: string | null; senderMemberId?: string | null;
  driverName: string | null; truckNumber: string | null; groupTitle: string | null; groupPurpose: string | null; mc: string | null; createdAt: string; lastMessageAt: string; version: number;
  decidedBy: string | null; decidedAt: string | null;
  /** Section 53, from what was tapped in the group; an older API sends none. */
  kind?: ReportKind | null; kindBy?: string | null; answer?: 'NEW' | 'NOT_A_CLAIM' | null; answeredBy?: string | null; firstStepsShown?: boolean; receivedAt?: string | null; byReply?: number; byButton?: number;
  /** Section 66: each message's English from Claude (masked text sent), why there is none (LIMIT, an error), or that it's on its way. An older API sends none. */
  messages: { id: string; text: string | null; senderName: string | null; sentAt: string; english?: string | null; englishSent?: string | null; englishFallback?: string | null; translating?: boolean }[];
  photos: string[]; pdfs?: { id: string; name: string | null }[];
  /** Section 66: the language the bot wrote this report in (English with Russian while the group's wasn't known). */
  language?: ReportLanguage | null;
  /** Section 54; an older API sends none. notKept: too large for the bot (over 20 MB) or past 5 in the report. */
  videos?: ReportVideo[];
  looksLike: { id: string; number: string; occurredOn: string | null; kind: ClaimKind } | null;
  /** Sections 60 and 61: the keyword that kept a possible claim, the word it matched, and what Claude answered. An older API sends none. */
  foundKeyword?: string | null; foundWord?: string | null; aiVerdict?: AiVerdict | null; aiKind?: AiKind | null; aiSure?: AiSure | null; aiSummary?: string | null; aiLanguage?: string | null;
  aiSentText?: string | null; aiAskedAt?: string | null; aiAt?: string | null; aiFallback?: AiFallback | null;
  /** Section 70: when Claude closed it as clearly not a claim, and when the claims manager reopened it. An older API sends neither. */
  aiClosedAt?: string | null; aiReopenedAt?: string | null;
}
export type ReportKind = 'CARGO' | 'AUTO_LIABILITY' | 'OWN_EQUIPMENT' | 'OTHER';
export type ReportLanguage = 'en' | 'ru' | 'ky' | 'en+ru';
/** Section 66: the languages the bot writes in, as the claims pages name them. */
const LANGUAGE_NAMES: Record<string, string> = withFallback({ en: 'English', ru: 'Russian', ky: 'Kyrgyz', 'en+ru': 'English and Russian' } as Record<string, string>, readable);
/** The claims manager's words in Russian or Kyrgyz; an empty box uses English. unchecked: Claude's drafts nobody marked checked. */
export interface LanguageWords { pinText?: string; accidentSteps?: string; photoLists?: Partial<Record<Exclude<ReportKind, 'OTHER'>, string[]>>; unchecked?: string[] }
export interface ReportVideo { id: string; name: string | null; durationSeconds: number | null; byteSize: number | null; notKept: 'TOO_LARGE' | 'TOO_MANY' | 'FAILED' | null; contentType?: string; senderName: string | null; sentAt: string | null }
/** The report's photos and kept videos, for one viewer with arrows between them. */
/**
 * Section 57: a small preview of a report's photo, loaded only when its card scrolls into view (the browser's lazy loading). The API
 * keeps the photo the first time, so later previews don't go to Telegram. One that fails keeps the icon.
 */
function PhotoPreview({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="size-full object-cover" />;
}
function reportMedia(report: ClaimReport): ViewablePhoto[] {
  const base = `/api/backend/claim-reports/${report.id}`, videos = (report.videos ?? []).filter(video => !video.notKept);
  return [...report.photos.map((photo, at) => ({ src: `${base}/photos/${photo}`, title: `Photo ${at + 1}`, alt: `Photo ${at + 1} of ${report.numberLabel}` })),
    ...videos.map((video, at) => ({ src: `${base}/videos/${video.id}/link`, title: `Video ${at + 1}`, alt: `Video ${at + 1} of ${report.numberLabel}`,
      meta: [video.senderName && `From ${video.senderName}`, video.durationSeconds != null && videoLength(video.durationSeconds), video.byteSize != null && megabytes(video.byteSize)].filter(Boolean).join(' · ') || undefined,
      video: { download: `${base}/videos/${video.id}/download-link`, name: video.name ?? (video.contentType === 'video/quicktime' ? 'video.mov' : 'video.mp4') } }))];
}
/** The kinds as the group sees them (section 53): Accident is an auto liability claim. */
const REPORT_KINDS: Record<ReportKind, string> = withFallback({ CARGO: 'Cargo', AUTO_LIABILITY: 'Accident', OWN_EQUIPMENT: 'Our truck', OTHER: 'Something else' }, readable);
/** What was answered in the group, in plain words: "Cargo, chosen by Sam · 3 added later". */
export function inGroup(report: Pick<ClaimReport, 'kind' | 'kindBy' | 'answer' | 'answeredBy' | 'byReply' | 'byButton'>) {
  const later = (report.byReply ?? 0) + (report.byButton ?? 0);
  const parts = [report.kind ? `${REPORT_KINDS[report.kind]}${report.kindBy ? `, chosen by ${report.kindBy}` : ''}` : null,
    report.answer === 'NEW' ? `New claim, tapped by ${report.answeredBy ?? 'someone'}` : report.answer === 'NOT_A_CLAIM' ? `Not a claim, said by ${report.answeredBy ?? 'someone'}` : null,
    later ? `${later} added later` : null];
  return parts.filter(Boolean).join(' · ');
}
export interface ReportList { counts: { waiting: number; possible: number; done: number; /** Section 70; an older API sends neither. */ claudeClosed?: number; claudeClosedToday?: number }; telegramEnabled: boolean; items: ClaimReport[] }
export interface ClaimGroups {
  chats: { id: string; title: string | null; enabled: boolean; purpose: 'DRIVER' | 'OTHER' | null; driverName: string | null; driverId?: string | null; truckNumber: string | null; mcId: string | null; mc: string | null;
    autoEnabled: boolean; confirmedAt: string | null; addedAt: string; leftAt: string | null; version: number; reports: number; pinState?: 'PINNED' | 'POSTED' | null;
    /** Section 65: for 7 days after this group continued an earlier one with the same name, and when the bot left that one. An older API sends neither. */
    continuedAt?: string | null; earlierLeftAt?: string | null; looksLikeLeftAt?: string | null;
    /** Section 66: a driver group's language, learned from the driver, and since when. Shown, never picked; an older API sends none. */
    language?: 'en' | 'ru' | 'ky' | null; languageAt?: string | null }[];
  settings: { keywords: string[]; keywordsOn: boolean; autoDriverGroups: boolean; driverPattern: string; version: number } & Partial<HelperSettings>;
  mcs: { id: string; name: string }[]; telegramEnabled: boolean; botUsername: string | null;
  /** Section 61: whether an administrator turned Claude on; an older API sends none. */
  claude?: ClaudeState;
}
/** The photo lists' limits, as the API checks them. */
const PHOTO_LIST_LINES = 8, PHOTO_LINE_LENGTH = 120;
/** Section 53's settings: what the bot asks and says in the groups. An older API sends none, and the page leaves them out. */
export interface HelperSettings { askKeyword: boolean; askKind: boolean; askFollowUp: boolean; showStatus: boolean; pinOn: boolean; pinText: string; accidentSteps: string | null;
  photoLists: Partial<Record<Exclude<ReportKind, 'OTHER'>, string[]>>;
  /** Section 66: the same words in Russian and Kyrgyz, and whether the bot's own Kyrgyz is checked. An older API sends neither. */
  languageWords?: Partial<Record<'ru' | 'ky', LanguageWords>>; kyrgyzChecked?: boolean }
const HOW: Record<ClaimReport['how'], [string, 'info' | 'warning']> = withFallback({ COMMAND: ['/claim', 'info'], REPLY: ['Reply /claim', 'info'], HASHTAG: ['#claim', 'info'], KEYWORD: ['Keyword · possible claim', 'warning'] }, key => [readable(key), 'info']);
const DONE: Record<string, string> = withFallback({ CLAIMED: 'Started a claim', ADDED: 'Added to a claim', NOT_A_CLAIM: 'Not a claim' } as Record<string, string>, readable);

/** From Telegram (section 50: ClaimInboxScreen): each report becomes a claim, joins one, or is marked Not a claim. */
export function ReportsView({ data, tab, openClaims, closedByClaude = false }: { data: ReportList; tab: 'WAITING' | 'POSSIBLE' | 'DONE'; openClaims: ClaimRow[]; closedByClaude?: boolean }) {
  const router = useRouter(), toast = useToast();
  const [adding, setAdding] = useState<ClaimReport | null>(null), [dismissing, setDismissing] = useState<ClaimReport | null>(null), [changingKind, setChangingKind] = useState<ClaimReport | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  // Section 61: possible claims Claude thinks aren't claims wait under a fold, closed at first.
  const [reading, setReading] = useState<ClaimReport | null>(null), [showNot, setShowNot] = useState(false);
  const folded = tab === 'POSSIBLE' ? data.items.filter(report => report.aiVerdict === 'NOT') : [], shown = data.items.filter(report => !folded.includes(report));
  const card = (report: ClaimReport) => <ReportCard key={report.id} report={report} onAdd={() => setAdding(report)} onDismiss={() => setDismissing(report)} onKind={() => setChangingKind(report)} onRead={() => setReading(report)} />;
  async function refresh() {
    if (pending) return;
    setPending(true); setError('');
    try { await mutate('claim-reports/refresh', 'POST', {}); toast({ title: 'Checked Telegram' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Telegram couldn’t be reached. Try again in a minute.')); }
    finally { setPending(false); }
  }
  return <div className="space-y-6">
    <PageHeader title="From Telegram" description="Reports from truck and team groups. The bot reads the groups turned on for claims; anything that isn’t a report is never kept."
      action={<div className="flex flex-wrap gap-2">{data.telegramEnabled && <Button variant="outline" onClick={() => void refresh()} disabled={pending}><RefreshCw aria-hidden="true" className="size-4" />{pending ? 'Checking…' : 'Check now'}</Button>}
        <Button asChild variant="outline"><Link href="/insurance/claims/reports/groups"><Settings aria-hidden="true" className="size-4" />Groups and keywords</Link></Button></div>} />
    {!data.telegramEnabled && <Alert tone="warning" title="Telegram isn’t set up"><p>The bot isn’t connected in this workspace, so no reports come in.</p></Alert>}
    <Notice message={error} error />
    <TabLinks label="Reports" value={tab} items={[{ key: 'WAITING', label: 'Waiting', count: data.counts.waiting, href: '/insurance/claims/reports' },
      { key: 'POSSIBLE', label: 'Possible claims', count: data.counts.possible, href: '/insurance/claims/reports?tab=POSSIBLE' }, { key: 'DONE', label: 'Done', count: data.counts.done, href: '/insurance/claims/reports?tab=DONE' }]} />
    {/* Section 70: what Claude closed as clearly not a claim, today on Possible claims and as a filter on Done. */}
    {tab === 'POSSIBLE' && !!data.counts.claudeClosedToday && <Alert tone="info"><p>Claude closed {data.counts.claudeClosedToday} possible {data.counts.claudeClosedToday === 1 ? 'claim' : 'claims'} today as clearly not {data.counts.claudeClosedToday === 1 ? 'a claim' : 'claims'}. <Link className="font-medium underline" href="/insurance/claims/reports?tab=DONE&closed=claude">See them in Done</Link></p></Alert>}
    {tab === 'DONE' && data.counts.claudeClosed !== undefined && <TabLinks label="Done" variant="segmented" value={closedByClaude ? 'claude' : 'all'} items={[{ key: 'all', label: 'All', href: '/insurance/claims/reports?tab=DONE' },
      { key: 'claude', label: 'Closed by Claude', count: data.counts.claudeClosed, href: '/insurance/claims/reports?tab=DONE&closed=claude' }]} />}
    {data.items.length ? <div className="space-y-4">{shown.map(card)}
      {!!folded.length && <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-4 py-3 text-sm sm:px-5">
        <span>Claude thinks these aren’t claims ({folded.length})</span>
        <Button size="sm" variant="ghost" aria-expanded={showNot} aria-controls="claude-not-claims" onClick={() => setShowNot(value => !value)}>{showNot ? 'Hide' : 'Show'}</Button></div>}
      {!!folded.length && showNot && <div id="claude-not-claims" className="space-y-4">{folded.map(card)}</div>}</div>
      : <EmptyState title={tab === 'DONE' ? 'Nothing handled yet' : tab === 'POSSIBLE' ? 'No possible claims' : 'No reports waiting'}
        description={tab === 'POSSIBLE' ? 'Messages with a word from the keyword list wait here, without a word from the bot.' : 'Drivers and dispatchers send /claim or #claim in their group, or reply /claim to a message.'} />}
    {adding && <AddDialog report={adding} claims={openClaims} onClose={() => setAdding(null)} />}
    {dismissing && <DismissDialog report={dismissing} onClose={() => setDismissing(null)} />}
    {changingKind && <KindDialog report={changingKind} onClose={() => setChangingKind(null)} />}
    {reading && <WhatClaudeReadDialog report={{ ...reading, groupLine: `${reading.possible ? 'Possible claim' : reading.numberLabel} from ${groupWords(reading)}`, translated: reading.messages.flatMap(message => message.englishSent ? [message.englishSent] : []) }} onClose={() => setReading(null)} />}
  </div>;
}
/** The group a report came from, in words: "Sam Stage’s group · Truck 112". */
const groupWords = (report: ClaimReport) => report.groupPurpose === 'DRIVER' && report.driverName ? `${report.driverName}’s group${report.truckNumber ? ` · Truck ${report.truckNumber}` : ''}` : report.groupTitle ?? 'a group';
/** Claude's answer on a report (section 61), or why the keywords decided alone. */
function ClaudeChip({ report }: { report: ClaimReport }) {
  if (report.aiVerdict) return <Chip>Claude: {claudeWords(report.aiVerdict, report.aiKind, report.aiSure)}</Chip>;
  if (report.aiFallback === 'LIMIT') return <Chip dashed>Keywords decided · this month’s limit reached</Chip>;
  if (report.aiFallback) return <Chip dashed>Keywords decided · Claude couldn’t be reached</Chip>;
  if (report.aiAskedAt && !report.aiAt) return <Chip dashed>Claude is reading it…</Chip>;
  return null;
}
function ReportCard({ report, onAdd, onDismiss, onKind, onRead }: { report: ClaimReport; onAdd: () => void; onDismiss: () => void; onKind: () => void; onRead: () => void }) {
  const [how, tone] = HOW[report.how], waiting = report.status === 'WAITING';
  // Marked not a claim in the group by a tap (section 53): the claims team can still take it.
  const saidInGroup = report.status === 'NOT_A_CLAIM' && report.answer === 'NOT_A_CLAIM' && !report.decidedBy, group53 = inGroup(report);
  const group = report.groupPurpose === 'DRIVER' && report.driverName ? `From ${groupWords(report)}` : report.groupTitle ?? 'A group';
  // A summary in English only when the message wasn't (section 61).
  const summary = report.aiSummary && report.aiLanguage && !/^english$/i.test(report.aiLanguage.trim()) ? report.aiSummary : null;
  const senders = [...new Set(report.messages.map(message => message.senderName).filter(Boolean))];
  const media = reportMedia(report), notKept = (report.videos ?? []).filter(video => video.notKept);
  // Section 70: closed by Claude as clearly not a claim; Reopen puts it back under Possible claims.
  const closedByClaude = report.status === 'NOT_A_CLAIM' && !!report.aiClosedAt && !report.aiReopenedAt;
  const router = useRouter(), toast = useToast(), [reopening, setReopening] = useState(false);
  async function reopen() {
    if (reopening) return;
    setReopening(true);
    try { await mutate(`claim-reports/${report.id}/reopen`, 'POST', { version: report.version }); toast({ title: 'Back under Possible claims' }); router.refresh(); }
    catch (failure) { toast({ title: errorMessage(failure, 'Unable to reopen it.'), tone: 'danger' }); }
    finally { setReopening(false); }
  }
  return <Card>
    <CardHeader title={<span className="flex flex-wrap items-center gap-2">{report.numberLabel}<span className="text-[13px] font-normal text-muted-foreground">{group}</span><Badge label={how} tone={tone} />{report.kind && <Badge label={REPORT_KINDS[report.kind]} />}{closedByClaude && <Badge label="Not a claim (Claude)" />}</span>}
      description={<>Sent by {senders.join(' and ') || report.senderName || 'someone'}{report.senderStaff ? ` (${report.senderStaff})` : report.senderDispatcher ? ` (dispatcher ${report.senderDispatcher}, by their recorded Telegram)` : ''} · <LocalTime iso={report.lastMessageAt} /> · {report.messages.length} {report.messages.length === 1 ? 'message' : 'messages'}</>} />
    <CardBody className="space-y-3">
      {/* A photo or file with no caption has no line: it shows below. */}
      {report.messages.some(message => message.text) && <div className="space-y-1.5 border-l-2 border-border pl-3 text-sm">
        {report.messages.filter(message => message.text).map(message => <div key={message.id} className="space-y-0.5">
          <p className="whitespace-pre-line">{message.text}</p>
          {/* Section 66: Claude's English for a message in Russian or Kyrgyz, for reading here only. */}
          {message.english ? <p className="whitespace-pre-line text-muted-foreground"><span className="mr-1.5 font-semibold text-foreground">English</span>{message.english}</p>
            : message.englishFallback === 'LIMIT' ? <p className="text-[13px] text-muted-foreground">Not translated: this month’s translation limit is reached.</p>
            : message.englishFallback === 'NO_CLAUDE' ? <p className="text-[13px] text-muted-foreground">Waiting for Claude to translate it.</p>
            : message.englishFallback === 'TOO_OLD' ? <p className="text-[13px] text-muted-foreground">Not translated: it waited more than a day.</p>
            : message.englishFallback ? <p className="text-[13px] text-muted-foreground">Claude couldn’t translate this one.</p>
            : message.translating ? <p className="text-[13px] text-muted-foreground">Translating…</p> : null}</div>)}</div>}
      {summary && <p className="text-sm text-muted-foreground"><span className="mr-1.5 font-semibold text-foreground">Summary</span>{summary}</p>}
      {(report.foundKeyword || report.aiVerdict || report.aiFallback || report.aiAskedAt) && <div className="flex flex-wrap items-center gap-2">
        {report.foundKeyword && <Chip>Found by {report.foundKeyword}{report.foundWord && report.foundWord !== report.foundKeyword ? <> · “{report.foundWord}”</> : null}</Chip>}
        <ClaudeChip report={report} /></div>}
      {report.language && report.language !== 'en' && <p className="text-[13px] text-muted-foreground">The bot answered in {LANGUAGE_NAMES[report.language]}.</p>}
      {!!(media.length || notKept.length) && <div className="flex flex-wrap gap-2">{media.map(item => item.video
        ? <PhotoButton key={item.src} failedNote="The video is fetched from Telegram the first time, which can take a few seconds or fail once. Try again in a moment." src={item.src} label={`Play ${item.alt}`} photos={media}
          className="relative inline-flex h-[72px] w-24 items-center justify-center rounded-md bg-slate-700 text-white"><Play aria-hidden="true" className="size-5" />
          {item.meta && <span className="sr-only">{item.meta}</span>}</PhotoButton>
        : <PhotoButton key={item.src} failedNote="The photo is fetched from Telegram when you open it, which can take a few seconds or fail once. Try again in a moment." src={item.src} label={item.alt} photos={media}
          className="inline-flex h-[72px] w-24 items-center justify-center overflow-hidden rounded-md border border-border bg-muted"><PhotoPreview src={`${item.src}/preview`} /></PhotoButton>)}
        {notKept.map(video => <span key={video.id} title="Not kept" className="inline-flex h-[72px] w-24 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground"><VideoOff aria-hidden="true" className="size-5" /><span className="sr-only">A video not kept</span></span>)}</div>}
      {!!notKept.length && <Alert tone="warning" title={`${notKept.length} ${notKept.length === 1 ? 'video wasn’t' : 'videos weren’t'} kept`}><ul className="space-y-0.5">{notKept.map(video => <li key={video.id}>
        {video.name ?? 'A video'}{video.byteSize != null ? `, ${megabytes(video.byteSize)}` : ''}{video.senderName ? `, from ${video.senderName}` : ''}{video.sentAt ? <> at <LocalTime iso={video.sentAt} /></> : null}: {video.notKept === 'TOO_LARGE' ? 'too large for the bot to keep (over 20 MB). Ask in the group for a shorter one if you need it.' : video.notKept === 'TOO_MANY' ? 'the report already had 5 videos.' : 'it isn’t a video the workspace can play, or Telegram didn’t send it after several tries.'}</li>)}</ul></Alert>}
      {!!report.pdfs?.length && <div className="flex flex-wrap gap-2">{report.pdfs.map((pdf, index, all) => <ViewDocumentButton key={pdf.id} index={index} variant="outline" label={`View ${pdf.name ?? 'PDF'}`}
        documents={all.map((other, at) => ({ url: `/api/backend/claim-reports/${report.id}/photos/${other.id}`, title: other.name ?? `PDF ${at + 1} of ${report.numberLabel}`, fallbackName: 'report.pdf' }))}>{pdf.name ?? `PDF ${index + 1}`}</ViewDocumentButton>)}</div>}
      {group53 && <p className="text-[13px] text-muted-foreground">{group53}</p>}
      {waiting && report.looksLike && <Alert tone="info"><p>Looks like {report.looksLike.number} ({claimKinds[report.looksLike.kind]}). <Button size="sm" variant="link" className="h-auto p-0" onClick={onAdd}>Add it there?</Button></p></Alert>}
      {waiting || saidInGroup ? <div className="flex flex-wrap gap-2"><Button asChild size="sm"><Link href={`/insurance/claims/new?report=${report.id}${!report.kind && report.aiKind ? `&kind=${report.aiKind}` : ''}`}><Plus aria-hidden="true" className="size-4" />Start a claim</Link></Button>
        <Button size="sm" variant="outline" onClick={onAdd}>Add to a claim</Button>{waiting && <Button size="sm" variant="ghost" onClick={onDismiss}>Not a claim</Button>}
        {waiting && !report.possible && report.kind !== undefined && <Button size="sm" variant="ghost" onClick={onKind}>Change kind</Button>}
        {(report.aiSentText || report.messages.some(message => message.englishSent)) && <Button size="sm" variant="link" onClick={onRead}>What Claude read</Button>}
        {saidInGroup && <span className="self-center text-[13px] text-muted-foreground">Not a claim, said in the group by {report.answeredBy ?? 'someone'}</span>}</div>
        : closedByClaude ? <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" disabled={reopening} onClick={() => void reopen()}>{reopening ? 'Reopening…' : 'Reopen'}</Button>
          {report.aiSentText && <Button size="sm" variant="link" onClick={onRead}>What Claude read</Button>}
          <span className="text-[13px] text-muted-foreground">Closed by Claude as clearly not a claim{report.aiClosedAt ? <> · <LocalTime iso={report.aiClosedAt} /></> : null}</span></div>
        : <p className="text-[13px] text-muted-foreground">{DONE[report.status]}{report.claimId && report.claimNumber ? <> · <Link className="hover:underline" href={`/insurance/claims/${report.claimId}`}>{claimLabel(report.claimNumber)}</Link></> : null}
          {report.reason ? ` · ${report.reason}` : ''}{report.decidedBy ? ` · ${report.decidedBy}` : ''}</p>}
    </CardBody>
  </Card>;
}
function AddDialog({ report, claims, onClose }: { report: ClaimReport; claims: ClaimRow[]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [claimId, setClaimId] = useState(report.looksLike?.id ?? ''), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claim-reports/${report.id}/add`, 'POST', { version: report.version, claimId }); toast({ title: `${report.numberLabel} added` }); onClose(); router.push(`/insurance/claims/${claimId}`); }
    catch (failure) { setError(errorMessage(failure, 'Unable to add the report.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`Add ${report.numberLabel} to a claim`} description="Its messages and photos go on the claim."
    actions={<Button type="submit" form="report-add" disabled={pending || !claimId}>{pending ? 'Adding…' : 'Add to claim'}</Button>}>
    <form id="report-add" onSubmit={submit} className="space-y-4">
      <Select label="Claim" required width="full" value={claimId} onChange={event => setClaimId(event.target.value)} placeholder="Choose an open claim"
        options={claims.map(claim => ({ value: claim.id, label: `${claimLabel(claim.number)} · ${claimKinds[claim.kind]} · ${[claim.driverName, claim.truckNumber].filter(Boolean).join(' ') || claim.description.slice(0, 40)}` }))} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
/** The kind tapped in the group, changed here; the bot's message in the group follows (section 53). */
function KindDialog({ report, onClose }: { report: ClaimReport; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [kind, setKind] = useState<ReportKind>(report.kind ?? 'CARGO'), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claim-reports/${report.id}/kind`, 'PATCH', { version: report.version, kind }); toast({ title: 'Kind changed' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`What happened in ${report.numberLabel}`} description="The bot’s message in the group shows the photos that help for this kind."
    actions={<Button type="submit" form="report-kind" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="report-kind" onSubmit={submit} className="space-y-4">
      <RadioGroup name="kind" label="Kind" value={kind} onChange={value => setKind(value as ReportKind)} options={(Object.keys(REPORT_KINDS) as ReportKind[]).map(value => ({ value, label: REPORT_KINDS[value] }))} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
function DismissDialog({ report, onClose }: { report: ClaimReport; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claim-reports/${report.id}/not-a-claim`, 'POST', { version: report.version, reason: String(new FormData(event.currentTarget).get('reason') ?? '') }); toast({ title: 'Marked Not a claim' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`${report.numberLabel} isn’t a claim`} actions={<Button type="submit" form="report-dismiss" disabled={pending}>{pending ? 'Saving…' : 'Not a claim'}</Button>}>
    <form id="report-dismiss" onSubmit={submit} className="space-y-4">
      <Textarea name="reason" label="Why not" required maxLength={500} rows={2} hint={report.possible ? 'For example: “No damage” was about an old load.' : undefined} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Groups and keywords (ClaimTelegramSettingsScreen, ClaimGroupSetupScreen): whose group each is, new driver groups, the keyword list. */
export function GroupsView({ data, keywordResults = null }: { data: ClaimGroups; keywordResults?: KeywordResults | null }) {
  const router = useRouter(), toast = useToast();
  const [editing, setEditing] = useState<ClaimGroups['chats'][number] | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const waiting = data.chats.filter(chat => chat.enabled && chat.purpose === 'DRIVER' && !chat.confirmedAt && !chat.leftAt);
  // Section 65: the table lists the groups the bot is in; the ones it left are folded at the end, closed at first.
  const inGroups = data.chats.filter(chat => !chat.leftAt), leftGroups = data.chats.filter(chat => chat.leftAt);
  const [showLeft, setShowLeft] = useState(false), [separating, setSeparating] = useState<ClaimGroups['chats'][number] | null>(null);
  // Section 53: shown only when the API sends the helper's settings.
  const helper = data.settings.askKind !== undefined ? data.settings as ClaimGroups['settings'] & HelperSettings : null;
  // Posted where the bot can't pin yet; one not posted yet is posted by itself when anything is said there next.
  const notPinned = helper?.pinOn ? data.chats.filter(chat => chat.enabled && !chat.leftAt && chat.pinState === 'POSTED') : [];
  const [pinning, setPinning] = useState<string | null>(null);
  async function pinAgain(id: string) {
    if (pinning) return;
    setPinning(id); setError('');
    try {
      const result = await mutate<{ pinState: 'PINNED' | 'POSTED' | null }>(`claim-reports/groups/${id}/pin`, 'POST', {});
      toast({ title: result.pinState === 'PINNED' ? 'Pinned' : 'Posted, not pinned', description: result.pinState === 'PINNED' ? undefined : 'The bot isn’t an admin allowed to pin there yet.' }); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to pin the message.')); }
    finally { setPinning(null); }
  }
  // Section 65: a group that looks like one the bot left continues it only when the claims manager says so.
  const [deciding, setDeciding] = useState<string | null>(null);
  async function decide(chat: ClaimGroups['chats'][number], choice: 'continue' | 'not-same') {
    if (deciding) return;
    setDeciding(chat.id + choice); setError('');
    try {
      await mutate(`claim-reports/groups/${chat.id}/${choice}`, 'POST', { version: chat.version });
      toast({ title: choice === 'continue' ? 'Continues the earlier group' : 'Kept as a new group' }); router.refresh();
    } catch (failure) { setError(errorMessage(failure, choice === 'continue' ? 'Unable to continue the earlier group.' : 'Unable to save that.')); }
    finally { setDeciding(null); }
  }
  const lines = (form: FormData, name: string) => String(form.get(name) ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  // Section 57: which cards have unsaved changes; the save bar shows while there are any, and leaving asks first.
  const formRef = useRef<HTMLFormElement>(null), [dirty, setDirty] = useState<string[]>([]);
  // Sections 60 and 61: suggested words go into the keyword list being edited (marked unsaved), and Try a message reads it.
  const keywordsRef = useRef<HTMLTextAreaElement>(null), [suggesting, setSuggesting] = useState(false);
  function addWords(words: string[]) {
    const area = keywordsRef.current;
    if (!area) return;
    const have = keywordLines(keywordsRef), known = new Set(have.map(word => word.toLowerCase()));
    const added = words.filter(word => !known.has(word.toLowerCase()));
    if (!added.length) { toast({ title: 'Those words are already in the keywords' }); return; }
    area.value = [...have, ...added].join('\n');
    setDirty(current => current.includes('Keywords') ? current : [...current, 'Keywords']);
    toast({ title: `${added.length} ${added.length === 1 ? 'word' : 'words'} added`, description: 'Check them, then save the settings.' });
  }
  function changed(event: React.FormEvent<HTMLFormElement>) {
    const card = (event.target as HTMLElement).closest('[data-card]')?.getAttribute('data-card');
    if (card) setDirty(current => current.includes(card) ? current : [...current, card]);
  }
  // Section 66: Undo also puts back the language tabs' marks (a draft's "not checked"), by drawing them afresh from what's saved.
  const [undone, setUndone] = useState(0);
  function undo() { formRef.current?.reset(); setDirty([]); setError(''); setUndone(count => count + 1); }
  useLeaveGuard(dirty.length ? () => window.confirm('Leave without saving your settings?') : null);
  useEffect(() => {
    if (!dirty.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty.length]);
  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    // The photo lists' limits, said here, since the API answers only that the request was refused.
    const languages = helper?.languageWords !== undefined ? WORD_LANGUAGES : [WORD_LANGUAGES[0]];
    if (helper) for (const language of languages) for (const [name, label] of [['listCargo', 'Cargo'], ['listAccident', 'Accident'], ['listTruck', 'Our truck']] as const) {
      const list = lines(form, name + language.suffix);
      if (list.length > PHOTO_LIST_LINES || list.some(line => line.length > PHOTO_LINE_LENGTH)) { setError(`Keep the ${label} photo list${language.suffix ? ` in ${language.name}` : ''} to ${PHOTO_LIST_LINES} lines of up to ${PHOTO_LINE_LENGTH} characters each.`); return; }
    }
    // Section 66: the Russian and Kyrgyz words, sent only when the API sends them (an older one refuses the field).
    const wordsIn = (suffix: string, lang: 'ru' | 'ky') => ({ pinText: String(form.get(`pinText${suffix}`) ?? ''), accidentSteps: String(form.get(`accidentSteps${suffix}`) ?? ''),
      photoLists: { CARGO: lines(form, `listCargo${suffix}`), AUTO_LIABILITY: lines(form, `listAccident${suffix}`), OWN_EQUIPMENT: lines(form, `listTruck${suffix}`) },
      unchecked: JSON.parse(String(form.get(`unchecked_${lang}`) ?? '[]')) as string[] });
    setPending(true); setError('');
    try {
      await mutate('claim-reports/settings', 'PATCH', { version: data.settings.version, keywords: String(form.get('keywords') ?? '').split('\n').map(line => line.trim()).filter(Boolean),
        keywordsOn: form.get('keywordsOn') === 'on', autoDriverGroups: form.get('autoDriverGroups') === 'on', driverPattern: String(form.get('driverPattern') ?? ''),
        ...(helper ? { askKeyword: form.get('askKeyword') === 'on', askKind: form.get('askKind') === 'on', askFollowUp: form.get('askFollowUp') === 'on', showStatus: form.get('showStatus') === 'on',
          pinOn: form.get('pinOn') === 'on', pinText: String(form.get('pinText') ?? ''), accidentSteps: String(form.get('accidentSteps') ?? ''),
          photoLists: { CARGO: lines(form, 'listCargo'), AUTO_LIABILITY: lines(form, 'listAccident'), OWN_EQUIPMENT: lines(form, 'listTruck') },
          ...(helper.languageWords !== undefined ? { languageWords: { ru: wordsIn('_ru', 'ru'), ky: wordsIn('_ky', 'ky') } } : {}) } : {}) });
      toast({ title: 'Settings saved' }); setDirty([]); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the settings.')); }
    finally { setPending(false); }
  }
  const driverGroups = <Card data-card="New driver groups"><CardHeader title="New driver groups" /><CardBody className="space-y-4">
    <Checkbox name="autoDriverGroups" label="Turn on new driver groups by themselves" defaultChecked={data.settings.autoDriverGroups} description="They wait for you to confirm the driver and truck. Other new groups stay off." />
    <Input name="driverPattern" label="A driver group’s name looks like" width="full" required defaultValue={data.settings.driverPattern} hint="Use <number> for the truck and <driver> for the driver. Unit, Truck or # before the number is fine, and an MC in brackets at the end, like (Saur Trans Inc), sets the group’s MC when it’s on the list." />
  </CardBody></Card>;
  return <div className="space-y-6">
    <PageCrumb label="Groups and keywords" />
    <PageHeader title="Groups and keywords" description="Where the bot looks for claim reports, whose group each one is, and the words that make a message a possible claim." />
    {!data.telegramEnabled && <Alert tone="warning" title="Telegram isn’t set up"><p>The bot isn’t connected in this workspace.</p></Alert>}
    {!!waiting.length && <Alert tone="info" title={`${waiting.length} new driver ${waiting.length === 1 ? 'group' : 'groups'} to confirm`}><p>Turned on by themselves because their names look like driver groups. Check the driver and truck.</p></Alert>}
    {!!notPinned.length && <Alert tone="info" title={`Not pinned in ${notPinned.length} ${notPinned.length === 1 ? 'group' : 'groups'}`}><p>Make the bot an admin with Pin messages in {notPinned.length === 1 ? 'that group' : 'those groups'}, then Pin again.</p></Alert>}
    {/* Section 57: the groups across the page, the settings in cards below, and one save bar while anything changed. */}
    <Card>
      <CardHeader title="Groups the bot is in" description={`One group per driver. Reports from a driver’s group start with that driver and truck. A group shows here once someone adds ${data.botUsername ? `@${data.botUsername}` : 'the bot'}.`} />
      <Table caption="Telegram groups for claims" className="mt-3 border-t border-border" rows={inGroups} rowKey={chat => chat.id} columns={[
        { key: 'group', label: 'Group', primary: true, cell: chat => <>{chat.title ?? 'Untitled group'}<span className="block text-[13px] text-muted-foreground">{reportCount(chat.reports)}</span>
          {/* Section 65: for 7 days after it took over an earlier group with the same name. */}
          {chat.continuedAt && <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium leading-5 text-foreground">Continues the earlier group{chat.earlierLeftAt && <> · left <LocalTime iso={chat.earlierLeftAt} format="monthDay" /></>}</span>
            <Button size="sm" variant="link" onClick={() => setSeparating(chat)}>Not the same group?</Button></span>}
          {/* Looks like a group the bot left (same name): nothing moves until the claims manager says Continue it. */}
          {chat.looksLikeLeftAt && <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium leading-5 text-foreground">Looks like the earlier group · left <LocalTime iso={chat.looksLikeLeftAt} format="monthDay" /></span>
            <Button size="sm" variant="outline" disabled={!!deciding} onClick={() => void decide(chat, 'continue')}>{deciding === chat.id + 'continue' ? 'Continuing…' : 'Continue it'}</Button>
            <Button size="sm" variant="ghost" disabled={!!deciding} onClick={() => void decide(chat, 'not-same')}>Not the same</Button></span>}</> },
        { key: 'who', label: 'Driver and truck', cell: chat => chat.purpose === 'DRIVER' ? <>{chat.driverName}<span className="block text-[13px] text-muted-foreground">{[chat.truckNumber ? `Truck ${chat.truckNumber}` : null, chat.mc, chat.driverId === undefined ? null : chat.driverId ? null : 'not linked to Safety yet', chat.confirmedAt ? null : 'from the group name, not confirmed'].filter(Boolean).join(' · ')}</span></>
          : chat.purpose === 'OTHER' ? <span className="text-muted-foreground">Not a driver’s group</span> : <span className="text-muted-foreground">—</span> },
        // Section 66: the language the bot learned from the driver, shown and never picked (an older API sends none: no column).
        ...(data.chats.some(chat => chat.language !== undefined) ? [{ key: 'language', label: 'Language', cell: (chat: ClaimGroups['chats'][number]) => chat.purpose !== 'DRIVER' ? <span className="text-muted-foreground">—</span>
          : chat.language ? <>{LANGUAGE_NAMES[chat.language]}<span className="block text-[13px] text-muted-foreground">{chat.languageAt ? <>Learned <LocalTime iso={chat.languageAt} format="monthDay" /></> : 'Learned'}
            {chat.language === 'ky' && !data.settings.kyrgyzChecked ? ' · the bot uses Russian until its Kyrgyz is checked' : ''}</span></>
          : <><Badge label="Not known yet" /><span className="block text-[13px] text-muted-foreground">English with Russian until the driver writes</span></> }] : []),
        { key: 'on', label: 'Claim reports', cell: chat => chat.enabled ? <Badge label="On" tone="success" /> : <Badge label="Off" /> },
        ...(helper?.pinOn ? [{ key: 'pin', label: 'Pinned message', cell: (chat: ClaimGroups['chats'][number]) => !chat.enabled || chat.leftAt ? <span className="text-muted-foreground">—</span>
          : <div className="flex flex-wrap items-center gap-2">{chat.pinState === 'PINNED' ? <Badge label="Pinned" tone="success" /> : chat.pinState === 'POSTED' ? <Badge label="Posted, not pinned" tone="warning" /> : <Badge label="Not posted" />}
            {chat.pinState !== 'PINNED' && <Button size="sm" variant="outline" disabled={!!pinning} onClick={() => void pinAgain(chat.id)}>{pinning === chat.id ? 'Pinning…' : 'Pin again'}</Button>}</div> }] : []),
        { key: 'actions', label: 'Actions', srOnly: true, align: 'right', cell: chat => <Button size="sm" variant={chat.enabled && chat.purpose === 'DRIVER' && !chat.confirmedAt ? 'default' : 'outline'} onClick={() => setEditing(chat)}>
          {chat.enabled && chat.purpose === 'DRIVER' && !chat.confirmedAt ? 'Confirm' : 'Edit'}</Button> },
      ]} empty={<EmptyState compact title={leftGroups.length ? 'The bot isn’t in any group now' : 'No groups yet'} description="Add the bot to a truck or team group; it shows here." />} />
      {/* Section 65: groups the bot left, folded at the end. Nothing is deleted; adding the bot back brings a group back above. */}
      {!!leftGroups.length && <>
        <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/50 px-4 py-3 text-sm font-medium sm:px-5">
          <span>Groups the bot left ({leftGroups.length})</span>
          <Button size="sm" variant="ghost" aria-expanded={showLeft} aria-controls="groups-the-bot-left" onClick={() => setShowLeft(value => !value)}>{showLeft ? 'Hide' : 'Show'}</Button>
        </div>
        {showLeft && <div id="groups-the-bot-left"><Table caption="Groups the bot left" className="border-t border-border" rows={leftGroups} rowKey={chat => chat.id} columns={[
          { key: 'group', label: 'Group', primary: true, cell: chat => <>{chat.title ?? 'Untitled group'}<span className="block text-[13px] text-muted-foreground">{reportCount(chat.reports)}</span></> },
          { key: 'who', label: 'Driver and truck', cell: chat => chat.purpose === 'DRIVER' ? [chat.driverName, chat.truckNumber ? `Truck ${chat.truckNumber}` : null, chat.mc].filter(Boolean).join(' · ')
            : <span className="text-muted-foreground">{chat.purpose === 'OTHER' ? 'Not a driver’s group' : '—'}</span> },
          { key: 'left', label: 'Left', cell: chat => <LocalTime iso={chat.leftAt} format="date" /> },
          // Still editable (the user's decision 2026-12-09), so a wrong driver, truck or MC is fixed before a returning group takes it over.
          { key: 'actions', label: 'Actions', srOnly: true, align: 'right', cell: chat => <Button size="sm" variant="outline" onClick={() => setEditing(chat)}>Edit</Button> },
        ]} /></div>}
      </>}
    </Card>
    <form ref={formRef} onSubmit={saveSettings} onInput={changed} onChange={changed} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card data-card="Keywords"><CardHeader title="Keywords" /><CardBody className="space-y-4">
          <Checkbox name="keywordsOn" label="Look for keywords" defaultChecked={data.settings.keywordsOn} />
          <Textarea ref={keywordsRef} name="keywords" label="Keywords, one per line" rows={6} defaultValue={data.settings.keywords.join('\n')}
            hint="Add * to find every ending: авари* finds авария, аварию, аварии. Without *, only that exact word. At least 3 letters before *. Any capitals. A message with one is kept as a possible claim." />
          <Button type="button" variant="outline" size="sm" onClick={() => setSuggesting(true)}>Add suggested words</Button>
          <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-muted-foreground"><li>Always on: /claim at the start of a message or photo caption</li><li>A reply of /claim, or /claim R-0031 to add to a report</li><li>#claim anywhere in a message, and #R-0031 to add to one</li>{helper && <li>A reply to the bot’s report message adds to that report</li>}</ul>
        </CardBody></Card>
        {/* Section 64: beside Keywords from 1024px, below it on a phone. */}
        {keywordResults && <KeywordResultsCard results={keywordResults} />}
        <TryMessageCard keywords={() => keywordLines(keywordsRef)} claude={!!data.claude?.on} keywordsOn={() => (formRef.current?.elements.namedItem('keywordsOn') as HTMLInputElement | null)?.checked ?? true} />
        {data.claude && <ClaudeReadsCard claude={data.claude} />}
        {/* Half-width cards go in pairs: New driver groups fills the place beside What the bot does when the full-width
            Photos that help would otherwise leave it empty. */}
        {helper ? <HelperFields key={undone} settings={helper} drafting={!!data.claude?.translateOn} beforePhotos={!!keywordResults === !!data.claude ? driverGroups : null} afterAll={!!keywordResults === !!data.claude ? null : driverGroups} /> : driverGroups}
      </div>
      <Notice message={error} error /><PendingHint pending={pending} />
      {dirty.length > 0 && <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-4 py-3 shadow-md sm:px-5">
        <span className="text-sm">Unsaved changes in {dirty.join(', ')}</span>
        <span className="flex gap-2"><Button type="button" variant="ghost" disabled={pending} onClick={undo}>Undo changes</Button><Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</Button></span>
      </div>}
    </form>
    {editing && <GroupDialog chat={editing} mcs={data.mcs} onClose={() => setEditing(null)} />}
    {separating && <SeparateDialog chat={separating} onClose={() => setSeparating(null)} />}
    {suggesting && <SuggestedWordsDialog onAdd={addWords} onClose={() => setSuggesting(false)} />}
  </div>;
}
/** Section 53: what the bot asks and says in the groups, the photos that help for each kind, the accident first steps and the pinned how-to (section 57: as cards). */
function HelperFields({ settings, drafting, beforePhotos, afterAll }: { settings: HelperSettings; drafting: boolean; beforePhotos: ReactNode; afterAll: ReactNode }) {
  const toast = useToast();
  // Section 66: the claims manager's words in English, Russian and Kyrgyz, one tab each (all kept in the form). Only with an API that sends them.
  const languages = settings.languageWords !== undefined, boxes = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [unchecked, setUnchecked] = useState<Record<'ru' | 'ky', string[]>>({ ru: settings.languageWords?.ru?.unchecked ?? [], ky: settings.languageWords?.ky?.unchecked ?? [] });
  const [draftingField, setDraftingField] = useState<string | null>(null);
  const touched = (name: string) => boxes.current[name]?.dispatchEvent(new Event('input', { bubbles: true }));
  async function draft(lang: 'ru' | 'ky', field: string, name: string) {
    const box = boxes.current[name];
    if (!box || draftingField) return;
    if (box.value.trim() && !window.confirm('Replace what’s in the box with Claude’s draft?')) return;
    // The API drafts from up to 1,200 characters of English, more than a valid list or pinned message holds.
    const english = boxes.current[name.replace(/_(ru|ky)$/, '')]?.value ?? '';
    if (english.length > 1200) { toast({ title: 'The English is too long to draft from', description: 'Shorten it first: a photo list takes 8 lines of up to 120 characters, the pinned message 600 characters.', tone: 'danger' }); return; }
    setDraftingField(name);
    try {
      const result = await mutate<{ text: string; shortened?: boolean }>('claim-reports/settings/draft', 'POST', { language: lang, field, english: english || undefined });
      box.value = result.text; touched(name);
      setUnchecked(current => ({ ...current, [lang]: [...new Set([...current[lang], field])] }));
      toast(result.shortened ? { title: 'Drafted by Claude, but cut short', description: 'Claude’s words were longer than the box takes, so the end was cut. Shorten it so it reads whole, then save.', tone: 'danger' }
        : { title: 'Drafted by Claude', description: 'Read it, change what’s wrong, then save. It shows as not checked until someone who reads the language marks it checked.' });
    } catch (failure) { toast({ title: errorMessage(failure, 'Claude couldn’t draft it just now.'), tone: 'danger' }); }
    finally { setDraftingField(null); }
  }
  function checked(lang: 'ru' | 'ky', field: string, name: string) { setUnchecked(current => ({ ...current, [lang]: current[lang].filter(item => item !== field) })); touched(name); }
  const panel = (language: typeof WORD_LANGUAGES[number]) => {
    const lang = language.key, own = lang === 'en' ? null : settings.languageWords?.[lang] ?? {}, suffix = language.suffix;
    const list = (kind: Exclude<ReportKind, 'OTHER'>) => (own ? own.photoLists?.[kind] ?? [] : settings.photoLists[kind] ?? []).join('\n');
    const box = (name: string, field: string | null, props: React.ComponentProps<typeof Textarea>) => {
      const full = name + suffix, isDraft = !!(lang !== 'en' && field && unchecked[lang].includes(field));
      return <div className="space-y-1.5">
        <Textarea {...props} name={full} ref={(element: HTMLTextAreaElement | null) => { boxes.current[full] = element; }}
          placeholder={lang === 'en' ? props.placeholder : 'Empty: the English is used'} />
        {isDraft && <div className="flex flex-wrap items-center gap-2"><Badge label="Drafted by Claude · not checked" tone="warning" />
          <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => checked(lang as 'ru' | 'ky', field!, full)}>Mark as checked</Button></div>}
        {lang !== 'en' && field && drafting && <Button type="button" size="sm" variant="outline" disabled={!!draftingField} onClick={() => void draft(lang as 'ru' | 'ky', field, full)}>
          {draftingField === full ? 'Drafting…' : 'Draft with Claude'}</Button>}
      </div>;
    };
    const named = (card: string) => lang === 'en' ? card : `${card} · ${language.name}`;
    return <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      {lang === 'ky' && !settings.kyrgyzChecked && <Alert tone="warning" title="Kyrgyz not checked yet" className="lg:col-span-2"><p>Until the bot’s own Kyrgyz is checked by someone who writes Kyrgyz, Kyrgyz groups get Russian, these words included. Turning Kyrgyz on means checking these boxes too.</p></Alert>}
      <Card data-card={named('Photos that help')} className="lg:col-span-2"><CardHeader title={named('Photos that help')} description={lang === 'en' ? 'Shown after someone taps what happened. Keep each list short: four or five lines.' : `Shown in groups whose driver writes ${language.name}. A list left empty shows the English one.`} /><CardBody>
        <div className="grid gap-4 md:grid-cols-3">
          {box('listCargo', 'CARGO', { label: '📦 Cargo', rows: 5, defaultValue: list('CARGO') })}
          {box('listAccident', 'AUTO_LIABILITY', { label: '💥 Accident', rows: 5, defaultValue: list('AUTO_LIABILITY') })}
          {box('listTruck', 'OWN_EQUIPMENT', { label: '🔧 Our truck', rows: 5, defaultValue: list('OWN_EQUIPMENT') })}
        </div>
      </CardBody></Card>
      <Card data-card={named('Accident first steps')}><CardHeader title={named('Accident first steps')} /><CardBody>
        {/* Never drafted by Claude: safety instructions, written by people and approved by the adviser. */}
        {box('accidentSteps', null, { label: 'First steps', optional: true, rows: 5, maxLength: 400, defaultValue: own ? own.accidentSteps ?? '' : settings.accidentSteps ?? '',
          hint: lang === 'en' ? 'Shown first when someone taps Accident. Your company’s words; leave it empty to show none. Have your adviser approve it.' : 'Written by a person, never drafted by Claude. Have your adviser approve it in every language.' })}
      </CardBody></Card>
      <Card data-card={named('Pinned message')}><CardHeader title={named('Pinned message')} /><CardBody className="space-y-4">
        {lang === 'en' && <Checkbox name="pinOn" label="Pin it in groups turned on for claims" defaultChecked={settings.pinOn} />}
        {box('pinText', 'pinText', { label: 'Message', rows: 6, maxLength: 600, defaultValue: own ? own.pinText ?? '' : settings.pinText,
          hint: lang === 'en' ? 'Posted and pinned by the bot in each group when it’s turned on for claims. Changing it changes the message in every group where the bot posted it.'
            : lang === 'ru' ? 'Pinned in Russian groups, and under the English while a group’s language isn’t known yet.' : 'Pinned in Kyrgyz groups once the bot’s Kyrgyz is checked.' })}
        {lang !== 'en' && <input type="hidden" name={`unchecked_${lang}`} value={JSON.stringify(unchecked[lang])} />}
      </CardBody></Card>
    </div>;
  };
  return <>
    <Card data-card="What the bot does"><CardHeader title="What the bot does in the groups" /><CardBody className="space-y-4">
      <Checkbox name="askKeyword" label="Ask “Is this a claim?” about a keyword message" defaultChecked={settings.askKeyword} description="With New claim, Add to an open report and Not a claim. At most once every 10 minutes in a group." />
      <Checkbox name="askKind" label="Ask “What happened?” on a new report" defaultChecked={settings.askKind} description="And show what photos help for that kind." />
      <Checkbox name="askFollowUp" label="Ask about photos sent soon after a report" defaultChecked={settings.askFollowUp} description="Only for whoever started or added to it, within 30 minutes." />
      <Checkbox name="showStatus" label="Show where a report is on the bot’s message" defaultChecked={settings.showStatus} description="Waiting, Received, Claim opened, Not a claim. Additions get a 👍 instead of a message." />
      {languages && <p className="text-[13px] text-muted-foreground">The bot writes in each driver’s language, learned from what they write (English, Russian or Kyrgyz).</p>}
    </CardBody></Card>
    {beforePhotos}
    {languages ? <div className="lg:col-span-2">
      <Tabs label="Language of these words" keepMounted items={WORD_LANGUAGES.map(language => ({ key: language.key, label: language.label,
        count: language.key === 'en' ? undefined : unchecked[language.key].length || undefined }))} panels={Object.fromEntries(WORD_LANGUAGES.map(language => [language.key, panel(language)]))} />
    </div> : <div className="lg:col-span-2">{panel(WORD_LANGUAGES[0])}</div>}
    {afterAll}
  </>;
}
/** Section 66: the languages of the claims manager's words, and the suffix their boxes' names carry. */
const WORD_LANGUAGES = [{ key: 'en', label: 'English', name: 'English', suffix: '' }, { key: 'ru', label: 'Русский', name: 'Russian', suffix: '_ru' }, { key: 'ky', label: 'Кыргызча', name: 'Kyrgyz', suffix: '_ky' }] as const;
interface SafetyDriver { id: string; name: string; status: string; truck: string | null }
/** Section 57: Safety's approved and cleared drivers, searched by name or truck (GET claim-reports/drivers). */
function DriverPicker({ picked, onPick }: { picked: SafetyDriver | null; onPick: (driver: SafetyDriver | null) => void }) {
  const [query, setQuery] = useState(''), [found, setFound] = useState<SafetyDriver[]>([]), [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle'), [answered, setAnswered] = useState('');
  useEffect(() => {
    if (query.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      setState('loading');
      readApi<{ items: SafetyDriver[] }>(`claim-reports/drivers?q=${encodeURIComponent(query.trim())}`).then(answer => { if (live) { setFound(answer.items); setAnswered(query.trim()); setState('idle'); } }, () => { if (live) setState('failed'); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [query]);
  const short = query.trim().length < 2;
  // Until this query's answer arrives (the 250 ms wait included) it's searching, never "no match".
  const waiting = !short && state !== 'failed' && answered !== query.trim();
  if (picked) return <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
    <span><span className="font-medium">{picked.name}</span><span className="block text-[13px] text-muted-foreground">Linked to Safety{picked.truck ? ` · Truck ${picked.truck}` : ''}</span></span>
    <Button type="button" size="sm" variant="ghost" onClick={() => onPick(null)}>Change</Button></div>;
  return <div className="space-y-2">
    <Input label="Driver" width="full" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or truck" hint="From Safety’s approved and cleared drivers. Reports from this group start with this driver, truck and MC." />
    {waiting && <p role="status" className="text-[13px] text-muted-foreground">Searching…</p>}
    {!short && state === 'failed' && <p role="alert" className="text-[13px] text-destructive">Safety’s drivers couldn’t be searched just now.</p>}
    {!short && !!found.length && <ul className="divide-y divide-border rounded-md border border-border">{found.map(driver => <li key={driver.id}>
      <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => onPick(driver)}>{driver.name}<span className="block text-[13px] text-muted-foreground">{[driver.truck ? `Truck ${driver.truck}` : null, driver.status === 'CLEARED' ? 'Cleared' : 'Approved'].filter(Boolean).join(' · ')}</span></button></li>)}</ul>}
    {!short && !waiting && state === 'idle' && !found.length && <p className="text-[13px] text-muted-foreground">No driver in Safety matches. Type the name instead.</p>}
  </div>;
}
const reportCount = (count: number) => count ? `${count} ${count === 1 ? 'report' : 'reports'}` : 'No reports';

/** Section 65 (GroupNotSameScreen): a group that continued an earlier one with the same name is separated from it again. */
function SeparateDialog({ chat, onClose }: { chat: ClaimGroups['chats'][number]; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function separate() {
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claim-reports/groups/${chat.id}/separate`, 'POST', { version: chat.version }); toast({ title: 'Separated from the earlier group' }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to separate the groups.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} tone="danger" title="Not the same group?" description={chat.title ?? 'Untitled group'} closeLabel="Keep it"
    actions={<Button variant="destructive" onClick={() => void separate()} disabled={pending}>{pending ? 'Separating…' : 'Separate them'}</Button>}>
    <div className="space-y-3">
      <p>This group took over the earlier group with the same name, which the bot left{chat.earlierLeftAt ? <> on <LocalTime iso={chat.earlierLeftAt} format="monthDay" /></> : null}. Separating them:</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>moves the reports from before back to the earlier group, with anything added to them here since;</li>
        <li>clears this group’s driver, truck and MC and turns it off for claims, so you can set it up as a new group;</li>
        <li>keeps reports started here since it came back.</li>
      </ul>
      <Notice message={error} error />
    </div>
  </Dialog>;
}

function GroupDialog({ chat, mcs, onClose }: { chat: ClaimGroups['chats'][number]; mcs: ClaimGroups['mcs']; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [purpose, setPurpose] = useState<'DRIVER' | 'OTHER'>(chat.purpose ?? 'DRIVER'), [enabled, setEnabled] = useState(chat.enabled || !chat.purpose);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  // Section 57: Safety's driver (picked), or a typed name for one Safety hasn't added (typing). An older API sends no driverId: typing.
  const [picked, setPicked] = useState<SafetyDriver | null>(chat.driverId && chat.driverName ? { id: chat.driverId, name: chat.driverName, status: '', truck: chat.truckNumber } : null);
  const [typing, setTyping] = useState(chat.driverId === undefined || (!chat.driverId && !!chat.driverName)), [truck, setTruck] = useState(chat.truckNumber ?? '');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    if (purpose === 'DRIVER' && !typing && !picked) { setError('Choose the driver from Safety, or type the name instead.'); return; }
    setPending(true); setError('');
    try {
      await mutate(`claim-reports/groups/${chat.id}`, 'PATCH', { version: chat.version, enabled, purpose,
        ...(purpose === 'DRIVER' ? typing ? { driverName: String(form.get('driverName') ?? ''), truckNumber: truck, ...(chat.driverId !== undefined ? { driverId: null } : {}) }
          : { driverId: picked!.id, driverName: picked!.name, truckNumber: truck } : {}),
        mcId: String(form.get('mcId') ?? '') || null });
      toast({ title: 'Group saved' }); onClose(); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'Unable to save the group.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={chat.title ?? 'Group'} description="Reports from a driver’s group start with this driver and truck. Earlier reports and claims keep who it was then."
    actions={<Button type="submit" form="claim-group" disabled={pending}>{pending ? 'Saving…' : chat.confirmedAt ? 'Save' : 'Confirm'}</Button>}>
    <form id="claim-group" onSubmit={submit} className="space-y-4">
      <RadioGroup name="purpose" label="This group is for" value={purpose} onChange={value => setPurpose(value as 'DRIVER' | 'OTHER')} options={[{ value: 'DRIVER', label: 'One driver' },
        { value: 'OTHER', label: 'Something else', description: 'A team or office group: reports from it name no driver.' }]} />
      {purpose === 'DRIVER' && <div className="space-y-4">
        {typing ? <div className="space-y-1"><Input name="driverName" label="Driver" required maxLength={120} width="full" defaultValue={chat.driverName ?? ''} hint="Not linked to Safety yet. The group can be linked once Safety adds the driver." />
          <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setTyping(false)}>Choose from Safety’s drivers instead</Button></div>
          : <div className="space-y-1"><DriverPicker picked={picked} onPick={driver => { setPicked(driver); if (driver?.truck) setTruck(driver.truck); }} />
            <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => { setTyping(true); setPicked(null); }}>Not in Safety yet? Type the name instead</Button></div>}
        <Input name="truckNumber" label="Truck number" maxLength={40} width="full" value={truck} onChange={event => setTruck(event.target.value)} hint={!typing && picked?.truck ? 'From the driver’s unit; change it if the group is for another truck.' : undefined} />
      </div>}
      <Select name="mcId" label="MC" optional width="full" defaultValue={chat.mcId ?? ''} placeholder="Not set" options={mcs.map(mc => ({ value: mc.id, label: mc.name }))} />
      <Checkbox label="Take claim reports in this group" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
