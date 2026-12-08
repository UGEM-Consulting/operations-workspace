/**
 * Keywords for claim reports (section 60, approved 2026-12-08) and the masking done before Claude reads a message (section 61).
 * Pure functions: the bot, Try a message and the settings all use these, so there is one rule.
 */

/** At most this many keywords, each at most this long; `*` ends a keyword that finds every ending. */
export const MAX_KEYWORDS = 100;
export const MAX_KEYWORD_LENGTH = 60;
/** Letters needed before `*`, so a line like `a*` can't make every message a possible claim. */
const MIN_STEM = 3;

/** Lowercase with ё read as е, so "Ёлка" and "елка" are the same word. */
export const fold = (text: string) => text.toLowerCase().replace(/ё/g, 'е');

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A keyword as a pattern: whole words, any spacing, and `*` at its end for any ending. */
function pattern(keyword: string): RegExp | null {
  const folded = fold(keyword.trim());
  if (!folded) return null;
  const stem = folded.endsWith('*');
  const words = (stem ? folded.slice(0, -1) : folded).trim();
  if (!words) return null;
  const body = escape(words).replace(/\s+/g, '\\s+') + (stem ? '[\\p{L}\\p{N}]*' : '');
  // Case-insensitive too: a letter kept in its original case because its lowercase is longer (İ) still matches.
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(${body})(?=$|[^\\p{L}\\p{N}])`, 'iu');
}

/** The first keyword a text has, with the word as it was written ("авари*" and "аварию"), or null. */
export function keywordMatch(text: string, keywords: readonly string[]): { keyword: string; word: string } | null {
  // Folded one character at a time; a letter whose lowercase is longer (İ → i̇) keeps only its first part (i), so every position
  // matches the original and the keyword still finds it.
  const folded = [...text].map(ch => fold(ch).slice(0, ch.length)).join('');
  for (const keyword of keywords) {
    const found = pattern(keyword)?.exec(folded);
    // Every position matches the original, so the written word is cut from it.
    if (found) { const start = found.index + found[0].length - found[1].length; return { keyword, word: text.slice(start, start + found[1].length).slice(0, MAX_KEYWORD_LENGTH) }; }
  }
  return null;
}

/** The keyword lines as saved: trimmed, lowercase, single spaces, no repeats; or why one can't be saved. */
export function checkedKeywords(lines: readonly string[]): { keywords: string[] } | { problem: string } {
  const keywords = [...new Set(lines.map(line => fold(line.trim()).replace(/\s+/g, ' ')).filter(Boolean))];
  if (keywords.length > MAX_KEYWORDS) return { problem: `Keep it to ${MAX_KEYWORDS} keywords.` };
  for (const keyword of keywords) {
    if (keyword.length > MAX_KEYWORD_LENGTH) return { problem: `“${keyword.slice(0, 20)}…” is longer than ${MAX_KEYWORD_LENGTH} characters.` };
    const star = keyword.indexOf('*');
    if (star >= 0 && star !== keyword.length - 1) return { problem: `In “${keyword}”, * can only come at the end.` };
    if (star >= 0) {
      const last = keyword.slice(0, -1).trim().split(' ').pop() ?? '';
      if ([...last].filter(ch => /\p{L}|\p{N}/u.test(ch)).length < MIN_STEM) return { problem: `In “${keyword}”, write at least ${MIN_STEM} letters before *.` };
    }
  }
  return { keywords };
}

/**
 * The text Claude may read (section 61): phone numbers, emails, VINs, plates and long numbers replaced, so none of them leave
 * the workspace. Names can't be found reliably and are left; the settings say so.
 */
export function maskText(text: string): string {
  return text
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, '[email]')
    .replace(/\b[A-HJ-NPR-Z0-9]{17}\b/gi, value => /\d/.test(value) && /[a-z]/i.test(value) ? '[vin]' : value)
    // An SSN (123-45-6789, 123 45 6789), never sent or kept, as everywhere in the workspace (NoSsn).
    .replace(/(?<!\d)\d{3}[ -]\d{2}[ -]\d{4}(?!\d)/g, '[ssn]')
    // A licence or ID number: one or two letters and 6 or more digits (D1234567, the California style).
    .replace(/(?<![\p{L}\p{N}])[A-Za-z]{1,2}\d{6,}(?![\p{L}\p{N}])/gu, '[id]')
    // A phone number in one of its real shapes, on one line (PHONE); dates and amounts don't have these shapes.
    .replace(PHONE, '[phone]')
    .replace(/\b\d{6,}\b/g, '[number]')
    // A plate in two parts with a dash, any capitals (ABC-1234, abc-1234), or a space, capitals (ABC 1234, 01 KG123).
    .replace(/(?<![\p{L}\p{N}])[A-Za-z0-9]{1,4}-[A-Za-z0-9]{2,7}(?![\p{L}\p{N}])/gu, value => isPlate(value) ? '[plate]' : value)
    .replace(/(?<![\p{L}\p{N}])[A-Z0-9]{1,4} [A-Z0-9]{2,7}(?![\p{L}\p{N}])/gu, value => isPlate(value) ? '[plate]' : value)
    // A plate written together, any capitals (7ABC123, KT4521, 01KG123ABC, abc1234).
    .replace(/(?<![\p{L}\p{N}])[A-Za-z0-9]{5,10}(?![\p{L}\p{N}])/gu, value => isPlate(value) ? '[plate]' : value);
}
/**
 * Latin letters and digits that look like a plate: 5 to 10 of them, at least 3 digits and 2 letters, and not an amount with its
 * unit (100kg, 200lbs). Cyrillic is never a plate here (US and Kyrgyz plates use Latin letters), so words like ДТП and 200км stay.
 */
function isPlate(value: string) {
  const compact = value.replace(/[ -]/g, '');
  if (compact.length < 5 || compact.length > 10 || /^\d+[A-Za-z]+$/.test(compact)) return false;
  return (compact.match(/\d/g) ?? []).length >= 3 && (compact.match(/[A-Za-z]/g) ?? []).length >= 2;
}
/**
 * The phone shapes drivers here write, matched directly so a number next to another ("Unit 2258 555-0142") is still found:
 * international (+7 900 123-45-67, +996 555 123 456, +1 (202) 555-0188); Russian and Kazakh with 8 (8 900 123-45-67,
 * 8 (700) 123-45-67); Kyrgyz with 0 (0555 12 34 56, 0700 123 456); without the prefix (900 123-45-67); local 123-45-67;
 * US (202 555 0188, (202) 555-0188, 1-202-555-0188, 555-0142, 867 5309). A separator is one space, dot or dash, never a line
 * break. Dates (08.12.2026, 2026-12-08) and amounts (1500 2000) have none of these shapes.
 */
const S = '[ .-]?';
const PHONE = new RegExp(`(?<![\\d+])(?:${[
  `\\+\\d{1,3}${S}\\(?\\d{2,4}\\)?(?:${S}\\d{2,4}){2,4}`,
  `8${S}\\(?\\d{3}\\)?${S}\\d{3}${S}\\d{2}${S}\\d{2}`,
  `0\\d{3}${S}\\d{2}${S}\\d{2}${S}\\d{2}`,
  `0\\d{3}${S}\\d{3}${S}\\d{3}`,
  `\\d{3}${S}\\d{3}${S}\\d{2}${S}\\d{2}`,
  `(?:1${S})?\\(?\\d{3}\\)?${S}\\d{3}${S}\\d{4}`,
  `\\d{3}-\\d{2}-\\d{2}`,
  `\\d{3}[ .-]\\d{4}`,
].join('|')})(?!\\d)`, 'g');
