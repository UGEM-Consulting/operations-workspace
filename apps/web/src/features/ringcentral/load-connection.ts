import 'server-only';
import { rcConnectionSchema, readResponse } from '@/lib/api-schemas';
import { apiRequest } from '@/lib/auth';
import type { RcConnection } from './types';

/** One MC's RingCentral connection, or null (none, no access, or an older API). */
export async function loadRcConnection(id: string): Promise<RcConnection | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const response = await apiRequest(`ringcentral/connections/${id}`);
  if ([400, 403, 404].includes(response.status)) return null;
  if (!response.ok) throw new Error('Unable to load the RingCentral connection');
  return readResponse<RcConnection>(response, 'RingCentral connection', rcConnectionSchema);
}
