import 'server-only';
import { apiRequest } from '@/lib/auth';
import { rcCheckSchema, readResponse } from '@/lib/api-schemas';
import type { RcCheck } from './types';

/** What RingCentral says on one IT checklist (section 85). An older API (404), a role without it or any failure leaves it out. */
export async function rcCheckFor(kind: 'setup' | 'removal' | 'leave', id: string): Promise<RcCheck | null> {
  const response = await apiRequest(`ringcentral/checks/${kind}/${id}`).catch(() => null);
  if (!response?.ok) return null;
  return readResponse<RcCheck>(response, 'RingCentral check', rcCheckSchema).catch(() => null);
}
