import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryListsSchema, loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { loadRecoverySearch } from '@/lib/load-recovery-search';
import { LoadRecoveryList } from '@/features/load-recovery/list';
import type { ReaderList, RecoveryList, RecoveryOptions } from '@/features/load-recovery/types';
export const metadata = { title: 'Load recovery' };
/** Load recovery (section 98: LrListScreen). */
export default async function LoadRecoveriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('loadrecovery');
  const { filters, query } = loadRecoverySearch(await searchParams);
  // The choices are for the window that starts or reports one.
  const [response, choices] = await Promise.all([apiRequest(`load-recoveries?${query}`), apiRequest('load-recoveries/options')]);
  if (!response.ok || !choices.ok) throw new Error('Unable to load load recoveries');
  return <LoadRecoveryList data={await readResponse<RecoveryList | ReaderList>(response, 'load recoveries', loadRecoveryListsSchema)} options={await readResponse<RecoveryOptions>(choices, 'load recovery options', loadRecoveryOptionsSchema)} filters={filters} />;
}
