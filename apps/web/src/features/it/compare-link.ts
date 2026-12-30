import type { CompareFrom } from './compare-from.ts';

/** What the register's link asked for (compareHref); anything else opens the page as usual. Kept out of the 'use client' module, because the server pages call it. */
export const readCompareFrom = ({ list, account }: { list?: string | string[]; account?: string | string[] }): CompareFrom | undefined =>
  list === 'left' || list === 'known' || list === 'outside' ? { list, account: typeof account === 'string' ? account : null } : undefined;
