import { apiRequest, requirePage, type StaffUser } from '@/lib/auth';
import { readResponse } from '@/lib/api-schemas';
import { PageCrumb } from '@/components/shell-context';
import { UserManagement } from '@/features/users/user-management';
import { readSetting, requireSetting } from '@/features/settings/load';
import { GoogleSignInCard, SignInDangerZone, TwoStepCard } from '@/features/settings/sign-in';
import { SettingsTitle } from '@/features/settings/settings-title';
import { USER_DEFAULTS } from '@/lib/navigation';
export const metadata = { title: 'Sign-in' };

/** Settings › Sign-in (section 78): who must use two-step verification. An older API without Staff accounts' own page keeps the staff list here. */
export default async function SignInSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const identity = await requirePage('settings');
  const { mfaRequiredFor } = await requireSetting('security');
  // Google sign-in for every account; a Google read that fails leaves the card out rather than failing Sign-in.
  const [google, connections] = await Promise.all([readSetting('google'), readSetting('connections')]);
  const has = (key: string) => identity.navigation.some(item => item.key === key);
  let staff: React.ReactNode = null;
  if (!has('users')) {
    const response = await apiRequest('users');
    if (!response.ok) throw new Error('Unable to load users');
    const params = await searchParams;
    const filters = Object.fromEntries(Object.entries(USER_DEFAULTS).map(([key, value]) => [key, typeof params[key] === 'string' ? params[key].slice(0, 100) : value]));
    staff = <UserManagement users={await readResponse<StaffUser[]>(response, 'users')} currentUserId={identity.user.id} filters={filters} />;
  }
  return <><PageCrumb label="Sign-in" />
    <SettingsTitle title="Sign-in" description="Who must use two-step verification, and signing in with Google." />
    <TwoStepCard policy={mfaRequiredFor} security={has('staffsecurity')} />
    <GoogleSignInCard key={google.state === 'ok' ? google.data.version : 0} main={google.state === 'ok' ? google.data : null} connections={connections.state === 'ok' ? connections.data : null} />
    {staff}
    <SignInDangerZone policy={mfaRequiredFor} /></>;
}
