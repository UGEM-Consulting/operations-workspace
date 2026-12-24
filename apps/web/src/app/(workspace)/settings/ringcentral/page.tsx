import { requirePage } from '@/lib/auth';
import { PageCrumb } from '@/components/shell-context';
import { requireSetting } from '@/features/settings/load';
import { SettingsTitle } from '@/features/settings/settings-title';
import { AddRcConnectionButton, RcConnectionsCard, WhyOneApp } from '@/features/ringcentral/connections';
import { loadRcConnection } from '@/features/ringcentral/load-connection';
export const metadata = { title: 'RingCentral' };

/**
 * Settings › RingCentral (section 89): each MC's own account, everyday administrators only. The API answers the emergency
 * administrator 404, and so does this page. There is no main company account (the user, Dec 24: only MCs have RingCentral).
 */
export default async function RcSettingsPage({ searchParams }: { searchParams: Promise<{ removed?: string }> }) {
  await requirePage('settings');
  const connections = await requireSetting('rcConnections');
  const { removed } = await searchParams, gone = removed ? await loadRcConnection(removed) : null;
  return <div className="space-y-6"><PageCrumb label="RingCentral"/>
    <SettingsTitle id="rc-title" title="RingCentral" action={<AddRcConnectionButton data={connections}/>} description="One connection per RingCentral account, each MC’s own. Read only: nothing here changes RingCentral."/>
    <RcConnectionsCard data={connections} removed={gone?.state === 'REMOVED' ? { id: gone.id, name: gone.mc.name } : null}/>
    <WhyOneApp/></div>;
}
