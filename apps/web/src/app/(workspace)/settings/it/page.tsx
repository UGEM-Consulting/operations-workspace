import { notFound } from 'next/navigation';
import { requirePage } from '@/lib/auth';
import { PageCrumb } from '@/components/shell-context';
import { ItCoverCard, ItTargetsCard } from '@/features/settings/it-settings';
import { optionalSetting } from '@/features/settings/load';
import { SettingsTitle } from '@/features/settings/settings-title';
export const metadata = { title: 'IT work' };

/** Settings › IT work (section 78): IT's due-date targets and who covers when IT is away. An older API without either answers 404. */
export default async function ItWorkSettingsPage() {
  await requirePage('settings');
  const [itTargets, itCover] = await Promise.all([optionalSetting('targets'), optionalSetting('cover')]);
  if (!itTargets && !itCover) notFound();
  return <><PageCrumb label="IT work" />
    <SettingsTitle title="IT work" description="When IT tasks are due, and who covers when IT is away." />
    {/* Keyed by version: after a save the card reloads from what the API stored (it may normalise, as 05 → 5). */}
    {itTargets && <ItTargetsCard key={itTargets.version} targets={itTargets} />}
    {itCover && <ItCoverCard cover={itCover} />}</>;
}
