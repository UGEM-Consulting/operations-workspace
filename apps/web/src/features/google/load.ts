import 'server-only';
import { apiRequest } from '@/lib/auth';
import { googleCheckSchema, readResponse } from '@/lib/api-schemas';
import type { GoogleCheck } from './types';

/**
 * What Google says on one IT checklist (section 71 part 2). An older API (404), a role without it, or any failure leaves
 * the lines out: the checklist works as before without them.
 */
export async function googleCheckFor(kind: 'setup' | 'removal' | 'leave' | 'account', id: string): Promise<GoogleCheck | null> {
  const response = await apiRequest(`google/checks/${kind}/${id}`).catch(() => null);
  if (!response?.ok) return null;
  return readResponse<GoogleCheck>(response, 'Google check', googleCheckSchema).catch(() => null);
}
