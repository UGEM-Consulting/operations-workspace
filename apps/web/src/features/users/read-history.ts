import { readResponse, securityHistorySchema, type SecurityHistory } from '../../lib/api-schemas.ts';
import { historyQuery } from './history-address.ts';

/** What the server page read: a page of events; updating, when the API is from before section 94; or failed. filters: as shown, after anything the API refused was left out. */
export type HistoryRead = { filters: Record<string, string> } & ({ state: 'ready'; data: SecurityHistory } | { state: 'updating' | 'failed' });

/** Section 94: a page of the history. An API from before it answers 404; a person who isn't there any more is left out, so everyone shows. */
export async function readHistory(request: (path: string) => Promise<Response>, filters: Record<string, string>, page: string): Promise<HistoryRead> {
  try {
    const response = await request(`security/history?${historyQuery(filters, page)}`);
    if (response.status === 404) return { state: 'updating', filters };
    if (response.status === 400 && filters.person) return await readHistory(request, { ...filters, person: '' }, '1');
    if (!response.ok) return { state: 'failed', filters };
    return { state: 'ready', filters, data: await readResponse<SecurityHistory>(response, 'Security history', securityHistorySchema) };
  } catch { return { state: 'failed', filters }; }
}
