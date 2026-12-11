import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleSettingsSchema, readResponse } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { PageCrumb } from '@/components/shell-context';
import { GoogleSettingsView } from '@/features/google/settings';
import type { GoogleSettings } from '@/features/google/types';
export const metadata = { title: 'Google Workspace' };
/** Admin › Settings › Google Workspace (section 71). Administrators only; an older API answers 404, and so does this page. */
export default async function GoogleSettingsPage() {
  await requirePage('settings');
  const response = await apiRequest('google/settings');
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load the Google settings');
  const settings = await readResponse<GoogleSettings>(response, 'Google settings', googleSettingsSchema);
  return <div className="space-y-6"><PageCrumb label="Google Workspace"/><PageHeader title="Google Workspace" description="Administrators only. Read-only checks of the company’s Google Workspace; nothing here changes Google." />
    {/* Keyed by version, so a save the API changed (turning the checks off turns the actions off) shows as saved. */}
    <GoogleSettingsView key={settings.version} settings={settings} /></div>;
}
