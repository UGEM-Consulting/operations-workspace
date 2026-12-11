import { redirect } from 'next/navigation';
import { apiRequest, getIdentity } from '@/lib/auth';
import { googleSetupSchema, readResponse } from '@/lib/api-schemas';
import { GoogleSetupStep, type GoogleSetup } from '@/features/auth/google-setup';
import { SignInShell } from '@/features/auth/sign-in-frame';
export const metadata = { title: 'Sign in with Google next time?' };
/**
 * Section 71: the last, optional step of setting up an account. The API decides whether it is shown; anything else (an older
 * API, a failure, a session that didn't just set up an account) goes on to their landing page.
 */
export default async function LinkGooglePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const identity = await getIdentity();
  if (!identity) redirect('/login');
  const query = await searchParams;
  const response = await apiRequest('auth/google/setup').catch(() => null);
  const setup = response?.ok ? await readResponse<GoogleSetup>(response, 'Google setup', googleSetupSchema).catch(() => null) : null;
  const linked = query.linked === '1' && setup?.state === 'LINKED';
  if (!setup || (setup.state !== 'OFFER' && setup.state !== 'LATE' && !linked)) redirect(setup?.landingPage ?? identity.landingPage);
  return <SignInShell><GoogleSetupStep setup={setup} linked={linked} wrong={query.wrong === '1'} /></SignInShell>;
}
