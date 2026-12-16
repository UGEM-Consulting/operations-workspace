import { requirePage } from '@/lib/auth';
import { loadSettingsStatus } from '@/features/settings/load';
import { ElsewhereInAdmin, NeedsYou, SettingsAreas } from '@/features/settings/overview';
export const metadata = { title: 'Settings' };

/** Settings › Overview (section 78): what needs you, then each Settings page with its state. On a phone this is Settings' home. */
export default async function SettingsOverviewPage() {
  const identity = await requirePage('settings');
  const { areas, needs, marks } = await loadSettingsStatus();
  const has = (key: string) => identity.navigation.some(item => item.key === key);
  return <>
    <NeedsYou needs={needs} />
    <SettingsAreas areas={areas} marks={marks} />
    <ElsewhereInAdmin has={has} />
  </>;
}
