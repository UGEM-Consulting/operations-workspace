import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse, systemHealthSchema, type SystemHealth } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { Alert } from '@/components/ui/alert';
import { SystemHealthPage } from '@/features/health/system-health';
export const metadata = { title: 'System health' };

/** Section 67 part 2: System health, for administrators. An older API answers 404 and the page says so. */
export default async function Page() {
  await requirePage('systemhealth');
  const response = await apiRequest('system-health');
  const header = <PageHeader title="System health" description="Messages that weren’t delivered, the background jobs and what is set up." />;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to load system health');
  const data = await readResponse<SystemHealth>(response, 'System health', systemHealthSchema);
  return <div className="space-y-6">{header}<SystemHealthPage data={data} /></div>;
}
