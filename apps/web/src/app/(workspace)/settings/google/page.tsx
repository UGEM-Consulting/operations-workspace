import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleConnectionsSchema, googleSettingsSchema, readResponse } from '@/lib/api-schemas';
import { SettingsTitle } from '@/features/settings/settings-title';
import { PageCrumb } from '@/components/shell-context';
import { AddConnectionButton, GoogleConnectionsCard } from '@/features/google/connections';
import { GoogleSettingsView } from '@/features/google/settings';
import type { GoogleConnections, GoogleSettings } from '@/features/google/types';
export const metadata = { title: 'Google Workspace' };
/**
 * Admin › Settings › Google Workspace (section 71; section 75 adds each MC's own Google account). Administrators only; an
 * older API answers 404, and so does this page. An API without MC connections (404 there) shows only the main settings.
 */
export default async function GoogleSettingsPage() {
  await requirePage('settings');
  const [response, connectionsResponse] = await Promise.all([apiRequest('google/settings'), apiRequest('google/connections')]);
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load the Google settings');
  const settings = await readResponse<GoogleSettings>(response, 'Google settings', googleSettingsSchema);
  const connections = connectionsResponse.ok ? await readResponse<GoogleConnections>(connectionsResponse, 'Google connections', googleConnectionsSchema) : null;
  return <div className="space-y-6"><PageCrumb label="Google Workspace"/>
    <SettingsTitle title="Google Workspace" action={connections ? <AddConnectionButton data={connections}/> : undefined} description={connections ? 'Administrators only. One connection per Google account: the main company’s and each MC’s own.' : 'Administrators only. Read-only checks of the company’s Google Workspace; nothing here changes Google.'}/>
    {connections && <GoogleConnectionsCard data={connections}/>}
    <section id="main" className="scroll-mt-20 space-y-4">
      {connections && <h2 className="text-base font-semibold">Main company{settings.domain ? ` · ${settings.domain}` : ''}</h2>}
      {/* Keyed by version, so a save the API changed (turning the checks off turns the actions off) shows as saved. */}
      <GoogleSettingsView key={settings.version} settings={settings}/>
    </section></div>;
}
