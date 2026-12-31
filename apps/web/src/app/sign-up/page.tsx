import type { Metadata } from 'next';
import { SignUpPage } from '@/features/sign-up/sign-up-page';
import { SignInShell } from '@/features/auth/sign-in-frame';
export const metadata: Metadata = { title: 'Sign up', robots: { index: false, follow: false }, referrer: 'no-referrer' };
/** Section 104: a new staff member's sign-up link. The secret is after the #, so it never reaches a server in an address. */
export default function Page() { return <SignInShell wide><SignUpPage /></SignInShell>; }
