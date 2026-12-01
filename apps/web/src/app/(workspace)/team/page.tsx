import { apiRequest, requirePage } from '@/lib/auth';
import { leadSeatAccountsSchema, leadSeatAsksSchema, readResponse, teamViewSchema } from '@/lib/api-schemas';
import { MyTeam, type LeadAccount, type TeamView } from '@/features/dispatch/my-team';
import type { SeatRequest } from '@/features/load-boards/requests';
export const metadata = { title: 'My team' };
export default async function MyTeamPage() {
  await requirePage('myteam');
  const response = await apiRequest('team');
  if (!response.ok) throw new Error('Unable to load your team');
  // Load board seat asks (section 48): an older API answers 404 and the page offers none.
  const [asks, accounts] = await Promise.all([apiRequest('team/load-board-requests'), apiRequest('team/load-board-accounts')]);
  return <MyTeam data={await readResponse<TeamView>(response, 'team', teamViewSchema)}
    seatAsks={asks.ok && accounts.ok ? await readResponse<SeatRequest[]>(asks, 'seat asks', leadSeatAsksSchema).catch(() => undefined) : undefined}
    seatAccounts={accounts.ok ? await readResponse<LeadAccount[]>(accounts, 'load board accounts', leadSeatAccountsSchema).catch(() => []) : []} />;
}
