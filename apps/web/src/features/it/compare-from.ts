'use client';
import { useEffect } from 'react';

/** Section 99: opened from a row of the Accounts register, at the account and the list that hold it. The address names neither the email nor the number. */
export interface CompareFrom { list: 'left' | 'known' | 'outside' | 'matching'; account: string | null }

/** The list gets the focus once, as the page opens from the register. */
export function useFocusList(from: CompareFrom | undefined, id: string) {
  const list = from?.list;
  useEffect(() => { if (list) document.getElementById(id)?.focus(); }, [list, id]);
}
