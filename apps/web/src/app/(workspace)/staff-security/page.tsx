import { apiRequest, requirePage, type StaffUser } from '@/lib/auth';
import { readResponse, staffSecuritySchema, type StaffSecurity } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { Alert } from '@/components/ui/alert';
import { historyFilters, historyPage, securityView } from '@/features/users/history-address';
import { readHistory } from '@/features/users/read-history';
import { StaffSecurityPage } from '@/features/users/staff-security';
export const metadata = { title: 'Security' };

/** Section 67: Security, for administrators. An older API answers 404 and the page says so. Section 94: two tabs, People and Security history. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams, view = securityView(query);
  const identity = await requirePage('staffsecurity');
  // Section 78: the staff list gives each person's Google link (the security list has none); without it the column stays empty.
  const [response, users, history] = await Promise.all([apiRequest('security'), view === 'people' ? apiRequest('users') : null, view === 'history' ? readHistory(path => apiRequest(path), historyFilters(query), historyPage(query)) : null]);
  const header = <PageHeader title="Security" description="Lockouts, two-step verification, sign-ins and the security history." />;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to load security');
  const { policy, administratorsTold, people } = await readResponse<StaffSecurity>(response, 'Security', staffSecuritySchema);
  const staff = users?.ok ? await readResponse<StaffUser[]>(users, 'users').catch(() => null) : null;
  // An older API sends no Google link at all: then there's no Google column, rather than an empty one.
  const google = staff?.some(user => 'google' in user) ? Object.fromEntries(staff.filter(user => user.google).map(user => [user.id, { emailDiffers: !!user.google?.emailDiffers }])) : null;
  // Only what the page shows goes to the browser: never the API's 100 events for an older web.
  return <div className="space-y-6">{header}<StaffSecurityPage data={{ policy, administratorsTold, people }} history={history} google={google} currentUserId={identity.user.id} /></div>;
}
