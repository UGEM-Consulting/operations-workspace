import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { readBackendConfig } from './backend-connection';
import { sessionCookieName } from './session-cookie';
import { identitySchema, readResponse } from './api-schemas';
import type { NavigationItem } from './navigation';
import { DEMO_ROLE_COOKIE, demoFetch, isDemo } from './demo-mode';
export interface StaffUser { id: string; firstName: string; lastName: string; email: string; role: string; status: string; /** The emergency administrator (section 67); an older API leaves it out. */ emergency?: boolean; /** Can also run load recoveries (section 102); an older API leaves it out. */ runsLoadRecoveries?: boolean; mfaEnabled?: boolean; mfaMethod?: 'TOTP' | 'EMAIL' | null; google?: { emailDiffers: boolean; lastSignInAt: string | null } | null; }
/** coDriver (section 76): the Co-driver button shows; an older API leaves it out, and the web shows none. */
/** claimsCoDriver (section 80): the claims Co-driver button shows on Insurance pages; an older API leaves it out. */
/** staffCoDriver (section 81 slice 6): Co-driver for staff, "Ask IT how"; an older API leaves it out, and the web shows none. */
export interface Identity { user: StaffUser; navigation: NavigationItem[]; landingPage: string; coDriver?: boolean; claimsCoDriver?: boolean; staffCoDriver?: boolean; }
export function backendConfig() {
  return readBackendConfig(process.env);
}
export async function apiRequest(path: string) {
  // The live demo answers from fictional records in this process; it never calls the API.
  if (isDemo()) return demoFetch('GET', path, (await cookies()).get(DEMO_ROLE_COOKIE)?.value);
  const { base, key } = backendConfig();
  const jar = await cookies();
  const name = sessionCookieName('staff');
  const session = jar.get(name);
  try {
    return await fetch(`${base}/api/${path}`, { headers: { 'x-workspace-key': key, cookie: session ? `${name}=${session.value}` : '' }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
  } catch {
    throw new Error('The authentication service is unavailable. Please try again.');
  }
}
export const getIdentity = cache(async (): Promise<Identity | null> => {
  const jar = await cookies();
  const name = sessionCookieName('staff');
  // No cookie means there is no session to verify. Never treat an API outage as a valid session.
  if (!jar.get(name)?.value && !isDemo()) return null;
  const response = await apiRequest('auth/me');
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('The authentication service is unavailable. Please try again.');
  return readResponse<Identity>(response, 'identity', identitySchema);
});
export async function requireIdentity() {
  const identity = await getIdentity();
  if (!identity) redirect('/login');
  return identity;
}
export async function requirePage(key: string) {
  const identity = await requireIdentity();
  const response = await apiRequest(`access/${encodeURIComponent(key)}`);
  if (response.status === 401) redirect('/login');
  // Someone with view-only access gets the page that says what they can view instead (ViewOnlyNoAccessScreen).
  if (response.status === 403) redirect(identity.navigation.some(item => item.href.startsWith('/view/')) ? '/view/no-access' : '/access-denied');
  if (!response.ok) throw new Error('The authorization service is unavailable. Please try again.');
  return identity;
}
