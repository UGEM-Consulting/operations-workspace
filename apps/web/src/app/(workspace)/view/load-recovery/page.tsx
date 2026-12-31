import { requirePage } from '@/lib/auth';
import { loadRecoveryReaderListSchema } from '@/lib/api-schemas';
import { loadRecoverySearch } from '@/lib/load-recovery-search';
import { LoadRecoveryList } from '@/features/load-recovery/list';
import type { ReaderList } from '@/features/load-recovery/types';
import { NotAvailable, viewRead } from '@/features/view/ui';
export const metadata = { title: 'Load recovery · view only' };

/** Load recovery read only (section 102 slice 2: RunRecoveriesViewListScreen): every recovery, without amounts and with nothing to press. */
export default async function ViewLoadRecoveriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('viewloadrecovery');
  const { filters, query } = loadRecoverySearch(await searchParams);
  const data = await viewRead<ReaderList>(`load-recoveries?${query}`, 'load recoveries', loadRecoveryReaderListSchema);
  if (!data) return <NotAvailable back="/account/security" label="Account security" />;
  return <LoadRecoveryList data={data} filters={filters} />;
}
