/**
 * Section 93: every reason a message can be recorded with, across the five outboxes, whether it failed, waits for another try or
 * was skipped. Only these safe codes are stored or logged, never a service's own words. The senders are typed with this list, and
 * a web test fails for one System health has no words for (features/health/words.ts), or one written into SQL that isn't here.
 * Announcements' DELETE_ markers aren't reasons: they are about taking back a message that was sent.
 */
export const MESSAGE_REASONS = [
  // The email server (modules/email/failures.ts). SEND_FAILED: a failure with no safe code of its own.
  'EAUTH', 'EENVELOPE', 'EMAIL_REFUSED', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET', 'ETLS', 'EPROTOCOL', 'SEND_FAILED',
  // Telegram (modules/updates/telegram.client.ts).
  'FORBIDDEN', 'REJECTED', 'RATE_LIMITED', 'SERVER', 'TIMEOUT', 'NETWORK', 'CONFLICT', 'NOT_FOUND', 'NOT_MODIFIED', 'TOO_LARGE', 'NO_MESSAGE',
  // Nowhere to send it, or not set up.
  'DISABLED', 'NOT_CONNECTED', 'NO_ADDRESS', 'UNLINKED', 'INACTIVE',
  // No longer needed, or not for them any more.
  'NOT_RECIPIENT', 'NO_LONGER_DUE', 'NO_LONGER_TRUE', 'TAKEN_BACK', 'RENEWED', 'CHANGED', 'WAITING', 'CLOSED',
  // The sender itself: out of tries, sent but not confirmed, or an error of ours.
  'MAX_ATTEMPTS', 'UNCONFIRMED', 'FAILED',
] as const;
export type MessageReason = (typeof MESSAGE_REASONS)[number];

/**
 * Failures a later attempt can't fix, for email itself and the three outboxes that send to people: the sign-in, the address or
 * the message, a blocked bot, nowhere to send it, or nobody it is for any more.
 */
export const NEVER_RETRY: ReadonlySet<MessageReason> = new Set<MessageReason>(['EAUTH', 'EENVELOPE', 'EMAIL_REFUSED', 'FORBIDDEN', 'REJECTED', 'NO_ADDRESS', 'NOT_CONNECTED', 'DISABLED', 'INACTIVE', 'NO_LONGER_DUE', 'NOT_RECIPIENT']);
