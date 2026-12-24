import { notFound } from 'next/navigation';
import { requirePage } from '@/lib/auth';
import { PageCrumb } from '@/components/shell-context';
import { RcConnectionView } from '@/features/ringcentral/connections';
import { loadRcConnection } from '@/features/ringcentral/load-connection';
export const metadata = { title: 'RingCentral' };

/** One MC's RingCentral connection (section 89, RcMcConnectionScreen). Administrators only; others and an older API get 404. */
export default async function RcConnectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tested?: string; replace?: string }> }) {
  await requirePage('settings');
  const connection = await loadRcConnection((await params).id);
  if (!connection || connection.state === 'REMOVED') notFound();
  // Not keyed: a refresh after a test brings the new state in, and its open result stays. ?tested=1 (Save and test) opens the result, 0 says the test couldn't run; ?replace=1 (the list and the Overview) opens Replace credentials.
  const { tested, replace } = await searchParams;
  return <><PageCrumb label={connection.mc.name}/><RcConnectionView connection={connection} tested={tested === '1' ? 'RAN' : tested === '0' ? 'NOT_RUN' : undefined} openReplace={replace === '1'}/></>;
}
