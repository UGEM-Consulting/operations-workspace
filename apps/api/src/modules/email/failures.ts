import type { MessageReason } from '../../common/delivery-reasons';

/**
 * Section 93: how an email failure is told apart. Only these codes are logged or stored: a raw message can contain an address or
 * the server's answer.
 */
const SAFE_FAILURE_CODES: ReadonlySet<string> = new Set<MessageReason>(['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET', 'ETLS', 'EPROTOCOL']);
/** The email server refused the workspace's sign-in. */
export const SIGN_IN_REFUSED = 'EAUTH';
/** One person's address was refused: their mistake to correct, not email failing. */
export const ADDRESS_REFUSED = 'EENVELOPE';
/** The email server accepts the sign-in but not the message or the sending address: it is refusing the workspace. */
export const EMAIL_REFUSED = 'EMAIL_REFUSED';

/** The safe code for a failure. Nodemailer calls every refused envelope EENVELOPE, so the SMTP command says whose fault it is. */
export function deliveryFailureCode(error: unknown): MessageReason {
  const { code, command } = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; command?: unknown };
  if (code === 'EMESSAGE') return EMAIL_REFUSED;
  if (code === 'EENVELOPE') return command === 'MAIL FROM' || command === 'DATA' ? EMAIL_REFUSED : ADDRESS_REFUSED;
  return typeof code === 'string' && SAFE_FAILURE_CODES.has(code) ? code as MessageReason : 'SEND_FAILED';
}
