import { redirect } from 'next/navigation';
import { LoginForm } from '@/features/auth/login-form';
import { GoogleSignInButton } from '@/features/auth/google-sign-in';
import { SignInHeading, SignInShell } from '@/features/auth/sign-in-frame';
import { apiRequest, getIdentity } from '@/lib/auth';
import { googleAvailableSchema, readResponse } from '@/lib/api-schemas';
import { brand } from '@/lib/brand';
export const metadata = { title: 'Sign in' };
export default async function LoginPage() {
  const identity = await getIdentity();
  if (identity) redirect(identity.landingPage);
  // Section 71 part 1: Sign in with Google above the password form, once an administrator turned it on. An older API (404)
  // or one that can't be reached leaves it out; the password form always works.
  const google = await apiRequest('auth/google/available')
    .then(response => response.ok ? readResponse<{ available: boolean; domain: string | null; emailFirst?: boolean }>(response, 'Google sign-in', googleAvailableSchema) : null).catch(() => null);
  return <SignInShell><SignInHeading title="Sign in" description={`Use your ${brand.companyName} work email.`} />
    {/* Section 75: with more than one company's sign-in on, the button asks for the work email first and hides the password form meanwhile. */}
    {google?.available ? <GoogleSignInButton domain={google.domain} emailFirst={!!google.emailFirst}><LoginForm /></GoogleSignInButton> : <LoginForm />}</SignInShell>;
}
