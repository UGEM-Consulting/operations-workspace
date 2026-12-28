import { ItReadOnly, readsItOnly } from '@/features/it/read-only';
import { apiRequest, requirePage } from '@/lib/auth';
import { itAccountRequestSchema, readResponse, seatRequestDetailSchema } from '@/lib/api-schemas';
import { googleCheckFor } from '@/features/google/load';
import { ItAccountRequestView, type AccountRequestDetail } from '@/features/it/accounts';
import { SeatRequestView, type SeatRequestDetail } from '@/features/it/seat-request';

// Section 95: one copy of each task for its full page and its window over IT tasks. Null when it isn't there.
const isId = (id: string) => /^[0-9a-f-]{36}$/.test(id);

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
