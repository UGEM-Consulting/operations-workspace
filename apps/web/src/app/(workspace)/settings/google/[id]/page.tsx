import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleConnectionSchema, readResponse } from '@/lib/api-schemas';
import { SettingsTitle } from '@/features/settings/settings-title';
import { PageCrumb } from '@/components/shell-context';
import { ConnectionStateBadge, GoogleConnectionView } from '@/features/google/connections';
import type { GoogleConnection } from '@/features/google/types';
export const metadata = { title: 'Google Workspace' };
/** One MC's Google connection (section 75, McGoogleConnectionScreen). Administrators only; others and an older API get 404. */
export default async function GoogleConnectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ replace?: string }> }) {
  await requirePage('settings');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const response = await apiRequest(`google/connections/${id}`);
  if (response.status === 404 || response.status === 403 || response.status === 400) notFound();
  if (!response.ok) throw new Error('Unable to load the Google connection');
  const connection = await readResponse<GoogleConnection>(response, 'Google connection', googleConnectionSchema);
  if (connection.state === 'REMOVED') notFound();
  return <div className="space-y-6"><PageCrumb label={connection.mc.name}/>
    <SettingsTitle title={connection.mc.name} badge={<ConnectionStateBadge state={connection.state}/>} description={`${connection.domain} · its own Google account, service account and key.`}/>
    {/* Not keyed: a refresh after a test or a new key brings the new state in, and an open result stays. ?replace=1 (the list's
        Replace key) opens Replace key at once. */}
    <GoogleConnectionView connection={connection} openReplace={(await searchParams).replace === '1'}/></div>;
}
