import { requirePage } from '@/lib/auth';
import { PageCrumb } from '@/components/shell-context';
import { LocalTime } from '@/components/ui/local-time';
import { requireSetting } from '@/features/settings/load';
import { SettingsTitle } from '@/features/settings/settings-title';
import { RcSettingsView } from '@/features/ringcentral/settings';
import type { RcSettings } from '@/features/ringcentral/types';
export const metadata = { title: 'RingCentral' };

/** The page's one line: where the connection stands. */
function StateLine({ settings }: { settings: RcSettings }) {
  if (settings.state === 'REFUSED') return <>{settings.refusedCode === 'RC_TOKEN_401' ? 'RingCentral refused the app’s client ID or secret' : 'RingCentral refused the JWT'}{settings.refusedAt ? <> · since <LocalTime iso={settings.refusedAt}/></> : null}{settings.lastGoodReadAt ? <> · last good read <LocalTime iso={settings.lastGoodReadAt}/></> : null}.</>;
  if (settings.state === 'CONNECTED') return <>Connected · the main company’s RingCentral account{settings.onlyTestUsers ? ' · test users only (staging)' : ''}{settings.lastTestAt ? <> · last test <LocalTime iso={settings.lastTestAt}/>, {settings.lastTest?.passed ? 'everything passed' : 'something failed'}</> : null}{settings.checksOn && settings.lastGoodReadAt ? <> · last good read <LocalTime iso={settings.lastGoodReadAt}/>, {settings.lastReadUsers ?? 0} {settings.lastReadUsers === 1 ? 'user' : 'users'}</> : null}.</>;
  return <>Not connected. IT’s RingCentral steps work as today, by hand.</>;
}

/**
 * Settings › RingCentral (section 85, slice 1): the seventh page in Settings' list, administrators only, with no menu item of
 * its own. An older API answers 404, and so does this page (and the list leaves it out).
 */
export default async function RcSettingsPage() {
  await requirePage('settings');
  const settings = await requireSetting('ringcentral');
  return <div className="space-y-6"><PageCrumb label="RingCentral"/>
    <SettingsTitle title="RingCentral" description={<StateLine settings={settings}/>}/>
    {/* Keyed by version only (as Google's page), so a save shows what is stored while a test that changes the state keeps its
        result dialog and focus: the three layouts follow the props. */}
    <RcSettingsView key={settings.version} settings={settings}/>
  </div>;
}
