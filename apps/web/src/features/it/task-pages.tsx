import { ItReadOnly, readsItOnly } from '@/features/it/read-only';
import { apiRequest, requirePage } from '@/lib/auth';
import { helpTicketSchema, itAccountRequestSchema, itDetailSchema, itLeaveSchema, itRemovalSchema, loadBoardAccountsSchema, readResponse, seatRequestDetailSchema, type HelpTicket } from '@/lib/api-schemas';
import { googleCheckFor } from '@/features/google/load';
import { rcCheckFor } from '@/features/ringcentral/load';
import type { LoadBoardAccount } from '@/features/load-boards/seats';
import { ItAccountRequestView, type AccountRequestDetail } from '@/features/it/accounts';
import { HelpTicketPage } from '@/features/it/help-ticket';
import { ItLeave } from '@/features/it/leave';
import { ItOnboarding } from '@/features/it/onboarding';
import { ItRemoval } from '@/features/it/removal';
import { SeatRequestView, type SeatRequestDetail } from '@/features/it/seat-request';
import type { ItDetail, LeaveDetail, RemovalDetail } from '@/features/it/types';

// Section 95: one copy of each task for its full page and its window over IT tasks. Null when it isn't there.
const isId = (id: string) => /^[0-9a-f-]{36}$/.test(id);

/** A setup checklist, with what Google (section 71) and RingCentral (section 85) say, asked for alongside it, as below. */
export async function setupTask(id: string) {
  const identity = await requirePage('it'); if (!isId(id)) return null;
  // The load board accounts IT picks from in Approved business software (section 48).
  const [response, google, rc, accounts] = await Promise.all([apiRequest(`it/onboarding/${id}`), googleCheckFor('setup', id), rcCheckFor('setup', id), apiRequest('lists/load-board-accounts?status=ACTIVE')]);
  if (response.status === 404) return null; if (!response.ok) throw new Error('Unable to load IT onboarding');
  const loadBoardAccounts = accounts.ok ? (await readResponse<{ items: LoadBoardAccount[] }>(accounts, 'load board accounts', loadBoardAccountsSchema).catch(() => ({ items: [] as LoadBoardAccount[] }))).items.filter(item => !item.placeholder && !item.archived) : [];
  const readOnly = readsItOnly(identity.user.role);
  return <ItReadOnly on={readOnly}><ItOnboarding google={google} rc={rc} emergency={!!identity.user.emergency} readOnly={readOnly} initial={await readResponse<ItDetail>(response, 'IT onboarding request', itDetailSchema)} loadBoardAccounts={loadBoardAccounts} /></ItReadOnly>;
}
/** A removal checklist. */
export async function removalTask(id: string) {
  const identity = await requirePage('it'); if (!isId(id)) return null;
  const [response, google, rc] = await Promise.all([apiRequest(`it/removals/${id}`), googleCheckFor('removal', id), rcCheckFor('removal', id)]);
  if (response.status === 404) return null; if (!response.ok) throw new Error('Unable to load the removal request');
  const readOnly = readsItOnly(identity.user.role);
  return <ItReadOnly on={readOnly}><ItRemoval google={google} rc={rc} emergency={!!identity.user.emergency} readOnly={readOnly} initial={await readResponse<RemovalDetail>(response, 'IT removal request', itRemovalSchema)} /></ItReadOnly>;
}
/** Suspending or restoring someone's accounts for their leave (section 35). */
export async function leaveTask(id: string) {
  const identity = await requirePage('it'); if (!isId(id)) return null;
  const [response, google, rc] = await Promise.all([apiRequest(`it/leave/${id}`), googleCheckFor('leave', id), rcCheckFor('leave', id)]);
  if (response.status === 404) return null; if (!response.ok) throw new Error('Unable to load the leave checklist');
  const readOnly = readsItOnly(identity.user.role);
  return <ItReadOnly on={readOnly}><ItLeave google={google} rc={rc} emergency={!!identity.user.emergency} readOnly={readOnly} initial={await readResponse<LeaveDetail>(response, 'IT leave checklist', itLeaveSchema)} /></ItReadOnly>;
}
/** IT's checklist for a request about company accounts (section 33). */
export async function accountTask(id: string) {
  const identity = await requirePage('it'); if (!isId(id)) return null;
  const [response, google] = await Promise.all([apiRequest(`it/accounts/${id}`), googleCheckFor('account', id)]);
  if (response.status === 404) return null; if (!response.ok) throw new Error('Unable to load the request');
  const readOnly = readsItOnly(identity.user.role);
  return <ItReadOnly on={readOnly}><ItAccountRequestView google={google} emergency={!!identity.user.emergency} readOnly={readOnly} initial={await readResponse<AccountRequestDetail>(response, 'IT account request', itAccountRequestSchema)} /></ItReadOnly>;
}
/** IT's task for a load board seat request (section 48: LbItTaskScreen). */
export async function seatTask(id: string) {
  const identity = await requirePage('it'); if (!isId(id)) return null;
  const response = await apiRequest(`load-board-requests/${id}`);
  if (response.status === 404) return null; if (!response.ok) throw new Error('Unable to load the request');
  const readOnly = readsItOnly(identity.user.role);
  return <ItReadOnly on={readOnly}><SeatRequestView readOnly={readOnly} data={await readResponse<SeatRequestDetail>(response, 'load board seat request', seatRequestDetailSchema)} /></ItReadOnly>;
}
/** A help request (section 69). */
export async function helpTask(id: string) {
  const identity = await requirePage('it'); if (!isId(id)) return null;
  const response = await apiRequest(`it/help/${id}`);
  if (response.status === 404) return null; if (!response.ok) throw new Error('Unable to load the help request');
  return <ItReadOnly help on={readsItOnly(identity.user.role)}><HelpTicketPage data={await readResponse<HelpTicket>(response, 'Help request', helpTicketSchema)} /></ItReadOnly>;
}
