/**
 * Section 93: how an email failure is told apart, and which failures are never tried again. Only these codes are logged or
 * stored: a raw message can contain an address or the server's answer.
 */
const SAFE_FAILURE_CODES = new Set(['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET', 'ETLS', 'EPROTOCOL']);
/** The email server refused the workspace's sign-in. */
export const SIGN_IN_REFUSED = 'EAUTH';
/** One person's address was refused: their mistake to correct, not email failing. */
export const ADDRESS_REFUSED = 'EENVELOPE';
/** The email server accepts the sign-in but not the message or the sending address: it is refusing the workspace. */
export const EMAIL_REFUSED = 'EMAIL_REFUSED';

/** The safe code for a failure. Nodemailer calls every refused envelope EENVELOPE, so the SMTP command says whose fault it is. */
export function deliveryFailureCode(error: unknown): string {
  const { code, command } = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; command?: unknown };
  if (code === 'EMESSAGE') return EMAIL_REFUSED;
  if (code === 'EENVELOPE') return command === 'MAIL FROM' || command === 'DATA' ? EMAIL_REFUSED : ADDRESS_REFUSED;
  return typeof code === 'string' && SAFE_FAILURE_CODES.has(code) ? code : 'SEND_FAILED';
}

/**
 * Failures a later attempt can't fix, for email itself and the three outboxes: the sign-in, the address or the message, a
 * blocked bot, nowhere to send it, or nobody it is for any more.
 */
export const NEVER_RETRY: ReadonlySet<string> = new Set([SIGN_IN_REFUSED, ADDRESS_REFUSED, EMAIL_REFUSED, 'FORBIDDEN', 'REJECTED', 'NO_ADDRESS', 'NOT_CONNECTED', 'DISABLED', 'INACTIVE', 'NO_LONGER_DUE', 'NOT_RECIPIENT']);
