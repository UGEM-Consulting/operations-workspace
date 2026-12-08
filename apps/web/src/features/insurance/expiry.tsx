'use client';
import { useSyncExternalStore } from 'react';
import { Badge } from '@/components/ui/status-badge';
import { expiryWords } from './types';

const subscribe = () => () => {};
/** The US Eastern day in the browser; null on the server and the first render, so both show the same date. */
const useToday = () => useSyncExternalStore(subscribe, () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), () => null);

/** "Expires in 2 days" or "Expires Dec 10". The server and first render show the date; how soon follows after mount. */
export function ExpiryWords({ expiresOn, className }: { expiresOn: string; className?: string }) {
  return <span className={className}>{expiryWords(expiresOn, useToday())}</span>;
}
/** An Expiring badge that says when, in place of the bare word. */
export function ExpiringBadge({ expiresOn }: { expiresOn: string }) {
  return <Badge label={expiryWords(expiresOn, useToday())} tone="warning" />;
}
