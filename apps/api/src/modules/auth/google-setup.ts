import type { DataSource } from 'typeorm';

/**
 * Section 71, linking Google while setting up your account (GoogleSetupOfferScreen): the last, optional step of a sign-in
 * that began with a forced password change. Shared by MfaService (which ends that sign-in) and GoogleSignInService.
 */
export const GOOGLE_SETUP_PAGE = '/login/link-google';
/** How long after setup linking needs no password or code: they typed both minutes ago. */
export const SETUP_LINK_MS = 15 * 60_000;
/** After this the step is no longer shown at all (the page sends them to their landing page). */
export const SETUP_SHOWN_MS = 24 * 60 * 60_000;

/** The one rule for the 15 minutes, so the page and linking never disagree at its edge. */
export const withinSetupLink = (at: number | undefined, now = Date.now()) => !!at && now - at < SETUP_LINK_MS;
/** The one rule for how long the step is shown at all. */
export const withinSetupShown = (at: number | undefined, now = Date.now()) => !!at && now - at < SETUP_SHOWN_MS;

/**
 * Section 75, slice 4: an MC connection's sign-in may be used while it is live, its switch and its checks are on, its sign-in
 * client and secret are stored, and its service account key passed its test and wasn't refused since (a connection that
 * needs a new key pauses every part, sign-in included). The one rule, for SQL on google_connections aliased c.
 */
export const MC_SIGN_IN_READY = `c."removedAt" IS NULL AND c."signInOn" AND c."checksOn" AND c."oauthClientId" IS NOT NULL AND c."oauthSecretCiphertext" IS NOT NULL
  AND c."keyRefusedAt" IS NULL AND c."testPassedAt" IS NOT NULL`;
/** What the setup offer needs from GoogleOidc: the client for an email's domain while its sign-in is on. */
export interface GoogleClientSetup { forDomain(domain: string): Promise<{ connectionId: string | null } | null> }
/** An email's domain, lower case. */
export const domainOf = (email: string) => email.trim().toLowerCase().split('@')[1] ?? '';

/** The one rule for whether Sign in with Google is offered: the client is set up (GoogleOidc.configured) and the switch is on. */
export async function signInAvailable(db: DataSource, configured: boolean) {
  if (!configured) return false;
  const [row] = await db.query(`SELECT "signInOn" FROM google_settings WHERE id = 1`) as { signInOn: boolean }[];
  return !!row?.signInOn;
}

/**
 * Only a workspace email in the company's Google domain can be linked: Google signs in only that domain's accounts, and a
 * link accepts only the account with their own email. Someone at another MC's domain is never offered it.
 */
export const inCompanyDomain = (email: string, domain: string | null) => !!domain && email.toLowerCase().endsWith(`@${domain.toLowerCase()}`);

/**
 * Offered while Sign in with Google is on for their email's domain (the company's, or a connected MC's since section 75's
 * slice 4) and they aren't linked yet.
 */
export async function googleSetupOffered(db: DataSource, client: GoogleClientSetup, user: { id: string; email: string }) {
  if (!await client.forDomain(domainOf(user.email))) return false;
  const [linked] = await db.query(`SELECT 1 FROM staff_google_links WHERE "userId" = $1`, [user.id]) as unknown[];
  return !linked;
}
