/**
 * Names written in another script or spelling (Dec 17, 2026, after the outside review of Co-driver): requests come in Russian and
 * Kyrgyz, but names are mostly stored in Latin letters, so "Азамат" must be masked when the workspace knows "Azamat", and the
 * other way round. Each name and each word of the text becomes a spelling key (nameKey): Cyrillic is read Russian-style (with
 * Kyrgyz ң, ө, ү and a few neighbouring letters), and both scripts' common spellings fold together (Aibek, Aybek, Айбек;
 * Yulia, Yuliya, Юлия; Zhyldyz, Jyldyz, Жылдыз; Mukhammed, Muhamed, Мухаммед). A word whose key equals a known name's is
 * masked; a Cyrillic word that is a known name with a short case ending (Азамату, Аселге, Нурланом) too. Over-masking is
 * the safe side: a word that only looks like a name is hidden, never a name left.
 */

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ц', ч: 'ч', ш: 'ш', щ: 'ш', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'iu', я: 'ia',
  // Kyrgyz, and the Kazakh, Uzbek and Ukrainian letters names often carry.
  ң: 'n', ө: 'o', ү: 'u', ә: 'a', ғ: 'g', қ: 'k', һ: 'h', ұ: 'u', і: 'i', ї: 'i', є: 'e', ў: 'u', ґ: 'g',
};
/** Latin spellings folded, in order: sounds written with two letters first (ч, ш and ц stay as single marks so later rules can't split them). */
const LATIN: [RegExp, string][] = [
  [/shch|sch|sh/g, 'ш'], [/ch/g, 'ч'], [/dzh|dj|zh/g, 'j'], [/kh/g, 'h'], [/ts|tz/g, 'ц'], [/ph/g, 'f'],
  [/ck|c|q/g, 'k'], [/x/g, 'ks'], [/w/g, 'v'],
  // Ye and yo read as е and ё (Yelena, Елена; Fyodor, Фёдор); ng as ң or нг (Chyngyz, Чыңгыз, Чингиз).
  [/ye|yo/g, 'e'], [/ng/g, 'n'], [/y/g, 'i'],
];

const keys = new Map<string, string>();
/** The spelling key of one word: lower case, Cyrillic read as Latin, common spellings folded, doubled letters as one. */
export function nameKey(word: string): string {
  const known = keys.get(word);
  if (known !== undefined) return known;
  let key = [...word.toLowerCase()].map(ch => CYRILLIC[ch] ?? ch).join('')
    .replace(/ş/g, 'sh').replace(/ç/g, 'ch').replace(/ğ/g, 'g').replace(/ı/g, 'i')
    .normalize('NFD').replace(/\p{M}/gu, '');
  for (const [pattern, to] of LATIN) key = key.replace(pattern, to);
  key = key.replace(/[^\p{L}\p{N}]/gu, '').replace(/(.)\1+/gu, '$1');
  if (keys.size > 50_000) keys.clear();
  keys.set(word, key);
  return key;
}
export const isCyrillic = (word: string) => /\p{Script=Cyrillic}/u.test(word);

/**
 * Cyrillic everyday words that are also names (Вера is faith, Бакыт happiness, Алма apple): a name with one of these keys is masked
 * across scripts only when written capitalised, as COMMON_WORDS does for English.
 */
// Kept short on purpose: only words that come up in everyday chat. A name that is a rarer word (Жылдыз, star; Канат, wing) is masked
// whatever its case, since a lower-case name is common in Telegram.
export const CYRILLIC_COMMON = ['вера', 'надежда', 'любовь', 'роза', 'лилия', 'слава', 'мира', 'мир', 'лев', 'май', 'мая', 'нур', 'ай', 'ал', 'ата',
  'бакыт', 'алма', 'гүл', 'гул', 'бек', 'жан', 'айым'];

/** A known name, ready to look a word up in: what it is masked as, and whether it is an everyday word (capitalised only, no endings). */
export interface NameEntry { kind: 'the person' | 'name'; common: boolean }
/** Keys of 3 letters or more only: a 2-letter key (Al, Ли) would take Kyrgyz "ал" (he) and many short words. */
export const NAME_KEY_MIN = 3;
/** A case ending counts on a Cyrillic word only after a name key of 4 or more, and is at most 3 letters (Азамату, Азаматтын, Аселге). */
const ENDING_BASE_MIN = 4, ENDING_MAX = 3;

/** The known name a word of the text is, by its spelling key; null when it is none. */
export function lookUpName(word: string, names: Map<string, NameEntry>): NameEntry | null {
  const key = nameKey(word);
  if (key.length < NAME_KEY_MIN) return null;
  const capitalised = word.charAt(0) !== word.charAt(0).toLowerCase();
  const exact = names.get(key);
  if (exact && (!exact.common || capitalised)) return exact;
  if (!isCyrillic(word)) return null;
  for (let cut = 1; cut <= ENDING_MAX && key.length - cut >= ENDING_BASE_MIN; cut++) {
    const base = names.get(key.slice(0, -cut));
    if (base && !base.common) return base;
  }
  return null;
}
