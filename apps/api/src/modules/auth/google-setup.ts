import type { ConfigService } from '@nestjs/config';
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

/** Offered while Sign in with Google is set up and on, and they aren't linked yet. */
export async function googleSetupOffered(db: DataSource, config: ConfigService, userId: string) {
  if (!config.get<string>('GOOGLE_OAUTH_CLIENT_ID')) return false;
  const [row] = await db.query(`SELECT COALESCE((SELECT "signInOn" FROM google_settings WHERE id = 1), false)
    AND NOT EXISTS (SELECT 1 FROM staff_google_links WHERE "userId" = $1) AS offered`, [userId]) as { offered: boolean }[];
  return !!row?.offered;
}
