import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { apiRequest, requirePage } from '@/lib/auth';
import { claudeResultsSchema, readResponse } from '@/lib/api-schemas';
import { PageCrumb } from '@/components/shell-context';
import { ClaudeHelpingCards } from '@/features/insurance/claude-results';
import { claudePeriod, claudePeriods, type ClaudeResults } from '@/features/insurance/types';
import { SettingsTitle } from '@/features/settings/settings-title';
export const metadata = { title: 'How Claude did on claims' };

/** Settings › Claude › How Claude did on claims (section 64's Is Claude helping?, on its own page since section 78). Administrators only. */
export default async function ClaudeResultsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('settings');
  const period = claudePeriod((await searchParams).period);
  const response = await apiRequest(`claude-settings/results${period ? `?period=${encodeURIComponent(period)}` : ''}`);
  if (response.status === 404 || response.status === 403) notFound();
  if (!response.ok) throw new Error('Unable to load how Claude did');
  const results = await readResponse<ClaudeResults>(response, 'Claude results', claudeResultsSchema);
  return <><PageCrumb label="How Claude did" />
    <Link href="/settings/claude" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft aria-hidden="true" className="size-4" />Claude</Link>
    <SettingsTitle title="How Claude did on claims" description="Claude’s answers compared with what happened to each possible claim. Worth a look before changing Claude for claims." />
    <ClaudeHelpingCards results={results} periods={claudePeriods()} /></>;
}
