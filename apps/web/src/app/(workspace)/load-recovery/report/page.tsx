import { redirect } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { ReportStoppedLoad } from '@/features/load-recovery/form';
import type { RecoveryOptions } from '@/features/load-recovery/types';
export const metadata = { title: 'Report a stopped load' };
/** Report a stopped load (section 98: LrReportScreen), for Dispatch, team leads and Safety. Whoever works on recoveries starts one instead. */
export default async function ReportStoppedLoadPage() {
  await requirePage('loadrecovery');
  const response = await apiRequest('load-recoveries/options');
  if (!response.ok) throw new Error('Unable to load the form’s choices');
  const options = await readResponse<RecoveryOptions>(response, 'load recovery options', loadRecoveryOptionsSchema);
  if (!options.reader) redirect('/load-recovery/new');
  return <ReportStoppedLoad options={options} />;
}
