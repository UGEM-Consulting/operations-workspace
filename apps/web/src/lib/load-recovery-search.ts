import { LOAD_RECOVERY_DEFAULTS } from './navigation.ts';

/** The load recovery list's tab, search and page from its address, checked: for the list of those who work on them and the view-only one. */
export function loadRecoverySearch(params: Record<string, string | string[] | undefined>) {
  const text = (key: string) => { const value = params[key]; return typeof value === 'string' ? value.slice(0, 100) : ''; };
  const status = ['OPEN', 'FINISHED', 'NOT_NEEDED', 'ALL'].includes(text('status')) ? text('status') : LOAD_RECOVERY_DEFAULTS.status, page = /^[1-9]\d{0,3}$/.test(text('page')) ? text('page') : '1', search = text('search');
  return { filters: { status, search }, query: new URLSearchParams({ status, page, ...(search ? { search } : {}) }).toString() };
}
