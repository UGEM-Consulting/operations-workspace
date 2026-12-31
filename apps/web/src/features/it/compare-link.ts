import type { CompareFrom } from './compare-from.ts';

/** Closed here when its holder moved to another company, so the workspace does know it: both compare pages' badge says that, not Not in the workspace. */
export const closedWhenMoved = (row: { kind: string; here: { memberId?: string | null } | null }) => row.kind === 'NOBODY_HERE' && !!row.here?.memberId;

/** The badge of one that is on and isn't its holder's to use now, who works here (section 99, slice 8). on: what the service calls it. A replaced one IT keeps on (slice 9) asks for nothing. */
export const asideBadge = (row: { aside?: string; known?: unknown }, on: 'active' | 'enabled'): [string, 'danger' | 'warning' | 'neutral'] | null => row.aside === 'TURNED_OFF' ? [`Removal done, still ${on}`, 'danger'] : row.aside === 'REPLACED' ? ['Replaced, still on', row.known ? 'neutral' : 'warning'] : null;

/** What the register's link asked for (compareHref); anything else opens the page as usual. Kept out of the 'use client' module, because the server pages call it. */
export const readCompareFrom = ({ list, account }: { list?: string | string[]; account?: string | string[] }): CompareFrom | undefined =>
  list === 'left' || list === 'known' || list === 'outside' || list === 'matching' ? { list, account: typeof account === 'string' ? account : null } : undefined;
