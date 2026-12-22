import { apiRequest, requirePage } from '@/lib/auth';
import { accountsRegisterSchema, rcStatusSchema, readResponse, type AccountsRegister } from '@/lib/api-schemas';
import Link from 'next/link';
import { PageHeader } from '@/components/workspace-ui';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import type { RcStatus } from '@/features/ringcentral/types';
import { AccountsRegisterPage } from '@/features/it/accounts-register';
export const metadata = { title: 'Accounts register' };

/** Section 67 part 2: every company email, RingCentral number and load board seat with its holder. IT and administrators. */
export default async function Page() {
  await requirePage('accountsregister');
  // Compared with RingCentral shows only while its checks are on (an older API, or a failure, leaves the link out).
  const [response, rc] = await Promise.all([apiRequest('accounts-register'),
    apiRequest('ringcentral/status').then(answer => answer.ok ? readResponse<RcStatus>(answer, 'RingCentral status', rcStatusSchema) : null).catch(() => null)]);
  const header = <PageHeader title="Accounts register" description="Every company email, RingCentral number and load board seat of dispatchers, supports and updaters, with who holds it. Office staff aren’t in it. Read live from what is recorded."
    action={<div className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-col"><Button asChild variant="outline"><Link href="/it/accounts-register/google">Compared with Google</Link></Button>
      {rc?.on && <Button asChild variant="outline"><Link href="/it/accounts-register/ringcentral">Compared with RingCentral</Link></Button>}</div>} />;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to load the accounts register');
  const data = await readResponse<AccountsRegister>(response, 'Accounts register', accountsRegisterSchema);
  return <div className="space-y-6">{header}<AccountsRegisterPage data={data} /></div>;
}
