import type { CompareFrom } from './compare-from.ts';

/** Closed here when its holder moved to another company, so the workspace does know it: both compare pages' badge says that, not Not in the workspace. */
export const closedWhenMoved = (row: { kind: string; here: { memberId?: string | null } | null }) => row.kind === 'NOBODY_HERE' && !!row.here?.memberId;

/** What the register's link asked for (compareHref); anything else opens the page as usual. Kept out of the 'use client' module, because the server pages call it. */
export const readCompareFrom = ({ list, account }: { list?: string | string[]; account?: string | string[] }): CompareFrom | undefined =>
  list === 'left' || list === 'known' || list === 'outside' ? { list, account: typeof account === 'string' ? account : null } : undefined;
