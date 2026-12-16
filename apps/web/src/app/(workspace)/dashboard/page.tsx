import { Suspense } from 'react';
import { requirePage } from '@/lib/auth';
import { PageLoading } from '@/components/workspace-ui';
import { DispatchSummary, LeavingSoon, ReviewWork, SafetySummary } from '@/features/dashboard/work-queues';
import { GmHome } from '@/features/dashboard/gm-home';
import { AdminItHome } from '@/features/dashboard/admin-it-home';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboard' };
/** Home for every staff member: managers see their review work and IT updates; IT and administrators get their own home. */
export default async function Dashboard() {
  const identity = await requirePage('dashboard');
  const has = (key: string) => identity.navigation.some(item => item.key === key);
  const reviews = has('applications'), it = has('it');
  // The GM's home (section 62): every department, from Reports, instead of Onboarding first.
  if (identity.user.role === 'GENERAL_MANAGER') return <Suspense fallback={<PageLoading label="Loading what needs attention…" />}><GmHome /></Suspense>;
  // IT and administrators (section 67, AdminItHomeScreen): tiles, Needs you and the department cards, most urgent first.
  if (it) return <Suspense fallback={<PageLoading label="Loading what needs you…" />}>
    <AdminItHome userId={identity.user.id} firstName={identity.user.firstName} admin={identity.user.role === 'SYSTEM_ADMIN'} reviews={reviews} dispatch={has('dispatchers')} /></Suspense>;
  return <div className="space-y-10">
    {reviews && <Suspense fallback={<PageLoading label="Loading applications…" />}><ReviewWork firstName={identity.user.firstName} /></Suspense>}
    {has('dispatchers') && <Suspense fallback={null}><DispatchSummary /></Suspense>}
    {has('dispatchers') && <Suspense fallback={null}><LeavingSoon /></Suspense>}
    {/* Safety on the home page is the GM's (section 51: GmHomeScreen); Safety staff land on Safety › Drivers. */}
    {identity.user.role === 'GENERAL_MANAGER' && <Suspense fallback={null}><SafetySummary /></Suspense>}
    {!reviews && <div><h1 className="font-sans text-[22px] font-semibold leading-[30px] tracking-[-0.01em]">Welcome back, {identity.user.firstName}</h1><p className="mt-1 text-sm leading-6 text-muted-foreground">Your workspace pages are in the menu.</p></div>}
  </div>;
}
