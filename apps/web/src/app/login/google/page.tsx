import { GoogleCallbackView } from '@/features/auth/google-sign-in';
import { SignInHeading, SignInShell } from '@/features/auth/sign-in-frame';
export const metadata = { title: 'Signing in with Google' };
/** Section 71 part 1: where Google sends the browser back after Sign in with Google (the OAuth client's redirect URI). */
export default function GoogleReturnPage() {
  return <SignInShell><SignInHeading title="Sign in with Google" description="Checking your Google account." /><GoogleCallbackView /></SignInShell>;
}
