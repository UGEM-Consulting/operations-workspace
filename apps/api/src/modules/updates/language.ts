/**
 * Section 66 (approved 2026-12-09): the claims bot speaks the driver's language. Each truck group has one driver, so the bot learns
 * that driver's language from their own messages and remembers it for the group; nobody picks it. This file is the one rule for
 * reading a message's language and the group's, and holds the bot's own words in each language: fixed translations, checked once
 * by someone who writes the language before they're turned on. Claude never writes anything in a group.
 */
export type Lang = 'en' | 'ru' | 'ky';
/** What a report or question is written in: one language, or English with Russian while the group's language isn't known. */
export type ReportLang = Lang | 'en+ru';
export const LANGS: readonly Lang[] = ['en', 'ru', 'ky'];
/**
 * Whether the bot's Kyrgyz has been checked by someone who writes Kyrgyz. Until it is, a Kyrgyz group gets Russian: the bot's
 * words and the claims manager's Russian words, so no message mixes two languages. Turning it on means checking these words and
 * every saved Kyrgyz box on Groups and keywords, Claude's drafts included.
 */
export const KYRGYZ_CHECKED = false;
/** The language the bot writes in for a group's learned language (null: not known yet). */
export function writeIn(learned: Lang | null | undefined): ReportLang {
 if (!learned) return 'en+ru';
 return learned === 'ky' && !KYRGYZ_CHECKED ? 'ru' : learned;
}

// Reading a message ----------------------------------------------------------------------------------------------------------------
/** Letters only Kazakh has (ә ғ қ ұ і) or Ukrainian (ї є ґ): such a message counts as Russian, never Kyrgyz. */
const OTHER_CYRILLIC = /[әғқұһіїєґ]/i;
/** Letters only Kyrgyz has among the languages read here (Kazakh has them too, and is caught above). */
const KYRGYZ_LETTERS = /[ңөү]/i;
/** Common words, whole, that settle Kyrgyz or Russian. Words both languages share (бар, сен…) aren't on either list. */
const KYRGYZ_WORDS = new Set(['жок', 'эмес', 'менен', 'кетти', 'болду', 'келди', 'бир', 'деп', 'үчүн', 'жана', 'азыр', 'кийин', 'макул', 'рахмат', 'жакшы', 'ооба', 'кандай', 'эмне', 'качан', 'ким', 'бул', 'ошол', 'дагы', 'болот', 'керек', 'экен', 'калды', 'жатам', 'жатат', 'барам', 'келем', 'сынды']);
const RUSSIAN_WORDS = new Set(['не', 'что', 'нет', 'это', 'да', 'и', 'в', 'на', 'с', 'по', 'как', 'все', 'всё', 'уже', 'еще', 'ещё', 'там', 'здесь', 'сейчас', 'потом', 'было', 'есть', 'будет', 'когда', 'где', 'кто', 'спасибо', 'хорошо', 'ладно', 'груз', 'повредили', 'привет', 'тоже', 'только', 'очень', 'надо', 'можно']);
/** Words every language's drivers write the same way, and that say nothing about the language: never counted. */
const ANY_LANGUAGE = new Set(['ok', 'okay', 'okey', 'k', 'yes', 'no', 'bol', 'pod', 'gps', 'eta', 'mc', 'dot', 'vin', 'pls', 'plz', 'thx', 'hi', 'ок', 'окей', 'да', 'ага']);
/** A message needs at least this many letters (after the words above, links, numbers and anything mixing letters and digits) to count. */
const MIN_LETTERS = 6;
/** A message's language from its text: English, Russian or Kyrgyz; null when it has too little to go on (an "ok", a plate, a BOL). */
export function textLanguage(text: string | null | undefined): Lang | null {
 const value = (text ?? '').replace(/\/claim(@\w+)?|#claim|#R-\d+|R-\d+|https?:\/\/\S+|@\w+/gi, ' ')
  .split(/\s+/).filter(word => { const bare = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return bare && !/\d/.test(bare) && !ANY_LANGUAGE.has(bare); }).join(' ');
 const cyrillic = (value.match(/\p{Script=Cyrillic}/gu) ?? []).length, latin = (value.match(/\p{Script=Latin}/gu) ?? []).length;
 if (cyrillic + latin < MIN_LETTERS) return null;
 // The letters most of the message is written in: an English message with one Cyrillic name is English, and the other way round.
 if (latin > cyrillic) return 'en';
 if (OTHER_CYRILLIC.test(value)) return 'ru';
 // Weighed word by word: a word with ң, ө or ү counts for Kyrgyz unless it starts with a capital (a name or a place, like Өзгөн, in a
 // Russian message), as does a common Kyrgyz word; a common Russian word counts for Russian. Still unsure: Russian.
 let kyrgyz = 0, russian = 0;
 for (const word of value.split(/[^\p{L}]+/u)) {
  const lower = word.toLowerCase();
  if (KYRGYZ_WORDS.has(lower) || (KYRGYZ_LETTERS.test(word) && word[0] === lower[0])) kyrgyz++;
  if (RUSSIAN_WORDS.has(lower)) russian++;
 }
 return kyrgyz > russian ? 'ky' : 'ru';
}
/** Telegram's app language (from.language_code, like "ru" or "en-US"); anything else counts as nothing. Telegram has no Kyrgyz app language today. */
export function appLanguage(code: string | null | undefined): Lang | null {
 const base = (code ?? '').toLowerCase().split(/[-_]/)[0];
 return base === 'ru' || base === 'ky' || base === 'en' ? base : null;
}

// The group's language ---------------------------------------------------------------------------------------------------------------
/** The driver's last messages counted, newest last, one letter each (e, r, k). */
export const MARKS_KEPT = 10;
const MARK: Record<Lang, string> = { en: 'e', ru: 'r', ky: 'k' };
const FROM_MARK: Record<string, Lang> = { e: 'en', r: 'ru', k: 'ky' };
/** The marks with one more, keeping the last MARKS_KEPT. */
export const addMark = (marks: string, lang: Lang) => (marks + MARK[lang]).slice(-MARKS_KEPT);
/** The language most of the marks have; a tie goes to the language of the newest of them. Null with no marks. */
export function groupLanguage(marks: string): Lang | null {
 const count = new Map<string, number>();
 for (const mark of marks) count.set(mark, (count.get(mark) ?? 0) + 1);
 let best: string | null = null;
 for (const [mark, n] of count) {
  if (best === null || n > count.get(best)! || (n === count.get(best)! && marks.lastIndexOf(mark) > marks.lastIndexOf(best))) best = mark;
 }
 return best ? FROM_MARK[best] ?? null : null;
}

// The bot's own words ---------------------------------------------------------------------------------------------------------------------
/** Russian and Kyrgyz checked by someone who writes them before they're turned on (KYRGYZ_CHECKED). Report numbers and /claim stay as they are. */
const WORDS = {
 savedWhat: { en: 'Saved as {n}.|What happened?', ru: 'Сохранено как {n}.|Что случилось?', ky: '{n} болуп сакталды.|Эмне болду?' },
 saved: { en: '{n} saved.', ru: '{n} сохранено.', ky: '{n} сакталды.' },
 replyToAdd: { en: 'Reply to this message to add photos or details.', ru: 'Ответьте на это сообщение, чтобы добавить фото или подробности.', ky: 'Сүрөт же кошумча маалымат кошуу үчүн ушул билдирүүгө жооп бериңиз.' },
 replyToAddThem: { en: 'Reply to this message to add them.', ru: 'Ответьте на это сообщение, чтобы добавить их.', ky: 'Кошуу үчүн ушул билдирүүгө жооп бериңиз.' },
 photosHelp: { en: 'Photos that help:', ru: 'Эти фото помогут:', ky: 'Бул сүрөттөр жардам берет:' },
 photosHelpCargo: { en: 'Photos that help a cargo claim:', ru: 'Эти фото помогут по грузу:', ky: 'Жүк боюнча бул сүрөттөр жардам берет:' },
 photosWhenSafe: { en: 'When it’s safe, photos that help:', ru: 'Когда будет безопасно, эти фото помогут:', ky: 'Коопсуз болгондо, бул сүрөттөр жардам берет:' },
 CARGO: { en: '📦 Cargo', ru: '📦 Груз', ky: '📦 Жүк' },
 AUTO_LIABILITY: { en: '💥 Accident', ru: '💥 Авария', ky: '💥 Кырсык' },
 OWN_EQUIPMENT: { en: '🔧 Our truck', ru: '🔧 Наш грузовик', ky: '🔧 Биздин унаа' },
 OTHER: { en: 'Something else', ru: 'Другое', ky: 'Башка' },
 waiting: { en: '⏳ Waiting for the claims team', ru: '⏳ Ждём', ky: '⏳ Күтүүдө' },
 received: { en: '✅ Received by the claims team', ru: '✅ Получено', ky: '✅ Алынды' },
 claimOpened: { en: '📁 Claim {c} opened', ru: '📁 Заведено дело {c}', ky: '📁 {c} иши ачылды' },
 claimAdded: { en: '📁 Added to claim {c}', ru: '📁 Добавлено к делу {c}', ky: '📁 {c} ишине кошулду' },
 notAClaim: { en: '☑️ Looked at: not a claim', ru: '☑️ Проверено: не страховой случай', ky: '☑️ Каралды: камсыздандыруу окуясы эмес' },
 isClaim: { en: 'Is this a claim?', ru: 'Это страховой случай?', ky: 'Бул камсыздандыруу окуясыбы?' },
 newClaim: { en: 'New claim', ru: 'Новый случай', ky: 'Жаңы окуя' },
 notClaimButton: { en: 'Not a claim', ru: 'Нет', ky: 'Жок' },
 addTo: { en: 'Add to {n}', ru: 'Добавить к {n}', ky: '{n} кошуу' },
 no: { en: 'No', ru: 'Нет', ky: 'Жок' },
 addedTo: { en: 'Added to {n}.', ru: 'Добавлено к {n}.', ky: '{n} кошулду.' },
 okNotClaim: { en: 'OK, not a claim.', ru: 'Хорошо, не страховой случай.', ky: 'Макул, камсыздандыруу окуясы эмес.' },
 noAnswer: { en: 'No answer, so the claims team will look at it.', ru: 'Ответа нет, команда по страховым случаям посмотрит сама.', ky: 'Жооп жок, ошондуктан команда өзү карайт.' },
 handled: { en: 'The claims team already looked at this.', ru: 'Команда по страховым случаям уже посмотрела это.', ky: 'Команда муну буга чейин карап чыкты.' },
 savedAsReport: { en: 'Saved for the claims team as report {n}.', ru: 'Сохранено для команды по страховым случаям как {n}.', ky: 'Команда үчүн {n} болуп сакталды.' },
 addThese: { en: 'Add {what} to {n}?', ru: 'Добавить {what} к {n}?', ky: '{what} {n} кошулсунбу?' },
 /** In place of a report number the bot can no longer find. */
 theReport: { en: 'the report', ru: 'отчёту', ky: 'отчётко' },
} as const satisfies Record<string, Record<Lang, string>>;
export type WordKey = keyof typeof WORDS;
const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
/** One of the bot's sentences in a report's language. English with Russian: the English, then the Russian on the next line. */
export function say(lang: ReportLang, key: WordKey, values: Record<string, string> = {}, join = '\n'): string {
 if (lang === 'en+ru') return `${fill(WORDS[key].en, values)}${join}${fill(WORDS[key].ru, values)}`;
 return fill(WORDS[key][lang], values);
}
/**
 * A sentence whose values differ by language (a report number, or "the report" when it can't be found): English with Russian
 * fills each half with its own values. join: '\n' for messages, ' · ' for buttons.
 */
export function sayEach(lang: ReportLang, key: WordKey, values: (lang: Lang) => Record<string, string>, join = '\n'): string {
 if (lang !== 'en+ru') return fill(WORDS[key][lang], values(lang));
 const russian = fill(WORDS[key].ru, values('ru'));
 return `${fill(WORDS[key].en, values('en'))}${join}${join === '\n' ? russian : russian.replace(/^\p{Extended_Pictographic}️?\s*/u, '')}`;
}
/** The report's number, or "the report" in each language when it can't be found. */
export const reportOr = (n: string | null) => (lang: Lang) => ({ n: n ?? fill(WORDS.theReport[lang], {}) });
/** A button's words: short, so English with Russian joins them with a dot ("📦 Cargo · Груз"). */
export function button(lang: ReportLang, key: WordKey, values: Record<string, string> = {}): string {
 if (lang !== 'en+ru') return say(lang, key, values);
 return `${fill(WORDS[key].en, values)} · ${fill(WORDS[key].ru, values).replace(/^\p{Extended_Pictographic}️?\s*/u, '')}`;
}
/** The two halves of savedWhat ("Saved as R-0041." and "What happened?"), bold and plain in the report's message. */
export function savedWhat(lang: ReportLang, n: string): { bold: string; rest: string }[] {
 const parts = (l: Lang) => { const [bold, rest] = fill(WORDS.savedWhat[l], { n }).split('|'); return { bold, rest }; };
 return lang === 'en+ru' ? [parts('en'), parts('ru')] : [parts(lang)];
}
/** "this photo", "these 2 photos"… for the follow-up question, in each language. */
export function heldWords(lang: Lang, counts: { photos: number; videos: number; pdfs: number }): string {
 const total = counts.photos + counts.videos + counts.pdfs;
 if (lang === 'en') {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (total === 1) return `this ${counts.photos ? 'photo' : counts.videos ? 'video' : 'PDF'}`;
  return `these ${counts.pdfs || (counts.photos && counts.videos) ? plural(total, 'file') : counts.videos ? plural(counts.videos, 'video') : plural(counts.photos, 'photo')}`;
 }
 if (lang === 'ru') return total === 1 ? (counts.photos ? 'это фото' : counts.videos ? 'это видео' : 'этот PDF') : `эти файлы (${total})`;
 return total === 1 ? (counts.photos ? 'бул сүрөт' : counts.videos ? 'бул видео' : 'бул PDF') : `бул файлдар (${total})`;
}
