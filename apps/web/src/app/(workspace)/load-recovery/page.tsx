import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryListsSchema, loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { LOAD_RECOVERY_DEFAULTS } from '@/lib/navigation';
import { LoadRecoveryList } from '@/features/load-recovery/list';
import type { ReaderList, RecoveryList, RecoveryOptions } from '@/features/load-recovery/types';
export const metadata = { title: 'Load recovery' };
/** Load recovery (section 98: LrListScreen). */
export default async function LoadRecoveriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('loadrecovery');
  const params = await searchParams, text = (key: string) => typeof params[key] === 'string' ? params[key].slice(0, 100) : '';
  const status = ['OPEN', 'FINISHED', 'NOT_NEEDED', 'ALL'].includes(text('status')) ? text('status') : LOAD_RECOVERY_DEFAULTS.status, page = /^[1-9]\d{0,3}$/.test(text('page')) ? text('page') : '1';
  // The choices are for the window that starts or reports one.
  const [response, choices] = await Promise.all([apiRequest(`load-recoveries?${new URLSearchParams({ status, page, ...(text('search') ? { search: text('search') } : {}) })}`), apiRequest('load-recoveries/options')]);
  if (!response.ok || !choices.ok) throw new Error('Unable to load load recoveries');
  return <LoadRecoveryList data={await readResponse<RecoveryList | ReaderList>(response, 'load recoveries', loadRecoveryListsSchema)} options={await readResponse<RecoveryOptions>(choices, 'load recovery options', loadRecoveryOptionsSchema)} filters={{ status, search: text('search') }} />;
}
