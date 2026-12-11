import { apiRequest, requirePage } from '@/lib/auth';
import { googleStatusSchema, mfaStatusSchema, readResponse, savedSignatureSchema, staffTelegramSchema } from '@/lib/api-schemas';
import { GoogleAccountCard, type GoogleStatus } from '@/features/auth/google-sign-in';
import { TelegramAlerts, TelegramAlertsUnavailable, type StaffTelegram } from '@/features/auth/telegram-alerts';
import { PageHeader } from '@/components/workspace-ui';
import { AccountSecurity, PasswordSettings, type MfaStatus } from '@/features/auth/account-security';
import { SavedSignatureSettings, type SavedSignature } from '@/features/auth/saved-signature';
import { TrustedDevices } from '@/features/auth/trusted-devices';
export const metadata = { title: 'Account security' };
// Managers and administrators countersign NDAs during approval, so they can keep a saved signature.
const APPROVERS = ['SYSTEM_ADMIN', 'DISPATCHER_MANAGER', 'GENERAL_MANAGER'];
export default async function AccountSecurityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const identity = await requirePage('security');
  const approver = APPROVERS.includes(identity.user.role);
  const [response, signatureResponse, telegramResponse, googleResponse] = await Promise.all([apiRequest('auth/mfa'), approver ? apiRequest('staff/signature') : null, identity.user.role === 'VIEWER' ? null : apiRequest('staff/telegram'),
    apiRequest('auth/google').catch(() => null)]);
  if (!response.ok || (signatureResponse && !signatureResponse.ok)) throw new Error('Unable to load account security');
  const status = await readResponse<MfaStatus>(response, 'MFA status', mfaStatusSchema);
  const signature = signatureResponse ? await readResponse<{ saved: SavedSignature | null }>(signatureResponse, 'saved signature', savedSignatureSchema) : null;
  // An API older than staff alerts has no such route (404): the card is then left out. Any other failure shows an error in the card.
  // View only accounts get no workspace alerts, so they have nothing to connect.
  const telegram = telegramResponse?.ok ? await readResponse<StaffTelegram>(telegramResponse, 'Telegram alerts', staffTelegramSchema) : null;
  // Section 71 part 1: Sign in with Google. An older API (404) or a failure leaves the card out; the rest of the page works.
  const google = googleResponse?.ok ? await readResponse<GoogleStatus>(googleResponse, 'Google sign-in', googleStatusSchema).catch(() => null) : null;
  const query = await searchParams;
  const telegramFailed = !!telegramResponse && !telegramResponse.ok && telegramResponse.status !== 404;
  return <div className="space-y-6"><PageHeader eyebrow="Your account" title="Account security" description="How you sign in to the workspace, and your saved signature for approvals." />
    <div className="grid max-w-3xl gap-6"><PasswordSettings account={identity.user.email} />{google && <GoogleAccountCard status={google} email={identity.user.email} codeNeeded={status.enabled} viaEmail={status.method === 'EMAIL'} justLinked={query.google === 'linked'} />}<AccountSecurity status={status} newAuthenticator={query['new-authenticator'] === '1'} devices={<TrustedDevices />} />{telegram && <TelegramAlerts initial={telegram} role={identity.user.role} />}{telegramFailed && <TelegramAlertsUnavailable />}{signature && <SavedSignatureSettings initial={signature.saved} />}</div></div>;
}
