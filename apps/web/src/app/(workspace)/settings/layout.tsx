import { requirePage } from '@/lib/auth';
import { PageHeader } from '@/components/workspace-ui';
import { SettingsNav } from '@/features/settings/settings-nav';
import { SETTINGS_PAGES } from '@/features/settings/overview';
import { loadSettingsInputs, loadSettingsStatus } from '@/features/settings/load';
import { settingsFeatures } from '@/features/settings/search-index';
import { SettingsForm } from '@/features/settings/save-bar';

/**
 * Settings (section 78): one header, then Settings' own list on the left of each page (Overview, Sign-in, IT work, Help
 * requests, Claude, Google Workspace). A page whose settings this API doesn't have is left out of the list. Administrators only.
 */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const identity = await requirePage('settings');
  const [{ areas, marks }, inputs] = await Promise.all([loadSettingsStatus(), loadSettingsInputs()]);
  const items = [{ href: '/settings', label: 'Overview' }, ...SETTINGS_PAGES.filter(item => areas[item.page]).map(item => ({ href: item.href, label: item.label, mark: marks[item.page] }))];
  return <div className="space-y-6"><PageHeader title="Settings" description="Workspace-wide settings. Administrators only." />
    <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <SettingsNav items={items} nav={identity.navigation.map(item => item.key)} features={settingsFeatures(inputs)} />
      <div className="min-w-0 space-y-6"><SettingsForm>{children}</SettingsForm></div>
    </div></div>;
}
