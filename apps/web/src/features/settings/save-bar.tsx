'use client';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useUnsavedChanges } from '@/components/shell-context';
import { ApiError, errorMessage } from '@/lib/client-api';

/**
 * Section 78's save model: everything on a Settings page outside its Danger zone is one form. Each card registers what it has
 * changed and how to save it; the bar at the bottom saves the changed cards in page order, each to its own endpoint with its own
 * version, so the API stays as it is. Leaving with unsaved changes asks first.
 */
export interface SettingsPart {
  /** Its name in messages: “IT targets wasn’t saved…”. */
  label: string;
  /** Page order; parts save lowest first. */
  order: number;
  /** How many of its fields differ from what is saved (0: nothing to save). */
  changes: number;
  /** The id of the first field out of range, if any; Save changes waits and the bar jumps to it. */
  invalidId?: string | null;
  /** Something saving this does outside the page (a post in a Telegram group), asked about once before saving. An element is memoized by its card. */
  confirm?: ReactNode;
  /** What to ask is still being read: Save changes waits for it. */
  waiting?: boolean;
  /** Reads what to ask again: at the next Save changes after Cancel, since the first answer may be old by then. Never changes between renders. */
  readAgain?: () => void;
  /** The question's title and button when saving it posts nothing outside the workspace (clearing something kept here). */
  confirmWords?: { title: string; action: string; description?: string; describedBy?: string };
  save: () => Promise<void>;
  discard: () => void;
}
interface Registry { set: (id: string, part: SettingsPart | null) => void; dirty: boolean; saveNow: () => void }
/** The question when saving posts something outside the workspace, which most of them do. */
const POSTS: NonNullable<SettingsPart['confirmWords']> = { title: 'Saving does this outside the workspace', action: 'Save and post' };
/** Several questions at once, not all of them posts. */
const SEVERAL: NonNullable<SettingsPart['confirmWords']> = { title: 'Check this before saving', action: 'Save changes', description: 'Saving does all of this.' };
const SettingsFormContext = createContext<Registry | null>(null);

/** A card's part in the page's form; registers while mounted. Returns whether the page has unsaved changes elsewhere too. */
export function useSettingsPart(part: SettingsPart) {
  const registry = useContext(SettingsFormContext);
  const id = useId();
  const latest = useRef(part);
  useEffect(() => { latest.current = part; });
  const { changes, invalidId, confirm, waiting, label, order } = part;
  useEffect(() => { registry?.set(id, { ...latest.current, save: () => latest.current.save(), discard: () => latest.current.discard() }); },
    [registry, id, changes, invalidId, confirm, waiting, label, order]);
  useEffect(() => () => registry?.set(id, null), [registry, id]);
  return { pageDirty: registry?.dirty ?? false };
}
/** For a Danger zone row: whether the page has unsaved changes, and Save changes (as the bar's button). */
export function usePageForm() {
  const registry = useContext(SettingsFormContext);
  return { pageDirty: registry?.dirty ?? false, saveNow: registry?.saveNow ?? (() => {}) };
}

/** “Not saved” beside a card's title while it has changes. */
export function UnsavedMark({ show }: { show: boolean }) {
  return show ? <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-foreground">Not saved</span> : null;
}

type Failure = { title: string; text: string };
export function SettingsForm({ children }: { children: ReactNode }) {
  const router = useRouter(), toast = useToast();
  const [parts, setParts] = useState(() => new Map<string, SettingsPart>());
  const [saving, setSaving] = useState(false), [failure, setFailure] = useState<Failure | null>(null), [asking, setAsking] = useState(false), [wanted, setWanted] = useState(false), [cancelled, setCancelled] = useState(false), [rereading, setRereading] = useState(false), [said, setSaid] = useState('');
  // Until the refreshed settings arrive the cards still show their changes; the bar stays busy so a second click can't resend
  // the old version (a 409 against yourself). Each card remounts on its record's new version, so it's clean afterwards.
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;
  const pathname = usePathname();
  // A failure or a question from one Settings page doesn't follow you to the next.
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) { setShownOn(pathname); setFailure(null); setAsking(false); setWanted(false); setCancelled(false); setRereading(false); }
  const set = useCallback((id: string, part: SettingsPart | null) => {
    setParts(current => { const next = new Map(current); if (part) next.set(id, part); else next.delete(id); return next; });
  }, []);
  const changed = [...parts.values()].filter(part => part.changes > 0).sort((a, b) => a.order - b.order);
  const count = changed.reduce((sum, part) => sum + part.changes, 0);
  const invalid = changed.find(part => part.invalidId)?.invalidId ?? null;
  const refresh = () => startRefresh(() => router.refresh());
  const confirms = changed.map(part => part.confirm).filter(Boolean);
  const own = changed.filter(part => part.confirm && part.confirmWords), words = confirms.length === 1 ? own[0]?.confirmWords ?? POSTS : own.length ? SEVERAL : POSTS;
  // Save changes was pressed while what to ask was still being read: it asks, or saves, once that is known.
  // Read again after Cancel: until its card says it is waiting, the bar still holds the old question.
  const reading = changed.some(part => part.waiting), waiting = reading || rereading, checking = wanted && waiting;
  // The page was refreshed to someone else's version meanwhile: there is nothing left to ask.
  if (asking && !confirms.length) setAsking(false);
  if (rereading && (reading || !changed.some(part => part.readAgain && !!part.confirm))) setRereading(false);
  const dirty = count > 0;
  useUnsavedChanges(dirty);
  // Save changes from elsewhere on the page (a waiting Danger zone row), through the same checks as the bar's button.
  const pressSave = useRef<() => void>(() => {});
  useEffect(() => { pressSave.current = () => { if (busy || checking) return; if (invalid) { jump(); return; } if (cancelled && !waiting && changed.some(part => part.readAgain && !!part.confirm)) { setCancelled(false); setRereading(true); setWanted(true); setSaid(''); for (const part of changed) if (part.confirm) part.readAgain?.(); } else if (waiting) { setWanted(true); setSaid(''); } else if (confirms.length) setAsking(true); else void saveAll(); }; });
  useEffect(() => { if (!wanted || waiting) return; const next = setTimeout(() => { setWanted(false); if (dirty) pressSave.current(); }, 0); return () => clearTimeout(next); }, [wanted, waiting, dirty]);
  const saveNow = useCallback(() => pressSave.current(), []);
  const registry = useMemo(() => ({ set, dirty, saveNow }), [set, dirty, saveNow]);

  async function saveAll() {
    setAsking(false); setSaving(true); setFailure(null);
    let saved = 0;
    for (const part of changed) {
      try { await part.save(); saved++; }
      catch (error) {
        const before = saved ? ' Your changes above it were saved.' : '';
        const shown: Failure = error instanceof ApiError && error.kind === 'conflict'
          ? { title: `${part.label} wasn’t saved: someone else changed it a moment ago.`, text: `Reload to see their change, then make yours again.${before}` }
          : error instanceof ApiError && (error.kind === 'network' || error.kind === 'unavailable')
            ? { title: 'Couldn’t reach the server.', text: 'Some changes may be saved. Reload to check.' }
            : { title: `${part.label} wasn’t saved.`, text: `${errorMessage(error)}${before}` };
        setFailure(shown); setSaid(shown.title);
        if (saved) refresh();
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    toast({ title: 'Saved' }); setSaid('Saved');
    refresh();
  }
  const jump = () => { if (!invalid) return; const field = document.getElementById(invalid); field?.scrollIntoView({ block: 'center' }); field?.focus(); };

  return <SettingsFormContext.Provider value={registry}>
    {children}
    {/* Always mounted, so a screen reader hears the outcome; the count changing as you type isn't announced. */}
    <p className="sr-only" aria-live="polite">{checking ? 'Checking what this changes…' : said}</p>
    {(dirty || failure) && <div role="region" aria-label="Unsaved changes" className={`sticky bottom-24 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-popover px-4 py-3 shadow-md sm:px-5 ${failure ? 'border-danger' : 'border-border'}`}>
      <div className="min-w-0">{failure ? <><p role="alert" className="text-sm font-medium text-danger">{failure.title}</p><p className="text-sm text-muted-foreground">{failure.text}</p></>
        : invalid ? <p className="text-sm font-medium">A field needs fixing before you can save</p>
          : <p className="text-sm font-medium">{count === 1 ? '1 change not saved' : `${count} changes not saved`}</p>}</div>
      <div className="flex flex-wrap gap-2">
        {failure ? <><Button variant="ghost" onClick={() => setFailure(null)}>Close</Button><Button onClick={() => window.location.reload()}>Reload</Button></>
          : <><Button variant="ghost" disabled={busy || asking || checking} onClick={() => { for (const part of changed) part.discard(); }}>Discard</Button>
            {invalid ? <Button variant="outline" onClick={jump}>Show me</Button>
              : <Button disabled={busy} aria-disabled={checking || undefined} className={checking ? 'opacity-50' : undefined} onClick={saveNow}>{busy ? 'Saving…' : checking ? 'Checking…' : 'Save changes'}</Button>}</>}
      </div>
    </div>}
    {asking && <Dialog open size="md" onClose={() => { setAsking(false); setCancelled(true); }} protectChanges={false} title={words.title} describedBy={words.describedBy}
      description={words.description ?? 'Check it before saving. It can’t be taken back.'}
      actions={<Button onClick={() => void saveAll()}>{words.action}</Button>}>
      <div className="space-y-4 text-sm">{confirms.map((item, index) => typeof item === 'string' ? <p key={index} className="whitespace-pre-line">{item}</p> : <div key={index}>{item}</div>)}</div>
    </Dialog>}
  </SettingsFormContext.Provider>;
}
