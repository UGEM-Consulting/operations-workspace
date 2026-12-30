import { redirect } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { loadRecoveryOptionsSchema, readResponse } from '@/lib/api-schemas';
import { Card, CardBody } from '@/components/ui/card';
import { PageCrumb } from '@/components/shell-context';
import { EmptyState } from '@/components/ui/feedback';
import { PageHeader } from '@/components/workspace-ui';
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
  // A team lead's report needs one of their dispatchers: without any, the form could never be sent.
  if (options.needsDispatcher && !options.dispatchers.length) return <div className="space-y-6"><PageCrumb label="Report a stopped load" /><PageHeader title="Report a stopped load" />
    <Card><CardBody><EmptyState title="You have no dispatchers to report for" description="A report needs an active dispatcher from a team you lead. Call a recovery manager, or ask a dispatch manager to report this load." /></CardBody></Card></div>;
  return <ReportStoppedLoad options={options} />;
}
