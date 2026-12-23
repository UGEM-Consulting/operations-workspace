import { requirePage } from '@/lib/auth';
import { PageCrumb } from '@/components/shell-context';
import { LocalTime } from '@/components/ui/local-time';
import { optionalSetting, requireSetting } from '@/features/settings/load';
import { SettingsTitle } from '@/features/settings/settings-title';
import { AddRcConnectionButton, RcConnectionsCard, WhyOneApp } from '@/features/ringcentral/connections';
import { showsMain } from '@/features/ringcentral/connection-words';
import { loadRcConnection } from '@/features/ringcentral/load-connection';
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
 * Settings › RingCentral (section 85, slice 1), administrators only. Section 89 adds each MC's own account: the list, then the
 * main company's settings below it. An older API answers 404 for the settings, and so does this page; without connections (an
 * older API, or the emergency administrator) it shows the main company's settings only, as before.
 * There may be no main account at all (the user, Dec 23: only MCs have one): without credentials in the server's settings, only MCs show.
 */
export default async function RcSettingsPage({ searchParams }: { searchParams: Promise<{ removed?: string }> }) {
  await requirePage('settings');
  const [settings, connections] = await Promise.all([requireSetting('ringcentral'), optionalSetting('rcConnections')]);
  // Keyed by version only (as Google's page), so a save shows what is stored while a test that changes the state keeps its
  // result dialog and focus: the three layouts follow the props.
  const main = <RcSettingsView key={settings.version} settings={settings} withConnections={!!connections}/>;
  if (!connections) return <div className="space-y-6"><PageCrumb label="RingCentral"/><SettingsTitle title="RingCentral" description={<StateLine settings={settings}/>}/>{main}</div>;
  const withMain = showsMain(settings);
  const { removed } = await searchParams, gone = removed ? await loadRcConnection(removed) : null;
  return <div className="space-y-6"><PageCrumb label="RingCentral"/>
    <SettingsTitle id="rc-title" title="RingCentral" action={<AddRcConnectionButton data={connections}/>} description={`One connection per RingCentral account: ${withMain ? 'the main company’s and each MC’s own' : 'each MC’s own'}. Read only: nothing here changes RingCentral.`}/>
    <RcConnectionsCard data={connections} main={settings} removed={gone?.state === 'REMOVED' ? { id: gone.id, name: gone.mc.name } : null}/>
    {withMain && <section id="main-company" tabIndex={-1} aria-labelledby="rc-main" className="scroll-mt-20 space-y-4 outline-none">
      <div><h2 id="rc-main" className="text-base font-semibold">Main company</h2><p className="mt-0.5 text-sm text-muted-foreground"><StateLine settings={settings}/></p></div>
      {main}
    </section>}
    <WhyOneApp main={withMain}/></div>;
}
