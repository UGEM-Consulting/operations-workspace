import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { apiRequest, requirePage } from '@/lib/auth';
import { coDriverResultsSchema, readResponse } from '@/lib/api-schemas';
import { PageCrumb } from '@/components/shell-context';
import { CoDriverResultsCards, type CoDriverResults } from '@/features/co-driver/co-driver-results';
import { SettingsTitle } from '@/features/settings/settings-title';
export const metadata = { title: 'How Co-driver did' };

/** Settings › Claude › How Co-driver did (section 81 slice 1), beside How Claude did on claims. Administrators only. */
export default async function CoDriverResultsPage() {
  await requirePage('settings');
  const response = await apiRequest('claude-settings/co-driver-results');
  // An older API has no such page: the same as a page that doesn't exist.
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load how Co-driver did');
  const results = await readResponse<CoDriverResults>(response, 'Co-driver results', coDriverResultsSchema);
  return <><PageCrumb label="How Co-driver did" />
    <Link href="/settings/claude" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft aria-hidden="true" className="size-4" />Claude</Link>
    <SettingsTitle title="How Co-driver did" description={`${results.month ? `${results.month} · ` : ''}Co-driver for IT. Counts, and the notes people left with Not useful; questions and answers are never kept.`} />
    <CoDriverResultsCards results={results} /></>;
}
