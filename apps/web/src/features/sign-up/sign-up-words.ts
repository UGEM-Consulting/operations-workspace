// Section 104: the words and the code of the sign-up page, free of components so they can be tested.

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
export const PASSWORD_RULE = 'Use 12–128 characters. A passphrase of several unrelated words works well.';
export const EMAIL_WRONG = 'Enter a whole email address, like name@example.com.';
/** What is wrong with what they typed, by field; nothing is sent while there is any. */
export function wrongFields({ firstName, lastName, email, password }: SignUpDetails, confirm: string): Partial<Record<SignUpField, string>> {
  return { ...(!firstName && { firstName: 'Enter your first name.' }), ...(!lastName && { lastName: 'Enter your last name.' }),
    ...(!email ? { email: 'Enter your work email.' } : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && { email: EMAIL_WRONG }),
    ...(password.length < 12 || password.length > 128 ? { password: PASSWORD_RULE } : password !== confirm && { confirm: 'The passwords do not match.' }) };
}
