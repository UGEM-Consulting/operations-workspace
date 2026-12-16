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

/** Folded one character at a time; a letter whose lowercase is longer (İ → i̇) keeps only its first part (i), so positions match the original. Keywords and messages use the same fold. */
export const foldEach = (text: string) => [...text].map(ch => fold(ch).slice(0, ch.length)).join('');
/** A keyword as compared: folded, with an i followed by a combining dot (how one with İ was saved before foldEach) read as i. */
export const keywordKey = (keyword: string) => foldEach(keyword.trim()).replace(/i\u0307/g, 'i');

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A keyword as a pattern: whole words, any spacing, and `*` at its end for any ending. */
function pattern(keyword: string): RegExp | null {
  const folded = keywordKey(keyword);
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
  const folded = foldEach(text);
  for (const keyword of keywords) {
    const found = pattern(keyword)?.exec(folded);
    // Every position matches the original, so the written word is cut from it.
    if (found) { const start = found.index + found[0].length - found[1].length; return { keyword, word: text.slice(start, start + found[1].length).slice(0, MAX_KEYWORD_LENGTH) }; }
  }
  return null;
}

/** The keyword lines as saved: trimmed, lowercase, single spaces, no repeats; or why one can't be saved. */
export function checkedKeywords(lines: readonly string[]): { keywords: string[] } | { problem: string } {
  const keywords = [...new Set(lines.map(line => foldEach(line.trim()).replace(/\s+/g, ' ')).filter(Boolean))];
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
 * The text Claude may read (section 61). Reversed after four reviews (the user agreed 2026-12-09): instead of recognising each
 * kind of personal number (and missing some), every number is masked except a few safe shapes, which is all Claude needs to tell
 * a claim from chatter:
 * - emails become [email];
 * - a run of digits with 4 or more of them, with any spaces, dots, dashes, brackets or + between (phones, SSNs, load and truck
 *   numbers, amounts), becomes [number];
 * - a word mixing letters and digits becomes [code] (plates, VINs, licence and ID numbers), unless it is a short amount with
 *   its unit (100kg, 200км, 3паллеты: at most 3 digits, then only letters);
 * - kept as written: numbers of 1 to 3 digits (2 pallets, I-80, 10 минут), dates (08.12.2026, 08/12, 2026-12-08) and times (10:30).
 * Runs never cross a line break. Names can't be found reliably and are left; the settings say so. MASK_CASES in the tests is the
 * table every change here must pass. `mark` names each masked value (section 68's drafts number them: [number 1]); left out, the kind alone.
 */
export type MaskKind = 'email' | 'code' | 'number' | 'name' | 'the person' | 'group';
export function maskText(text: string, mark: (kind: MaskKind, value: string) => string = kind => `[${kind}]`): string {
  const kept: string[] = [];
  // A kept date or time waits behind a private-use mark (never typed by people), then comes back as written.
  const keep = (value: string) => `${kept.push(value) - 1}`;
  return text
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, value => mark('email', value))
    // Dates and times are set aside first, so the number rule below leaves them as written; a range of two (8/12-8/15) too.
    .replace(/(?<![\p{L}\p{N}.:/-])((?:\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}(?:[./](?:\d{4}|\d{2}))?|\d{1,2}:\d{2}))(\s*[-–—]\s*)((?:\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}(?:[./](?:\d{4}|\d{2}))?|\d{1,2}:\d{2}))(?![\p{L}\p{N}]|[.:/-]\d)/gu,
      (value, from: string, _dash: string, to: string) => isDateOrTime(from) && isDateOrTime(to) ? keep(value) : value)
    .replace(/(?<![\p{L}\p{N}.:/-])(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}(?:[./](?:\d{4}|\d{2}))?|\d{1,2}:\d{2})(?![\p{L}\p{N}]|[.:/-]\d)/gu,
      value => isDateOrTime(value) ? keep(value) : value)
    // A word mixing letters and digits (plates, VINs, licence and ID numbers), except a short amount with its unit.
    .replace(/[\p{L}\p{N}]*(?:\p{L}\p{N}|\p{N}\p{L})[\p{L}\p{N}]*/gu, value => /^\d{1,3}\p{L}+$/u.test(value) ? value : mark('code', value))
    // A run of digits with 4 or more of them, on one line.
    // Separators: any kind of space (never a line break), dots, commas, underscores, slashes and every kind of dash; digits of any script.
    .replace(/\+?\(?\p{Nd}(?:[\p{Nd}()]|[\p{Zs}\t.,_/\p{Pd}](?=\(?\p{Nd}))*\)?/gu, value => (value.match(/\p{Nd}/gu) ?? []).length >= 4 ? mark('number', value) : value)
    .replace(/(\d+)/gu, (_match, at: string) => kept[Number(at)]);
}
/** A real date or time: day 1–31 and month 1–12 either way round, or hours 0–23 and minutes 0–59. */
function isDateOrTime(value: string) {
  if (value.includes(':')) { const [h, m] = value.split(':').map(Number); return h <= 23 && m <= 59; }
  const parts = value.split(/[./-]/).map(Number);
  if (value.length === 10 && value[4] === '-') return parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1 && parts[2] <= 31;
  const [a, b] = parts;
  return a >= 1 && b >= 1 && ((a <= 31 && b <= 12) || (a <= 12 && b <= 31));
}
