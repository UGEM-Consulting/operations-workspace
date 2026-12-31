import { readCompareFrom } from '@/features/it/compare-link';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleCompareSchema, readResponse } from '@/lib/api-schemas';
import { PageHeader } from '@/components/workspace-ui';
import { PageCrumb } from '@/components/shell-context';
import { Alert } from '@/components/ui/alert';
import { GoogleComparePage } from '@/features/google/compare';
import type { GoogleCompare } from '@/features/google/types';
export const metadata = { title: 'Compared with Google' };

/** Section 71 part 2: Accounts register › Compared with Google. IT and administrators. */
export default async function Page({ searchParams }: { searchParams: Promise<{ list?: string | string[]; account?: string | string[] }> }) {
  await requirePage('accountsregister');
  const [query, response] = await Promise.all([searchParams, apiRequest('google/compare')]);
  const header = <><PageCrumb label="Compared with Google"/><PageHeader title="Accounts register · Compared with Google" description="Every company email recorded here against Google’s users. Add and Remove on a Dispatch group row change Google, and each asks first. Nothing else here changes Google." /></>;
  if (response.status === 404) return <div className="space-y-6">{header}<Alert tone="info" title="Not available yet"><p>The API hasn’t been updated with this page yet.</p></Alert></div>;
  if (!response.ok) throw new Error('Unable to compare with Google');
  const data = await readResponse<GoogleCompare>(response, 'Compared with Google', googleCompareSchema);
  return <div className="space-y-6">{header}<GoogleComparePage data={data} from={readCompareFrom(query)} /></div>;
}
