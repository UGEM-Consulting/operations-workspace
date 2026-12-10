'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RefreshCw, Upload, VideoOff } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/feedback';
import { Field, Input, inputClass, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { useUnsavedChanges } from '@/components/shell-context';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { fileToBase64 } from '@/lib/files';
import { cn } from '@/lib/utils';
import { evidenceNames, videoLength, type ClaimDetail } from './types';
import { chosenProblem, extensionLabel, receivedFrom, sizeLabel, timeLeft, videoType } from './video-files';

/**
 * Add video (section 72: ClaimVideoChooseScreen … ClaimVideoStoppedPhoneScreen). The browser sends the video straight to the
 * private bucket through an upload the API opened for exactly this file (never through the BFF, which passes 4.5 MB at most),
 * in pieces, so a dropped connection goes on from where it stopped; in development the pieces go through the API. The upload's
 * address lives only in this page's memory. The upload belongs to the claim page, so closing the dialog keeps it going as a row
 * in the card while you stay on the claim; leaving asks first, and stopping ends it.
 */
type Phase = 'uploading' | 'checking' | 'stopped' | 'refused';
interface Active {
  file: File; label: string; duration: number | null; uploadId: string; url: string | null; pieceBytes: number;
  sent: number; phase: Phase; message: string; speed: number;
  /** Storage has the whole file; Try again only asks the API to add it (confirming again is safe). */
  uploaded: boolean;
  /** Stops in a row at the same point: after 3, the message says it may be the storage rule, not the connection. */
  stuck: number;
}
type Started = { uploadId: string; url: string | null; pieceBytes: number; local: boolean };
/** Storage answered without saying how much it has (its CORS rule doesn't let the page read Range): going on would send the first piece forever. */
class NoProgress extends Error {}
/** Storage refused the upload itself (it ended, the file is already there, or the address isn't valid): trying again can't help. */
class StorageRefused extends Error {}
const NO_PROGRESS = 'Storage didn’t say how much of the video arrived, so the upload can’t go on. Ask an administrator to check the storage bucket’s CORS rule: it must let this page read the Range header.';
const STORAGE_REFUSED = 'Storage refused this upload: it ended, or the file is already there. Choose the video again to start a new one.';
const STUCK = ' If this keeps happening on a good connection, an administrator should check the storage bucket’s CORS rule (PUT and DELETE from this site).';

/** The video's length, read by the browser from the file's own metadata (display only); null when it can't say within 5 seconds. */
function readDuration(file: File): Promise<number | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file), video = document.createElement('video');
    const done = (seconds: number | null) => { clearTimeout(timer); URL.revokeObjectURL(url); video.removeAttribute('src'); resolve(seconds); };
    const timer = setTimeout(() => done(null), 5000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) && video.duration >= 0 ? Math.min(86_400, Math.round(video.duration)) : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

/**
 * One PUT to the upload's address: 308 with how much storage has, or 200/201 once it has the whole file. A 4xx other than a
 * timeout or rate limit is storage refusing the upload (StorageRefused); anything else may pass.
 */
function put(url: string, headers: Record<string, string>, body: Blob | null, onProgress: (loaded: number) => void, signal: AbortSignal): Promise<{ done: boolean; received: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = event => onProgress(event.loaded);
    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 201) resolve({ done: true, received: Infinity });
      else if (xhr.status === 308) resolve({ done: false, received: receivedFrom(xhr.getResponseHeader('Range')) });
      else if (xhr.status >= 400 && xhr.status < 500 && xhr.status !== 408 && xhr.status !== 429) reject(new StorageRefused());
      else reject(new Error('storage'));
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.onabort = () => reject(new DOMException('Stopped', 'AbortError'));
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}
/** Refusals that are final: a file that isn't a video or the right size (400), a full claim, an upload that ended. Anything else may pass. */
const finalRefusal = (failure: unknown) => failure instanceof ApiError && (failure.status === 400 || (failure.kind === 'conflict' && ['VIDEO_LIMIT', 'UPLOAD_ENDED'].includes(failure.reason?.code ?? '')));

/** onAdded runs once a video is on the claim (the page closes its dialog then). */
export function useVideoUpload(data: ClaimDetail, onAdded?: () => void) {
  const router = useRouter(), toast = useToast(), claimId = data.claim.id;
  const [active, setActive] = useState<Active | null>(null);
  const abort = useRef<AbortController | null>(null), current = useRef<Active | null>(null), added = useRef(onAdded), mounted = useRef(true);
  useEffect(() => { added.current = onAdded; }, [onAdded]);
  const update = useCallback((change: Partial<Active>) => setActive(previous => { const next = previous ? { ...previous, ...change } : previous; current.current = next; return next; }), []);

  /** Asks the API to check the stored file and add it. Safe to repeat: an upload already added answers as before. */
  const confirm = useCallback(async (upload: Active) => {
    update({ phase: 'checking', sent: upload.file.size, uploaded: true, message: '' });
    try {
      await mutate(`claims/${claimId}/videos/uploads/${upload.uploadId}/done`, 'POST');
      current.current = null;
      // Left the claim while it was being checked: it was added all the same; nothing more to show here.
      if (!mounted.current) return;
      setActive(null); added.current?.();
      toast({ title: 'Video added', description: [upload.label, upload.duration !== null ? videoLength(upload.duration) : ''].filter(Boolean).join(' · ') });
      router.refresh();
    } catch (failure) {
      if (!mounted.current) return;
      // The API's reason codes decide, never its words. Not all there yet: Try again asks storage and goes on. Refused: removed, choose
      // it again. Anything else (a passing database error, a rate limit, the connection, a session that ended): the video is stored and
      // Try again only asks to add it.
      if (failure instanceof ApiError && failure.reason?.code === 'NOT_FINISHED') update({ phase: 'stopped', uploaded: false, message: failure.message });
      else if (finalRefusal(failure)) update({ phase: 'refused', message: errorMessage(failure, 'This video wasn’t added. Choose it again.') });
      else update({ phase: 'stopped', message: `The video is uploaded, but adding it didn’t go through (${errorMessage(failure, 'no answer')}). Try again adds it; nothing is sent again.` });
    }
  }, [claimId, router, toast, update]);

  /** Sends what storage doesn't have yet, then asks the API to check and add it. */
  const send = useCallback(async (upload: Active) => {
    if (upload.uploaded) { await confirm(upload); return; }
    const controller = new AbortController(); abort.current = controller;
    const size = upload.file.size;
    let sent = upload.sent;
    const began = Date.now(), from = sent;
    const progress = (bytes: number) => { const seconds = (Date.now() - began) / 1000; update({ sent: bytes, speed: seconds > 1 ? (bytes - from) / seconds : 0 }); };
    update({ phase: 'uploading', message: '' });
    let stalled = 0;
    try {
      if (upload.url) {
        // Going on after a stop: ask storage how much it has (only the browser holds the address).
        if (sent > 0) { const status = await put(upload.url, { 'Content-Range': `bytes */${size}` }, null, () => undefined, controller.signal); sent = status.done ? size : status.received; progress(sent); }
        while (sent < size) {
          const end = Math.min(sent + upload.pieceBytes, size), start = sent;
          const answer = await put(upload.url, { 'Content-Range': `bytes ${start}-${end - 1}/${size}` }, upload.file.slice(start, end), loaded => progress(start + loaded), controller.signal);
          // A piece storage took but whose progress the page can't read comes back as nothing received: stop after two, never loop.
          if (!answer.done && answer.received <= start) { if (++stalled >= 2) throw new NoProgress(); } else stalled = 0;
          sent = answer.done ? size : answer.received;
          progress(sent);
        }
      } else {
        // Development: pieces through the API, about 3 MB each.
        while (sent < size) {
          const end = Math.min(sent + upload.pieceBytes, size);
          if (controller.signal.aborted) throw new DOMException('Stopped', 'AbortError');
          sent = (await mutate<{ received: number }>(`claims/${claimId}/videos/uploads/${upload.uploadId}/piece`, 'POST', { offset: sent, data: await fileToBase64(upload.file.slice(sent, end)) })).received;
          progress(sent);
        }
      }
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === 'AbortError') return;
      if (failure instanceof StorageRefused || finalRefusal(failure)) {
        // Nothing more can go to this upload: end its record (what arrived is removed) and say why.
        void mutate(`claims/${claimId}/videos/uploads/${upload.uploadId}/cancel`, 'POST').catch(() => undefined);
        update({ phase: 'refused', sent, message: failure instanceof StorageRefused ? STORAGE_REFUSED : errorMessage(failure, STORAGE_REFUSED) });
        return;
      }
      const stuck = sent === upload.sent ? upload.stuck + 1 : 1;
      update({ phase: 'stopped', sent, stuck, message: failure instanceof NoProgress ? NO_PROGRESS
        : `The upload stopped at ${sizeLabel(sent)}. The connection dropped or the screen locked. Try again goes on from where it stopped.${stuck >= 3 ? STUCK : ''}` });
      return;
    }
    await confirm({ ...upload, sent: size });
  }, [claimId, confirm, update]);

  /** Opens the upload with the API, then starts sending. Returns a message when it couldn't start. */
  async function start(file: File, item: string | undefined, name: string | undefined, duration: number | null): Promise<string> {
    try {
      const started = await mutate<Started>(`claims/${claimId}/videos/uploads`, 'POST', { contentType: videoType(file), byteSize: file.size, ...(duration !== null ? { durationSeconds: duration } : {}), item, name });
      const upload: Active = { file, label: name || file.name, duration, uploadId: started.uploadId, url: started.url, pieceBytes: started.pieceBytes, sent: 0, phase: 'uploading', message: '', speed: 0, uploaded: false, stuck: 0 };
      setActive(upload); current.current = upload;
      void send(upload);
      return '';
    } catch (failure) { return errorMessage(failure, 'The upload couldn’t start. Try again in a few minutes.'); }
  }
  const retry = () => { if (current.current) void send(current.current); };

  /** Stops it: the browser ends the upload in storage (it alone has the address), then the API removes what arrived. */
  const stop = useCallback(() => {
    const upload = current.current;
    abort.current?.abort();
    setActive(null); current.current = null;
    if (!upload) return;
    if (upload.url) void fetch(upload.url, { method: 'DELETE' }).catch(() => undefined);
    void mutate(`claims/${claimId}/videos/uploads/${upload.uploadId}/cancel`, 'POST').catch(() => undefined);
  }, [claimId]);
  const clear = () => { setActive(null); current.current = null; };

  // Leaving the claim mid-upload asks first (the shell's links, Back and Forward, and closing the tab); going anyway stops it
  // (ClaimVideoLeaveScreen). While it's being checked nothing asks or stops: the video is stored and is being added.
  const sending = !!active && (active.phase === 'uploading' || active.phase === 'stopped');
  useUnsavedChanges(sending, 'Stop uploading the video? If you leave this claim, the upload stops and nothing is added.');
  // Every minute the page says it's still sending, so an upload a closed tab left behind stops counting toward the limits (5 minutes).
  const uploadId = sending ? active.uploadId : null;
  useEffect(() => {
    if (!uploadId) return;
    const timer = setInterval(() => { void mutate(`claims/${claimId}/videos/uploads/${uploadId}/alive`, 'POST').catch(() => undefined); }, 60_000);
    return () => clearInterval(timer);
  }, [claimId, uploadId]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; if (current.current && (current.current.phase === 'uploading' || current.current.phase === 'stopped')) stop(); };
  }, [stop]);
  return { active, start, retry, stop, clear };
}
export type VideoUpload = ReturnType<typeof useVideoUpload>;

const percent = (active: Active) => Math.floor((active.sent / (active.file.size || 1)) * 100);
const progressLabel = (active: Active) => `${sizeLabel(active.sent)} of ${sizeLabel(active.file.size)}`;

/** The chosen video: a dark tile with its length, its name, size and what it shows. */
function Chosen({ file, meta, bad, onChange }: { file: File; meta: string; bad?: boolean; onChange?: () => void }) {
  return <div className={cn('grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border p-3', bad ? 'border-danger' : 'border-border')}>
    <span aria-hidden="true" className={cn('grid aspect-video place-items-center rounded-sm', bad ? 'border border-dashed border-border text-muted-foreground' : 'bg-slate-800 text-white')}>{bad ? <VideoOff className="size-4" /> : <Play className="size-4" />}</span>
    <span className="min-w-0 text-sm"><span className="block break-words font-medium">{file.name}</span><span className="block text-[13px] text-muted-foreground">{meta}</span></span>
    {onChange ? <Button type="button" size="sm" variant="ghost" onClick={onChange}>Change</Button> : <span />}
  </div>;
}

/** Add a video, then its progress, a stop with Try again, or what refused it. */
export function VideoDialog({ data, video, onClose }: { data: ClaimDetail; video: VideoUpload; onClose: () => void }) {
  const limits = data.videoUpload!, full = limits.added >= limits.maxVideos;
  const { active } = video;
  const [file, setFile] = useState<File | null>(null), [duration, setDuration] = useState<number | null>(null);
  const [item, setItem] = useState(() => data.evidence.find(entry => entry.item === 'PHOTOS')?.item ?? ''), [name, setName] = useState('');
  const [problem, setProblem] = useState(''), [error, setError] = useState(''), [starting, setStarting] = useState(false), [confirmStop, setConfirmStop] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function choose(chosen: File | undefined) {
    setError(''); setFile(chosen ?? null); setDuration(null);
    if (!chosen) { setProblem(''); return; }
    setProblem(chosenProblem(chosen, limits.maxBytes));
    if (videoType(chosen)) setDuration(await readDuration(chosen));
  }
  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file || problem || starting || full) return;
    setStarting(true); setError('');
    const why = await video.start(file, item || undefined, name.trim() || undefined, duration);
    setStarting(false);
    if (why) setError(why);
  }
  const description = `${data.claim.numberLabel}${data.claim.mc ? ` · ${data.claim.mc}` : ''}`;
  if (active) {
    const meta = [sizeLabel(active.file.size), active.duration !== null ? videoLength(active.duration) : '', active.label !== active.file.name ? active.label : ''].filter(Boolean).join(' · ');
    const left = active.phase === 'uploading' ? timeLeft(active.file.size - active.sent, active.speed) : '';
    const stopping = confirmStop && active.phase !== 'refused';
    return <Dialog open onClose={onClose} title="Adding a video" description={description} protectChanges={false} closeLabel={active.phase === 'refused' ? 'Close' : 'Close and keep going'}
      actions={stopping ? undefined : active.phase === 'stopped' ? <div className="flex flex-col-reverse gap-3 sm:flex-row"><Button type="button" variant="outline" onClick={() => setConfirmStop(true)}>Cancel upload</Button><Button type="button" onClick={video.retry}><RefreshCw aria-hidden="true" className="size-4" />Try again</Button></div>
        : active.phase === 'refused' ? <Button type="button" variant="outline" onClick={() => { video.clear(); setFile(null); }}>Choose another</Button>
        : <Button type="button" variant="outline" disabled={active.phase === 'checking'} onClick={() => setConfirmStop(true)}>Cancel upload</Button>}>
      <div className="space-y-4">
        <Chosen file={active.file} meta={meta} bad={active.phase === 'refused'} />
        {active.phase !== 'refused' && <Progress label={active.phase === 'stopped' ? 'Stopped' : active.phase === 'checking' ? 'Uploaded' : 'Uploading'} value={active.phase === 'checking' ? 100 : percent(active)} max={100} valueLabel={progressLabel(active)} />}
        {stopping ? <Alert tone="warning" title="Stop uploading the video?">
          <p>It’s {percent(active)}% uploaded ({progressLabel(active)}). If you stop, nothing is added and you would choose the video again.</p>
          <div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => setConfirmStop(false)}>Keep uploading</Button><Button type="button" variant="destructive" onClick={() => { setConfirmStop(false); video.stop(); onClose(); }}>Stop uploading</Button></div>
        </Alert>
          : active.phase === 'stopped' ? <Alert tone="danger" title={active.uploaded ? 'The video is uploaded but not added yet.' : `The upload stopped at ${sizeLabel(active.sent)}.`}><p>{active.message}</p></Alert>
          : active.phase === 'refused' ? <Alert tone="danger" title="This video wasn’t added."><p>{active.message}</p></Alert>
          : <p role="status" className="text-[13px] text-muted-foreground">{active.phase === 'checking' ? 'Checking the video and adding it to the claim. This takes a few seconds.'
            : `${left ? `${left[0].toUpperCase()}${left.slice(1)}. ` : ''}You can close this window: the upload goes on in the card while you stay on this claim. On a phone, keep the screen on.`}</p>}
      </div>
    </Dialog>;
  }
  return <Dialog open onClose={onClose} busy={starting} title="Add a video" description={description}
    actions={<Button type="submit" form="claim-video" disabled={starting || !file || !!problem || full}><Upload aria-hidden="true" className="size-4" />{starting ? 'Starting…' : 'Upload'}</Button>}>
    <form id="claim-video" className="space-y-4" onSubmit={event => void upload(event)}>
      {full && <Alert tone="warning" title={`This claim has ${limits.maxVideos} videos added here`}><p>That’s the most for one claim. Remove one you don’t need to add another. Videos from Telegram don’t count toward this.</p></Alert>}
      {/* A rate confirmation is a document, so it's offered in Add only. */}
      <Select name="item" label="What it shows" optional width="full" placeholder="Something else" value={item} onChange={event => setItem(event.target.value)}
        options={data.evidence.map(entry => ({ value: entry.item, label: evidenceNames[entry.item] }))} />
      <Input name="name" label="Name" optional maxLength={160} width="full" hint="For example: Unloading at the dock." value={name} onChange={event => setName(event.target.value)} />
      <Field id="claim-video-input" label="Video" hint={`One MP4 or MOV, up to ${sizeLabel(limits.maxBytes)}. On a phone, a video from the camera roll or a new one from the camera.`} error={problem}>
        {file ? <Chosen file={file} meta={[sizeLabel(file.size), duration !== null ? videoLength(duration) : '', extensionLabel(file.name)].filter(Boolean).join(' · ')} bad={!!problem} onChange={() => input.current?.click()} />
          : null}
        <input ref={input} id="claim-video-input" type="file" accept="video/mp4,video/quicktime,.mp4,.mov" className={cn(file && 'sr-only', !file && inputClass, !file && 'h-auto py-2')}
          onChange={event => void choose(event.target.files?.[0])} />
      </Field>
      <p className="text-[13px] text-muted-foreground">It goes straight to the workspace’s private storage, the same place as the claim’s photos. Keep this page open until it’s added.</p>
      <Notice message={error} error />
    </form>
  </Dialog>;
}

/** While the dialog is closed, the upload shows as the first row of Photos and files, with its progress and Cancel (ClaimVideoInCardScreen). */
export function UploadingRow({ video, onOpen }: { video: VideoUpload; onOpen: () => void }) {
  const { active } = video;
  if (!active) return null;
  const title = active.phase === 'stopped' ? (active.uploaded ? 'Uploaded, not added yet' : `Stopped at ${sizeLabel(active.sent)}`) : active.phase === 'checking' ? 'Checking the video' : active.phase === 'refused' ? 'Not added' : `Uploading · ${progressLabel(active)}`;
  return <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-2.5 text-sm">
    <span className="flex min-w-0 items-center gap-2"><Upload aria-hidden="true" className="size-4 shrink-0" /><span className="min-w-0">{active.label}
      <span className="block text-[13px] text-muted-foreground">{title}{active.phase === 'uploading' && timeLeft(active.file.size - active.sent, active.speed) ? ` · ${timeLeft(active.file.size - active.sent, active.speed)}` : ''}</span></span></span>
    <Button size="sm" variant="ghost" onClick={onOpen}>{active.phase === 'stopped' ? 'Try again' : active.phase === 'refused' ? 'See why' : 'Cancel'}</Button>
    {active.phase !== 'refused' && <Progress compact className="col-span-2" label={`Uploading ${active.label}`} value={percent(active)} max={100} valueLabel={false} />}
  </li>;
}
