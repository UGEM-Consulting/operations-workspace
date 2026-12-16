import { requirePage } from '@/lib/auth';
import { PageCrumb } from '@/components/shell-context';
import { HelpSettingsCards } from '@/features/settings/help-settings';
import { requireSetting } from '@/features/settings/load';
import { SettingsTitle } from '@/features/settings/settings-title';
export const metadata = { title: 'Help requests' };

/** Settings › Help requests (section 78): help requests from Telegram (section 69) and IT words in group messages (section 74). */
export default async function HelpSettingsPage() {
  await requirePage('settings');
  const data = await requireSetting('help');
  return <><PageCrumb label="Help requests" />
    <SettingsTitle title="Help requests" description="How staff ask IT for help on Telegram, and how fast IT answers." />
    {/* Keyed by what is stored, so after a save the cards reload from it (the API normalises the problem words). */}
    <HelpSettingsCards key={`${data.settings.version}:${data.groups.map(row => `${row.id}${row.helpOn ? 1 : 0}`).join(',')}`} data={data} /></>;
}
