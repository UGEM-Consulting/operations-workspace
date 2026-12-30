import type { RefObject } from 'react';
import { Button } from './button';

/** What a Dialog and a form's window (components/task-window.tsx) both ask before typed text is lost. */
export function DiscardQuestion({ keepRef, onKeep, onDiscard }: { keepRef: RefObject<HTMLButtonElement | null>; onKeep: () => void; onDiscard: () => void }) {
  return <div role="alert" className="mb-5 space-y-3 rounded-md border border-warning-border bg-warning-background p-4 text-sm"><p className="font-semibold">Discard unsaved changes?</p><p>Your changes have not been saved.</p>
    <div className="flex flex-wrap gap-3"><Button ref={keepRef} type="button" variant="outline" onClick={onKeep}>Keep editing</Button><Button type="button" variant="destructive" onClick={onDiscard}>Discard changes</Button></div></div>;
}
