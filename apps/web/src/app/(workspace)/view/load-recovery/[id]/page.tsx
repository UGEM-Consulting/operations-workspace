import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePage } from '@/lib/auth';
import { loadRecoveryReaderDetailSchema } from '@/lib/api-schemas';
import { LoadRecoveryReaderPage } from '@/features/load-recovery/reader-page';
import type { ReaderDetail } from '@/features/load-recovery/types';
import { LookNote, NotAvailable, viewRead, ViewOnlyMark } from '@/features/view/ui';
export const metadata = { title: 'Load recovery · view only' };

/** One load recovery read only (section 102 slice 2: RunRecoveriesViewCaseScreen). The API leaves out every amount, phone, note and reason. */
export default async function ViewLoadRecoveryPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('viewloadrecovery');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await viewRead<ReaderDetail>(`load-recoveries/${id}`, 'load recovery', loadRecoveryReaderDetailSchema);
  if (!data) return <NotAvailable back="/view/load-recovery" label="Load recovery" />;
  return <div className="space-y-6">
    <LoadRecoveryReaderPage data={data} viewOnly={<ViewOnlyMark />} />
    <LookNote>Amounts, phones, receipts, notes and reasons stay with the people who run load recoveries. To report a stopped load, tell Dispatch or a recovery manager.</LookNote>
    <p className="text-sm"><Link href="/view/load-recovery" className="font-medium text-primary hover:underline">Back to Load recovery</Link></p>
  </div>;
}
