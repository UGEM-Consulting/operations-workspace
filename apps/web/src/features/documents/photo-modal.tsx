'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Download, RotateCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrivateImage } from '@/components/ui/private-image';
import { errorMessage, mutate } from '@/lib/client-api';
import { cn } from '@/lib/utils';

/**
 * A photo, or (section 54) a claim's video: src then asks the API for a link that plays it for a few minutes, and download for
 * one that saves it. Videos play from private storage, since the BFF can't pass a file that large.
 */
export interface ViewablePhoto { src: string; title: string; meta?: string; alt: string; video?: { download: string; name: string } }

/** Asks the API for a video's link (a POST: the first one fetches the video from Telegram): { url }, or the API's words for why not. */
async function videoLink(src: string): Promise<string> {
  for (let tries = 0; ; tries++) {
    let answer: { url?: string; pending?: boolean; retryIn?: number };
    try { answer = await mutate<{ url?: string; pending?: boolean; retryIn?: number }>(src.replace(/^\/api\/backend\//, ''), 'POST'); }
    catch (error) { throw new Error(errorMessage(error, '')); }
    if (typeof answer.url === 'string') return answer.url;
    if (!answer.pending) throw new Error('The video couldn’t be opened. Try again in a moment.');
    if (tries >= 40) throw new Error('The video is still coming from Telegram. Try again in a moment.');
    await new Promise(resolve => setTimeout(resolve, Math.min(Math.max(answer.retryIn ?? 3, 1), 10) * 1000));
  }
}
/**
 * Asks for a video's link, then plays it. Shown as soon as the link arrives, with the video's own controls: an iPhone loads
 * nothing until Play. A link runs out after some minutes, so an error after it played asks for a new one once and goes on
 * from the same moment.
 */
function VideoFrame({ src, label, onState }: { src: string; label: string; onState: (state: 'shown' | 'failed', message?: string) => void }) {
  const [url, setUrl] = useState<string | null>(null), video = useRef<HTMLVideoElement>(null), resume = useRef<number | null>(null), renewed = useRef(false);
  useEffect(() => {
    let live = true;
    videoLink(src).then(next => { if (live) { setUrl(next); onState('shown'); } }, (error: Error) => { if (live) onState('failed', error.message || undefined); });
    return () => { live = false; };
  }, [src, onState]);
  const failed = () => {
    const at = video.current?.currentTime ?? 0;
    if (renewed.current || !url) { onState('failed'); return; }
    renewed.current = true;
    resume.current = at;
    videoLink(src).then(setUrl, (error: Error) => onState('failed', error.message || undefined));
  };
  return url ? <video ref={video} key={url} src={url} controls playsInline preload="metadata" aria-label={label} onError={failed}
    onLoadedMetadata={() => { if (resume.current !== null && video.current) { video.current.currentTime = resume.current; resume.current = null; void video.current.play().catch(() => undefined); } }}
    onPlaying={() => { renewed.current = false; }} className="mx-auto h-full max-h-full max-w-full rounded-md bg-black" /> : null;
}
/** Saves a video: asks for a download link, then follows it. */
async function downloadVideo(src: string, name: string) {
  const link = document.createElement('a');
  link.href = await videoLink(src); link.download = name; link.rel = 'noopener';
  document.body.append(link); link.click(); link.remove();
}

/**
 * A photo over the page, with arrows between someone's photos. A portal, since photos also show inside application forms. Only photos
 * this person may see are ever listed; the routes still check each one. No download, so ID photos aren't copied around.
 */
/** What a photo that didn't load says; a page whose photos come from elsewhere (Telegram claim reports) says why it may be slow. */
const FAILED_NOTE = 'The connection may have dropped. Try again in a moment.';
const VIDEO_NOTE = 'Getting the video… The first time, it’s fetched from Telegram, which can take a few seconds.';
function PhotoModal({ photos, start, onClose, failedNote = FAILED_NOTE, videoNote = VIDEO_NOTE }: { photos: ViewablePhoto[]; start: number; onClose: () => void; failedNote?: string; videoNote?: string }) {
  const ref = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(start), [zoomed, setZoomed] = useState(false);
  // Loading, shown or failed: a photo fetched from Telegram can take a few seconds, or fail once, so the viewer says so
  // and offers Try again (the file is served no-store, so a new request is made) instead of an empty frame.
  const [state, setState] = useState<'loading' | 'shown' | 'failed'>('loading'), [attempt, setAttempt] = useState(0), [why, setWhy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false), [saveFailed, setSaveFailed] = useState<string | null>(null);
  const videoState = useCallback((next: 'shown' | 'failed', message?: string) => { setState(next); setWhy(message ?? null); }, []);
  const photo = photos[index], previous = photos[index - 1], next = photos[index + 1];
  useEffect(() => {
    const dialog = ref.current, trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null, overflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    heading.current?.focus();
    return () => { dialog?.close(); document.body.style.overflow = overflow; trigger?.focus(); };
  }, []);
  const go = (to: number) => { setIndex(to); setZoomed(false); setState('loading'); setAttempt(0); setWhy(null); setSaveFailed(null); };
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();
  return createPortal(<dialog ref={ref} aria-labelledby="photo-title" onCancel={event => { event.preventDefault(); onClose(); }} onChange={stop} onInput={stop} onSubmit={stop} onKeyDown={event => {
    event.stopPropagation();
    // At full size the arrow keys move around the photo, to read the edge of an ID.
    // A playing video takes the arrow keys to seek.
    if (zoomed || (event.target as HTMLElement).tagName === 'VIDEO') return;
    if (event.key === 'ArrowLeft' && previous) go(index - 1);
    if (event.key === 'ArrowRight' && next) go(index + 1);
  }} className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none flex-col overflow-hidden border-0 bg-card p-0 text-card-foreground shadow-lg backdrop:bg-overlay open:flex sm:h-[calc(100dvh-3rem)] sm:max-h-[calc(100dvh-3rem)] sm:w-[calc(100%-3rem)] sm:rounded-lg short:h-dvh! short:max-h-dvh! short:w-full! short:rounded-none!">
    <header className="flex shrink-0 items-center gap-2 border-b py-2 pl-4 pr-2 sm:gap-3 sm:py-3 sm:pl-5 sm:pr-4">
      <div className="min-w-0 flex-1"><h2 ref={heading} id="photo-title" tabIndex={-1} className="truncate text-[15px] font-semibold leading-[22px] outline-none">{photo.title}</h2>
        {photo.meta && <p className="truncate text-[13px] leading-5 text-muted-foreground">{photo.meta}</p>}</div>
      {/* A failed download says so here and leaves the video playing. */}
      {photo.video && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => { setSaving(true); setSaveFailed(null); downloadVideo(photo.video!.download, photo.video!.name).catch((error: Error) => setSaveFailed(error.message || 'The video couldn’t be downloaded just now. Try again in a moment.')).finally(() => setSaving(false)); }}>
        <Download aria-hidden="true" className="size-4" />Download</Button>}
      <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={photo.video ? 'Close video' : 'Close photo'} onClick={onClose}><X aria-hidden="true" className="size-5" /></Button>
    </header>
    {saveFailed && <p role="alert" className="shrink-0 border-b bg-card px-4 py-2 text-[13px] text-destructive sm:px-5">{saveFailed}</p>}
    <div className="min-h-0 flex-1 overflow-auto bg-muted p-3 [touch-action:pan-x_pan-y_pinch-zoom] sm:p-6">
      {/* Choosing the photo shows it at full size, for reading what's on an ID. */}
      {state === 'failed' ? <div role="alert" className="mx-auto flex h-full max-w-sm flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm font-medium">{photo.video ? 'This video couldn’t be played.' : 'This photo couldn’t be loaded.'}</p>
        <p className="text-[13px] text-muted-foreground">{why ?? failedNote}</p>
        <Button type="button" variant="outline" onClick={() => { setState('loading'); setWhy(null); setAttempt(value => value + 1); }}><RotateCw aria-hidden="true" className="size-4" />Try again</Button>
      </div> : photo.video ? <>
        {state === 'loading' && <p role="status" className="py-2 text-center text-[13px] text-muted-foreground">{videoNote}</p>}
        <VideoFrame key={`${photo.src}#${attempt}`} src={photo.src} label={photo.alt} onState={videoState} />
      </> : <>
        {state === 'loading' && <p role="status" className="py-2 text-center text-[13px] text-muted-foreground">Loading the photo…</p>}
        <button type="button" aria-pressed={zoomed} aria-label={zoomed ? 'Fit the photo to the screen' : 'Show the photo at full size'} onClick={() => setZoomed(value => !value)} className={cn('mx-auto block rounded-md', zoomed ? 'w-max cursor-zoom-out' : 'h-full cursor-zoom-in', state === 'loading' && 'sr-only')}>
          <PrivateImage key={`${photo.src}#${attempt}`} src={photo.src} alt={photo.alt} onLoad={() => setState('shown')} onError={() => setState('failed')}
            className={cn('mx-auto rounded-md', zoomed ? 'max-w-none' : 'h-full max-h-full max-w-full object-contain')} />
        </button>
      </>}
    </div>
    {photos.length > 1 && <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 py-3 sm:px-5">
      <Button type="button" variant="outline" disabled={!previous} onClick={() => go(index - 1)}><ArrowLeft aria-hidden="true" className="size-4" /><span className="sm:hidden">Back</span><span className="max-sm:sr-only">{previous ? previous.title.split(' · ')[0] : 'Back'}</span></Button>
      <span className="whitespace-nowrap text-[13px] font-medium text-muted-foreground">{index + 1} of {photos.length}</span>
      <Button type="button" variant="outline" disabled={!next} onClick={() => go(index + 1)}><span className="sm:hidden">Next</span><span className="max-sm:sr-only">{next ? next.title.split(' · ')[0] : 'Next'}</span><ArrowRight aria-hidden="true" className="size-4" /></Button>
    </div>}
  </dialog>, document.body);
}

/** Wraps a photo so choosing it opens the modal at that photo. */
/** videoNote: what the viewer says while a video loads (a report's first fetch comes from Telegram; a claim's videos are already stored). */
export function PhotoButton({ photos, src, label, className, children, failedNote, videoNote }: { photos: ViewablePhoto[]; src: string; label: string; className?: string; children: ReactNode; failedNote?: string; videoNote?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-label={label} onClick={() => setOpen(true)} className={cn('block cursor-zoom-in rounded-md focus-visible:outline-2', className)}>{children}</button>
    {open && <PhotoModal photos={photos} start={Math.max(photos.findIndex(photo => photo.src === src), 0)} onClose={() => setOpen(false)} failedNote={failedNote} videoNote={videoNote} />}
  </>;
}
