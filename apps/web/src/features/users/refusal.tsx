'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { ApiError } from '@/lib/client-api';

/** The answer was lost, so whether it worked isn't known. */
export const unanswered = (error: unknown) => error instanceof ApiError && (error.kind === 'network' || error.kind === 'unavailable');

/** The page was read before they became an administrator: only a reload shows the code field. */
export const codeNeeded = (error: unknown): error is ApiError => error instanceof ApiError && error.reason?.code === 'CODE_NEEDED';

/** A refusal inside a dialog: read out, and focused, so the next key press isn't lost on a button that went away. */
export function Refusal({ error, tone = 'danger', title, children }: { error: unknown; tone?: 'danger' | 'warning' | 'info'; title?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, [error]);
  return <div ref={ref} tabIndex={-1} className="outline-none"><Alert tone={tone} role="alert" title={title}><p>{children}</p></Alert></div>;
}
