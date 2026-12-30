import { redirect } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { NewLoadRecovery } from '@/features/load-recovery/form';
import type { RecoveryOptions } from '@/features/load-recovery/types';
export const metadata = { title: 'New load recovery' };
/** New load recovery (section 98): the report's form, started at once by who will run it. */
export default async function NewLoadRecoveryPage() {
  await requirePage('loadrecovery');
  const response = await apiRequest('load-recoveries/options');
  if (!response.ok) throw new Error('Unable to load the form’s choices');
  const options = await readResponse<RecoveryOptions>(response, 'load recovery options', loadRecoveryOptionsSchema);
  // Dispatch, team leads and Safety report one instead.
  if (options.reader) redirect('/load-recovery/report');
  return <NewLoadRecovery options={options} />;
}
