import { apiRequest, requirePage } from '@/lib/auth';
import { claimListSchema, claimReportListSchema, readResponse } from '@/lib/api-schemas';
import { ReportsView, type ReportList } from '@/features/insurance/reports';
import type { ClaimList } from '@/features/insurance/types';
export const metadata = { title: 'From Telegram' };
/** Claim reports from Telegram groups (section 50: ClaimInboxScreen). */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('claimreports');
  const query = await searchParams, raw = query.tab, tab = raw === 'POSSIBLE' || raw === 'DONE' ? raw : 'WAITING';
  // Section 70: Done's Closed by Claude filter.
  const closedByClaude = tab === 'DONE' && query.closed === 'claude';
  const [reports, claims] = await Promise.all([apiRequest(`claim-reports?tab=${tab}${closedByClaude ? '&closed=claude' : ''}`), apiRequest('claims?status=ACTIVE')]);
  if (!reports.ok || !claims.ok) throw new Error('Unable to load reports from Telegram');
  return <ReportsView data={await readResponse<ReportList>(reports, 'claim reports', claimReportListSchema)} tab={tab} closedByClaude={closedByClaude} openClaims={(await readResponse<ClaimList>(claims, 'claims', claimListSchema)).items} />;
}
