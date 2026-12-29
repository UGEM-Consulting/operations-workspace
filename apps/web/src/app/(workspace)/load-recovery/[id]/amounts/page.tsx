import { notFound, redirect } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryDetailsSchema, readResponse } from '@/lib/api-schemas';
import { EditAmounts } from '@/features/load-recovery/edit-amounts';
import type { ReaderDetail, RecoveryDetail } from '@/features/load-recovery/types';
export const metadata = { title: 'Edit amounts' };
/** Edit amounts (section 98, slice 3a). Only while the amounts can change; the load's own page says why otherwise. */
export default async function EditAmountsPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('loadrecovery');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const response = await apiRequest(`load-recoveries/${id}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Unable to load the amounts');
  const data = await readResponse<RecoveryDetail | ReaderDetail>(response, 'load recovery', loadRecoveryDetailsSchema);
  if ('reader' in data || !data.can.editAmounts) redirect(`/load-recovery/${id}`);
  return <EditAmounts data={data} />;
}
