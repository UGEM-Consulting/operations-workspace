// Section 104: the words, the code and the answers of the sign-up page, free of components so they can be tested.
import { PASSWORD_RULE, PASSWORDS_DIFFER, passwordFits } from '../auth/password-rule.ts';

/** A role's name in a sentence: "a dispatch manager", "an insurance and claims manager", but "a Safety lead", as Safety is a department's name. */
export function aRole(label: string): string {
  const name = label.startsWith('Safety ') ? label : label[0].toLowerCase() + label.slice(1);
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
}
// No letters or digits that look alike when someone reads them out: 0 O, 1 I L. The API takes only these (sign-ups.dto.ts).
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
/** 6 letters and digits, each as likely as the others. */
export function newCode(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = bytes => crypto.getRandomValues(bytes)): string {
  let code = '';
  // A byte past the last whole run of the letters would make some more likely, so it is thrown away.
  while (code.length < 6) for (const byte of random(new Uint8Array(12))) if (code.length < 6 && byte < 256 - 256 % LETTERS.length) code += LETTERS[byte % LETTERS.length];
  return code;
}
/** In two halves, easier to read out. */
export const shownCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

export interface SignUpDetails { firstName: string; lastName: string; email: string; password: string }
export type SignUpField = keyof SignUpDetails | 'confirm';
export const FIELDS: SignUpField[] = ['firstName', 'lastName', 'email', 'password', 'confirm'];
export const EMAIL_WRONG = 'Enter a whole email address, like name@example.com.';
/** What is wrong with what they typed, by field; nothing is sent while there is any. */
export function wrongFields({ firstName, lastName, email, password }: SignUpDetails, confirm: string): Partial<Record<SignUpField, string>> {
  return { ...(!firstName && { firstName: 'Enter your first name.' }), ...(!lastName && { lastName: 'Enter your last name.' }),
    ...(!email ? { email: 'Enter your work email.' } : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && { email: EMAIL_WRONG }),
    ...(!passwordFits(password) ? { password: PASSWORD_RULE } : password !== confirm && { confirm: PASSWORDS_DIFFER }) };
}

/** What an ApiError says; null for an answer that isn't one. */
export interface Failure { kind?: string; status?: number; message: string; reason?: { code?: string } }
export type Answer = 'waiting' | 'used' | 'approved' | 'ended' | 'incomplete' | 'tooMany' | 'notReady';
/** The page that says a refusal, when it is about the link itself. An older API has no such route and gives no reason. */
const aboutTheLink = (failure: Failure | null): Answer | null =>
  failure?.reason?.code === 'LINK_ENDED' ? 'ended' : failure?.reason?.code === 'LINK_USED' ? 'used' : null;
/** The page after the link couldn't be opened. */
export const afterOpening = (failure: Failure | null): Answer => aboutTheLink(failure) ?? (failure?.status === 429 ? 'tooMany' : 'notReady');
/**
 * What to show after a send that wasn't answered as sent. `resent`: from "We don't know if it was sent", which stays until an answer
 * settles it. A 400 settles it: the API checks what was typed before it saves anything, so they go back to the form.
 */
export function afterSending(failure: Failure | null, resent: boolean): { answer: Answer } | { lost: true } | { form: Partial<Record<SignUpField, string>> } | { trouble: { title: string; text: string } } {
  const answer = aboutTheLink(failure);
  if (answer) return { answer };
  if (failure?.status === 400) return /email/i.test(failure.message) ? { form: { email: EMAIL_WRONG } } : { form: {} };
  const busy = failure?.status === 429;
  if (resent) return { trouble: { title: 'That didn’t work', text: busy ? failure.message : 'The workspace can’t be reached. Try again in a few minutes.' } };
  // What was sent may have arrived although no answer did.
  if (!failure || failure.kind === 'network' || failure.kind === 'unavailable' || (failure.status ?? 0) >= 500) return { lost: true };
  return { trouble: { title: 'It wasn’t sent', text: busy ? `${failure.message} What you typed is still here.` : NOT_SENT } };
}
export const NOT_SENT = 'The workspace can’t be reached. What you typed is still here. Try again in a few minutes.';
/** A refusal of what was typed that names no field. */
export const CHECK_IT = { title: 'It wasn’t sent', text: 'Something you typed wasn’t accepted. Check it, then send it again.' };
