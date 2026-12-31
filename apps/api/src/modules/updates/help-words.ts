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
    'мышь', 'мышк', 'наушник', 'гарнитур'],
  SIGN_IN: ['password', 'passcode', 'sign in', 'sign-in', 'signin', 'log in', 'login', 'locked', 'two-step', '2fa', 'authenticator', 'parol', 'пароль', 'парол',
    'логин', 'войти', 'вход', 'заблокир', 'кирүү', 'кире ал', 'сыр сөз', 'сырсөз', 'аутентиф'],
};
const LETTER = /[\p{L}\p{N}]/u;
/** Every place the word appears is checked, so "dat" inside "update" never hides a later "DAT". */
const boundary = (text: string, word: string) => {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    const before = at === 0 ? ' ' : text[at - 1], after = text[at + word.length] ?? ' ';
    // A short word (dat, sms) must stand alone, so data or smsc never match.
    if (!LETTER.test(before) && (word.length > 3 || !LETTER.test(after))) return true;
  }
  return false;
};
/** The kind the words point to, or null. A product named (DAT, RingCentral, email) wins over general sign-in words: "can’t log in to DAT" is a load board problem. */
export function suggestKind(text: string): HelpKind | null {
  const folded = foldEach(text);
  for (const kind of ['LOAD_BOARD', 'RINGCENTRAL', 'EMAIL', 'DEVICE', 'SIGN_IN'] as (keyof typeof WORDS)[]) if (WORDS[kind].some(word => boundary(folded, word))) return kind;
  return null;
}
/** Section 73: a request whose answers are notes (IT added, forwarded or found it, or it has no chat): nobody is messaged. One rule, in SQL. */
export const ANSWERS_ARE_NOTES_SQL = `(quiet OR "chatKind" = 'NONE')`;
/** The language a ticket was written in: Kyrgyz by its own letters or words, Russian for other Cyrillic, else English. */
export function helpLanguage(text: string): 'en' | 'ru' | 'ky' {
  if (/[ңөүҢӨҮ]/.test(text) || /(иштебей|кирүү|болбой)/i.test(text)) return 'ky';
  if (/[а-яё]/i.test(text)) return 'ru';
  return 'en';
}

const PASSWORD_WORD = /(password|passcode|passwd|parol|пароль|парол|сыр\s*сөз|сырсөз)/iu;
const ERROR_CODE = /(error|err|ошибк|ката)\S*\s+(code|kod|код)|(code|kod|код)\s+(of\s+)?(error|ошибк)/iu;
const CODE_WORD =/(^|[^\p{L}])(code|kod|pin|код|пин)([^\p{L}]|$)/iu;
const ERROR_WORD = /^(error|err|errors|ошибк\S*|ката\S*|code|код\S*)$/iu;
const PASSWORD_IS = /^(is|was|now|new|это|был|теперь|новый|-|—|:)$/iu;
/**
 * Something that looks like a password, after the password word: a word of 4 or more characters mixing letters with digits or
 * symbols, or 4 or more digits. Never an email or @username, a web address, a name_with_underscores, a hex error (0x80070005),
 * or a word right after "error" or "code".
 */
function secretLike(rest: string) {
  // Only next to the password word: its phrase (up to a comma, full stop or new line) and at most its next 4 words, so
  // "Forgot my password, call me at ext 4521" keeps its extension.
  const phrase = rest.split(/[,;.!?](?=\s|$)|\n/)[0];
  const words = phrase.split(/\s+/).filter(Boolean).slice(0, 4).map(word => word.replace(/^[("'«“]+|[)"'»”.,;:!?]+$/g, '')).filter(Boolean);
  return words.some((word, index) => {
    if (word.length < 4 || word.includes('@') || /^(https?:|www\.)/i.test(word) || /^0x[0-9a-f]+$/i.test(word) || (index > 0 && ERROR_WORD.test(words[index - 1]))) return false;
    // Digits alone count only straight after the password word or after "is" ("password 483920", "password is 483920"), never
    // a number further on ("my password doesn't work for 4521").
    if (/^\d+$/.test(word)) return index === 0 || (index === 1 && PASSWORD_IS.test(words[0]));
    if (/^[\p{L}_.-]+$/u.test(word)) return false;
    return /\p{L}/u.test(word) && /[\d!#$%^&*+=?~]/.test(word);
  });
}
/** Section 104: a staff sign-up link, or its secret on its own (never another link's, which has a # before it). Whoever has it can sign up. */
const SIGN_UP_LINK = /\/sign-up\/?#[0-9a-f]{16,}|(?<![0-9a-z#/])[0-9a-f]{64}(?![0-9a-z])/i;
export const isSignUpLink = (text: string) => SIGN_UP_LINK.test(text);
export const SIGN_UP_LINK_REPLY = 'That was a sign-up link. Ask the administrator to cancel it and share a new one.';
/**
 * PASSWORD when the message clearly holds one (a password word next to something that looks like a password, an SSN or a sign-up link):
 * deleted from the group, its text never stored. CODE when it may hold a code ("code 482913"): its text is hidden on the ticket
 * only, since code words are common ("error code 0x80070005"). Null otherwise.
 */
export function secretIn(text: string): 'PASSWORD' | 'CODE' | null {
  if (!text) return null;
  if (looksLikeSsn(text) || isSignUpLink(text)) return 'PASSWORD';
  // Every password word is checked, not only the first ("Password reset didn't work. My new password: Xy7!pq9").
  for (const words of text.matchAll(new RegExp(PASSWORD_WORD.source, 'giu')))
    if (secretLike(text.slice(words.index + words[0].length))) return 'PASSWORD';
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
  'ыракмат', 'түшүндүм', 'works', 'working', "it's", 'now', 'fixed', 'all', 'done', 'again', 'работает', 'заработало', 'всё', 'все', 'теперь', 'уже', 'иштеди', 'иштейт', 'болду']);
const BROKEN = ['not working', 'doesn\'t work', 'doesnt work', 'isn\'t working', 'isnt working', 'won\'t', 'wont', 'can\'t', 'cant', 'cannot', 'can not', 'unable', 'broken', 'is down',
  'error', 'crash', 'stuck', 'locked out', 'not loading', 'не работает', 'не работают', 'не открывается', 'не открываются', 'не могу', 'не получается', 'ошибка', 'ошибку', 'сломал',
  'не грузит', 'не заходит', 'не входит', 'зависает', 'завис', 'иштебей', 'иштебейт', 'болбой', 'ачылбай', 'кире албай', 'кирбей'];
const ASKING = ['can you', 'could you', 'please', 'pls', 'plz', 'add ', 'need ', 'set up', 'setup', 'create', 'reset', 'change', 'нужно', 'нужен', 'нужна', 'добавь', 'добавьте', 'можешь',
  'можете', 'пожалуйста', 'сделай', 'сделайте', 'поменяй', 'керек', 'кошуп', 'кошуңуз', 'жардам'];
/**
 * A phrase as whole words: it starts a word ("cant" never matches inside "applicant", "error" inside "terror"), and an English one
 * also ends one, allowing s, es, d, ed or ing ("errors", "crashed"); Russian and Kyrgyz phrases are word starts, so endings match.
 */
function hasPhrase(text: string, phrase: string) {
  const word = phrase.trim(), escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const end = /^[a-z' ]+$/.test(word) ? '(?:s|es|d|ed|ing)?(?![\\p{L}\\p{N}])' : '';
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}${end}`, 'u').test(text);
}
export function mentionRules(text: string): 'NOTHING' | 'NEEDS_HELP' | 'REQUEST' | null {
  const folded = foldEach(text.replace(/@[A-Za-z0-9_]+/g, ' ')).replace(/’/g, '\'');
  const words = folded.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (!words.length || (words.length <= 5 && words.every(word => NOTHING_WORDS.has(word)))) return 'NOTHING';
  if (BROKEN.some(phrase => hasPhrase(folded, phrase))) return 'NEEDS_HELP';
  if (ASKING.some(phrase => hasPhrase(folded, phrase))) return 'REQUEST';
  return null;
}

/** Section 81 slice 6: What a staff question is about, for matching guides and for counting questions no guide covered (never the words). */
export const STAFF_TOPICS: { key: string; label: string; words: RegExp }[] = [
  { key: 'EMAIL', label: 'Email', words: /google|gmail|e-?mail|inbox|почт|имейл|мейл/i },
  { key: 'SIGN_IN', label: 'Sign-in or password', words: /sign ?in|log ?in|password|2-?step|two-step|verification|парол|войти|вход|логин/i },
  { key: 'RINGCENTRAL', label: 'RingCentral', words: /ring ?central|\brc\b|phone|extension|\bsms\b|voicemail|телефон|звон|добавочн/i },
  { key: 'LOAD_BOARD', label: 'Load board', words: /\bdat\b|truckstop|load ?board|борд/i },
  { key: 'DEVICE', label: 'Computer or phone', words: /laptop|computer|printer|monitor|headset|keyboard|ноутбук|компьютер|принтер|монитор|наушник/i },
  { key: 'TELEGRAM', label: 'Telegram', words: /telegram|телеграм/i },
  { key: 'WORKSPACE', label: 'The workspace', words: /workspace|воркспейс/i },
];
export const STAFF_TOPIC_LABEL: Record<string, string> = { ...Object.fromEntries(STAFF_TOPICS.map(topic => [topic.key, topic.label])), OTHER: 'Something else' };
export const staffTopicOf = (text: string) => STAFF_TOPICS.find(topic => topic.words.test(text))?.key ?? 'OTHER';
