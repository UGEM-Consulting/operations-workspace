import { apiRequest, requirePage } from '@/lib/auth';
import { accountsRegisterSchema, rcStatusSchema, readResponse, registerSaysSchema, type AccountsRegister, type AccountsRegisterSays } from '@/lib/api-schemas';
import Link from 'next/link';
import { PageHeader } from '@/components/workspace-ui';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import type { RcStatus } from '@/features/ringcentral/types';
import { AccountsRegisterPage } from '@/features/it/accounts-register';
export const metadata = { title: 'Accounts register' };

/** Section 99: the register with what Google and RingCentral say; an older API has no such answer (404), and one that failed says so. Either way the register itself shows, as before. */
async function load(): Promise<{ response: Response; data: AccountsRegister | AccountsRegisterSays | null; failed: boolean }> {
  const says = await apiRequest('accounts-register/says').catch(() => null);
  const data = says?.ok ? await readResponse<AccountsRegisterSays>(says, 'What Google and RingCentral say', registerSaysSchema).catch(() => null) : null;
  if (says && data) return { response: says, data, failed: false };
  const response = await apiRequest('accounts-register');
  return { response, data: response.ok ? await readResponse<AccountsRegister>(response, 'Accounts register', accountsRegisterSchema) : null, failed: says?.status !== 404 };
}

/** Section 67 part 2: every company email, RingCentral number and load board seat with its holder. IT and administrators. */
export default async function Page() {
  await requirePage('accountsregister');
  const { response, data, failed } = await load(), says = data && 'says' in data ? (data as AccountsRegisterSays).says : null;
  // Compared with RingCentral shows only while its checks are on. The answer says so itself; without it the page asks (an older API, or a failure, leaves the link out).
  const rcOn = says ? says.reads.some(read => read.service === 'RINGCENTRAL') || says.exceptions.some(one => one.service === 'RINGCENTRAL' && one.why !== 'CHECKS_OFF')
    : !!(await apiRequest('ringcentral/status').then(answer => answer.ok ? readResponse<RcStatus>(answer, 'RingCentral status', rcStatusSchema) : null).catch(() => null))?.on;
  const header = <PageHeader title="Accounts register" description={`Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it.${says ? '' : ' Read live from what is recorded.'}`}
    action={<div className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-col"><Button asChild variant="outline"><Link href="/it/accounts-register/google">Compared with Google</Link></Button>
      {rcOn && <Button asChild variant="outline"><Link href="/it/accounts-register/ringcentral">Compared with RingCentral</Link></Button>}</div>} />;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!data) throw new Error('Unable to load the accounts register');
  return <div className="space-y-6">{header}{failed && <Alert tone="warning" title="Couldn’t load what Google and RingCentral say"><p>The rows below go by the workspace’s records only. Reload to try again.</p></Alert>}<AccountsRegisterPage data={data} /></div>;
}
