import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse, staffSecuritySchema, type StaffSecurity } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { Alert } from '@/components/ui/alert';
import { StaffSecurityPage } from '@/features/users/staff-security';
export const metadata = { title: 'Security' };

/** Section 67: Security, for administrators. An older API answers 404 and the page says so. */
export default async function Page() {
  const identity = await requirePage('staffsecurity');
  const response = await apiRequest('security');
  const header = <PageHeader title="Security" description="Sign-ins, two-step verification and trusted devices for every staff account." />;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to load security');
  const data = await readResponse<StaffSecurity>(response, 'Security', staffSecuritySchema);
  return <div className="space-y-6">{header}<StaffSecurityPage data={data} currentUserId={identity.user.id} /></div>;
}
