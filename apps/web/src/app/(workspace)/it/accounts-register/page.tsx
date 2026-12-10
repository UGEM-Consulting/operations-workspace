import { apiRequest, requirePage } from '@/lib/auth';
import { accountsRegisterSchema, readResponse, type AccountsRegister } from '@/lib/api-schemas';
import Link from 'next/link';
import { PageHeader } from '@/components/workspace-ui';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { AccountsRegisterPage } from '@/features/it/accounts-register';
export const metadata = { title: 'Accounts register' };

/** Section 67 part 2: every company email, RingCentral number and load board seat with its holder. IT and administrators. */
export default async function Page() {
  await requirePage('accountsregister');
  const response = await apiRequest('accounts-register');
  const header = <PageHeader title="Accounts register" description="Every company email, RingCentral number and load board seat, with who holds it. Read live from what is recorded."
    action={<Button asChild variant="outline"><Link href="/it/accounts-register/google">Compared with Google</Link></Button>} />;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to load the accounts register');
  const data = await readResponse<AccountsRegister>(response, 'Accounts register', accountsRegisterSchema);
  return <div className="space-y-6">{header}<AccountsRegisterPage data={data} /></div>;
}
