import { apiRequest, requirePage } from '@/lib/auth';
import { policyListSchema, readResponse } from '@/lib/api-schemas';
import { NewClaimView } from '@/features/insurance/claims';
import type { ClaimDetail, ClaimKind, PolicyList } from '@/features/insurance/types';
export const metadata = { title: 'New claim' };
/** New claim (section 50: ClaimNewScreen); from a Telegram report (?report=) it starts with the group's driver and truck. */
export default async function NewClaimPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('claims');
  const params = await searchParams, report = params.report;
  // Section 61: a possible claim nobody chose a kind for starts with the kind Claude suggested (?kind=, from the report's row).
  const suggested = typeof params.kind === 'string' && ['CARGO', 'AUTO_LIABILITY', 'OWN_EQUIPMENT'].includes(params.kind) ? params.kind as ClaimKind : undefined;
  const [policies, start] = await Promise.all([apiRequest('insurance/policies'),
    typeof report === 'string' && /^[0-9a-f-]{36}$/.test(report) ? apiRequest(`claim-reports/${report}/start`) : Promise.resolve(null)]);
  if (!policies.ok) throw new Error('Unable to load policies');
  const list = await readResponse<PolicyList>(policies, 'policies', policyListSchema);
  const prefill = start?.ok ? await readResponse<{ reportId: string; driverName: string | null; truckNumber: string | null; mcId: string | null; description: string; kind?: ClaimKind | null }>(start, 'claim report') : undefined;
  // A group's MC archived since is left out (the picker doesn't offer it). A report someone already took (or marked Not a claim) starts nothing: say so instead of an empty form.
  return <NewClaimView options={{ mcs: list.mcs.filter(mc => !mc.archived), policies: list.items as unknown as ClaimDetail['policies'] }} start={prefill && { ...prefill, kind: prefill.kind ?? suggested, mcId: list.mcs.some(mc => mc.id === prefill.mcId && !mc.archived) ? prefill.mcId : null }} handled={start?.status === 409 ? 'HANDLED' : start?.status === 404 ? 'GONE' : undefined} />;
}
