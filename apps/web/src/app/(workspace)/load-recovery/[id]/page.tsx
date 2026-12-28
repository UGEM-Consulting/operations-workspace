import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryDetailSchema, loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { LoadRecoveryPage } from '@/features/load-recovery/recovery-page';
import type { RecoveryDetail, RecoveryOptions } from '@/features/load-recovery/types';
export const metadata = { title: 'Load recovery' };
/** One load recovery (section 98). */
export default async function LoadRecoveryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('loadrecovery');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [response, choices] = await Promise.all([apiRequest(`load-recoveries/${id}`), apiRequest('load-recoveries/options')]);
  if (response.status === 404) notFound();
  if (!response.ok || !choices.ok) throw new Error('Unable to load the load recovery');
  return <LoadRecoveryPage data={await readResponse<RecoveryDetail>(response, 'load recovery', loadRecoveryDetailSchema)} options={await readResponse<RecoveryOptions>(choices, 'load recovery options', loadRecoveryOptionsSchema)} />;
}
