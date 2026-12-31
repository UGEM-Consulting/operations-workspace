import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryDetailsSchema, loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { LoadRecoveryPage } from '@/features/load-recovery/recovery-page';
import { LoadRecoveryReaderPage } from '@/features/load-recovery/reader-page';
import type { ReaderDetail, RecoveryDetail, RecoveryOptions } from '@/features/load-recovery/types';
import { NotAvailable } from '@/features/view/ui';
export const metadata = { title: 'Load recovery' };
/** One load recovery (section 98). */
export default async function LoadRecoveryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('loadrecovery');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [response, choices] = await Promise.all([apiRequest(`load-recoveries/${id}`), apiRequest('load-recoveries/options')]);
  // Someone who no longer runs load recoveries gets here from Reload, on a load that isn’t their team’s. The same words when the link is wrong.
  if (response.status === 404) return <NotAvailable back="/load-recovery" label="Load recovery" why="You can’t open this load recovery. Your access may have changed, or the link is wrong." />;
  if (!response.ok || !choices.ok) throw new Error('Unable to load the load recovery');
  const data = await readResponse<RecoveryDetail | ReaderDetail>(response, 'load recovery', loadRecoveryDetailsSchema);
  // The API decides who only reads it, and sends them only what they may see.
  if ('reader' in data) return <LoadRecoveryReaderPage data={data} />;
  return <LoadRecoveryPage data={data} options={await readResponse<RecoveryOptions>(choices, 'load recovery options', loadRecoveryOptionsSchema)} />;
}
