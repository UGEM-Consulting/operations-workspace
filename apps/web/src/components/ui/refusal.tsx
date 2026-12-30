'use client';
import { useEffect, useRef } from 'react';
import { Notice } from './alert';

/** A refusal without a field gets the focus where it is said. */
export function Refusal({ message, reload = false }: { message: string; /** The dialog offers Reload in place of its button. */ reload?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (message) { ref.current?.focus(); ref.current?.scrollIntoView({ block: 'nearest' }); } }, [message]);
  return <div ref={ref} tabIndex={-1} className="outline-none"><Notice message={message && reload ? `${message} Reloading clears what you typed here.` : message} error /></div>;
}
