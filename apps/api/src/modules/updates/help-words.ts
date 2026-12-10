import { looksLikeSsn } from '../safety/pii';
import { foldEach } from './keywords';

/**
 * Section 69: what a help request is about, the language it was written in, and whether it holds a password or code. Fixed word
 * lists in English, Russian and Kyrgyz (Cyrillic and common Latin spellings); no Claude. The bot only suggests a kind: the person
 * still taps to confirm.
 */
export const HELP_KINDS = ['EMAIL', 'RINGCENTRAL', 'LOAD_BOARD', 'DEVICE', 'SIGN_IN', 'OTHER'] as const;
export type HelpKind = (typeof HELP_KINDS)[number];
export const KIND_LABEL: Record<HelpKind, string> = { EMAIL: 'Email', RINGCENTRAL: 'RingCentral', LOAD_BOARD: 'Load board', DEVICE: 'Computer or phone',
  SIGN_IN: 'Sign-in or password', OTHER: 'Something else' };

// Word starts, compared after folding (capitals, ё). Kept short so endings match (почт finds почта, почту, почтой).
const WORDS: Record<Exclude<HelpKind, 'OTHER'>, string[]> = {
  EMAIL: ['email', 'e-mail', 'gmail', 'inbox', 'mailbox', 'pochta', 'почт', 'имейл', 'емейл', 'имэйл', 'письм', 'электрондук'],
  RINGCENTRAL: ['ringcentral', 'ring central', 'voicemail', 'extension', 'sms', 'call record', 'рингцентрал', 'ринг', 'звон', 'смс', 'чалуу', 'чала ал'],
  LOAD_BOARD: ['load board', 'loadboard', 'truckstop', 'dat', 'лоадборд', 'лоад борд', 'тракстоп', 'дат'],
  DEVICE: ['computer', 'laptop', 'monitor', 'printer', 'keyboard', 'mouse', 'headset', 'kompyuter', 'компьютер', 'ноутбук', 'принтер', 'монитор', 'клавиатур',
    'мыш', 'наушник', 'гарнитур'],
  SIGN_IN: ['password', 'passcode', 'sign in', 'sign-in', 'signin', 'log in', 'login', 'locked', 'two-step', '2fa', 'authenticator', 'parol', 'пароль', 'парол',
    'логин', 'войти', 'вход', 'заблокир', 'кирүү', 'кире ал', 'сыр сөз', 'сырсөз', 'аутентиф'],
};
const boundary = (text: string, word: string) => {
  const at = text.indexOf(word);
  if (at < 0) return false;
  const before = at === 0 ? ' ' : text[at - 1], after = text[at + word.length] ?? ' ';
  // A short word (dat, sms) must stand alone, so data or smsc never match.
  return !/[\p{L}\p{N}]/u.test(before) && (word.length > 3 || !/[\p{L}\p{N}]/u.test(after));
};
/** The kind the words point to, or null. A product named (DAT, RingCentral, email) wins over general sign-in words: "can’t log in to DAT" is a load board problem. */
export function suggestKind(text: string): HelpKind | null {
  const folded = foldEach(text);
  for (const kind of ['LOAD_BOARD', 'RINGCENTRAL', 'EMAIL', 'DEVICE', 'SIGN_IN'] as (keyof typeof WORDS)[]) if (WORDS[kind].some(word => boundary(folded, word))) return kind;
  return null;
}
/** The language a ticket was written in: Kyrgyz by its own letters or words, Russian for other Cyrillic, else English. */
export function helpLanguage(text: string): 'en' | 'ru' | 'ky' {
  if (/[ңөүҢӨҮ]/.test(text) || /(иштебей|кирүү|болбой)/i.test(text)) return 'ky';
  if (/[а-яё]/i.test(text)) return 'ru';
  return 'en';
}

const PASSWORD_WORD = /(password|passcode|passwd|parol|пароль|парол|сыр\s*сөз|сырсөз)/iu;
const ERROR_CODE = /(error|err|ошибк|ката)\S*\s+(code|kod|код)|(code|kod|код)\s+(of\s+)?(error|ошибк)/iu;
const CODE_WORD =/(^|[^\p{L}])(code|kod|pin|код|пин)([^\p{L}]|$)/iu;
// Something that looks like a password: 4 or more characters with no spaces, mixing letters with digits or symbols.
const SECRET_LIKE = /(^|\s)(?=\S*[\p{L}])(?=\S*[\d!@#$%^&*_+=?])\S{4,}(\s|$)|(^|\s)\d{4,}(\s|$)/u;
/**
 * PASSWORD when the message clearly holds one (a password word next to something that looks like a password, or an SSN):
 * deleted from the group, its text never stored. CODE when it may hold a code ("code 482913"): its text is hidden on the ticket
 * only, since code words are common ("error code 0x80070005"). Null otherwise.
 */
export function secretIn(text: string): 'PASSWORD' | 'CODE' | null {
  if (!text) return null;
  if (looksLikeSsn(text)) return 'PASSWORD';
  const words = PASSWORD_WORD.exec(text);
  if (words && SECRET_LIKE.test(text.slice(words.index + words[0].length))) return 'PASSWORD';
  // A code: a code word that isn't about an error ("error code", "код ошибки"), and a number of 4 to 8 digits on its own
  // (never one inside 0x80070005).
  const code = CODE_WORD.exec(text);
  if (code && !ERROR_CODE.test(text) && /(^|[^\p{L}\p{N}])\d{4,8}([^\p{L}\p{N}]|$)/u.test(text)) return 'CODE';
  return null;
}

/**
 * Section 69: sorts a message that @mentions an IT person, with fixed rules and no Claude. NOTHING for thanks, acknowledgements
 * and greetings on their own; NEEDS_HELP when something is broken or someone is blocked; REQUEST when it asks IT for something;
 * null when the rules can't tell (Claude, when it's on, decides; otherwise it becomes an ordinary ticket).
 */
const NOTHING_WORDS = new Set(['thanks', 'thank', 'you', 'thx', 'ty', 'tnx', 'ok', 'okay', 'k', 'kk', 'got', 'it', 'great', 'cool', 'nice', 'perfect', 'hi', 'hello', 'hey', 'good', 'morning',
  'спасибо', 'спс', 'благодарю', 'ок', 'окей', 'хорошо', 'понял', 'поняла', 'принял', 'отлично', 'супер', 'привет', 'здравствуйте', 'доброе', 'утро', 'салам', 'рахмат', 'чоң', 'макул', 'жакшы',
  'ыракмат', 'түшүндүм']);
const BROKEN = ['not working', 'doesn\'t work', 'doesnt work', 'isn\'t working', 'isnt working', 'won\'t', 'wont', 'can\'t', 'cant', 'cannot', 'can not', 'unable', 'broken', 'is down',
  'error', 'crash', 'stuck', 'locked out', 'not loading', 'не работает', 'не работают', 'не открывается', 'не открываются', 'не могу', 'не получается', 'ошибка', 'ошибку', 'сломал',
  'не грузит', 'не заходит', 'не входит', 'зависает', 'завис', 'иштебей', 'иштебейт', 'болбой', 'ачылбай', 'кире албай', 'кирбей'];
const ASKING = ['can you', 'could you', 'please', 'pls', 'plz', 'add ', 'need ', 'set up', 'setup', 'create', 'reset', 'change', 'нужно', 'нужен', 'нужна', 'добавь', 'добавьте', 'можешь',
  'можете', 'пожалуйста', 'сделай', 'сделайте', 'поменяй', 'керек', 'кошуп', 'кошуңуз', 'жардам'];
export function mentionRules(text: string): 'NOTHING' | 'NEEDS_HELP' | 'REQUEST' | null {
  const folded = foldEach(text.replace(/@[A-Za-z0-9_]+/g, ' ')).replace(/’/g, '\'');
  const words = folded.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (!words.length || (words.length <= 5 && words.every(word => NOTHING_WORDS.has(word)))) return 'NOTHING';
  if (BROKEN.some(phrase => folded.includes(phrase))) return 'NEEDS_HELP';
  if (ASKING.some(phrase => folded.includes(phrase))) return 'REQUEST';
  return null;
}
