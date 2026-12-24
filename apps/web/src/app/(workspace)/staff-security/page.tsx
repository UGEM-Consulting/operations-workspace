import { apiRequest, requirePage, type StaffUser } from '@/lib/auth';
import { readResponse, securityHistorySchema, staffSecuritySchema, type SecurityHistory, type StaffSecurity } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { Alert } from '@/components/ui/alert';
import { historyFilters, historyPage, historyQuery, securityView } from '@/features/users/history-address';
import type { HistoryRead } from '@/features/users/security-history';
import { StaffSecurityPage } from '@/features/users/staff-security';
export const metadata = { title: 'Security' };

/** Section 94: a page of the history. An API from before it answers 404; a person who isn't there any more is left out, so everyone shows. */
async function readHistory(filters: Record<string, string>, page: string): Promise<HistoryRead> {
  try {
    const response = await apiRequest(`security/history?${historyQuery(filters, page)}`);
    if (response.status === 404) return { state: 'updating', filters };
    if (response.status === 400 && filters.person) return readHistory({ ...filters, person: '' }, '1');
    if (!response.ok) return { state: 'failed', filters };
    return { state: 'ready', filters, data: await readResponse<SecurityHistory>(response, 'Security history', securityHistorySchema) };
  } catch { return { state: 'failed', filters }; }
}

/** Section 67: Security, for administrators. An older API answers 404 and the page says so. Section 94: two tabs, People and Security history. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams, view = securityView(query);
  const identity = await requirePage('staffsecurity');
  // Section 78: the staff list gives each person's Google link (the security list has none); without it the column stays empty.
  const [response, users, history] = await Promise.all([apiRequest('security'), view === 'people' ? apiRequest('users') : null, view === 'history' ? readHistory(historyFilters(query), historyPage(query)) : null]);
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
