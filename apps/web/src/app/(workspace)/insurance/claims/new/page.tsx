import { isReportId } from '@/features/insurance/types';
import ClaimsPage from '../page';
import ReportsPage from '../reports/page';
export const metadata = { title: 'New claim' };
/** The page behind New claim's window when its address is opened directly: never given the form's own query, which isn't its filters. */
export default async function BehindNewClaim({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const none = Promise.resolve({});
  return isReportId((await searchParams).report) ? <ReportsPage searchParams={none} /> : <ClaimsPage searchParams={none} />;
}
