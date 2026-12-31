/**
 * The masking corpus (review-log.md, built check 1): one fixture of fictional text holding every pattern the rules promise to mask
 * before Claude reads anything, and everyday words that must reach Claude as written. masking-corpus.spec.ts runs it through every
 * masking function. A new pattern found in review is added here, not to a rule.
 *
 * Fictional only: example.test emails, 555-01xx numbers, invented surnames that aren't English or Russian words.
 */

/** What a case holds: the review log's privacy-masking findings, one kind each. */
export type Pattern =
  | 'email' | 'phone' | 'long-number' | 'code' | 'vin'
  | 'ext' | 'username' | 'group-title' | 'group-title-one-word'
  | 'name-latin' | 'name-latin-lower' | 'name-cyrillic' | 'name-russian-case' | 'name-kyrgyz-case' | 'name-iya-stem' | 'name-vowel-ending'
  | 'name-in-brackets' | 'name-three-letter' | 'name-common-word'
  | 'own-name' | 'own-number' | 'own-email'
  | 'plate' | 'claim-party' | 'claim-number';

/** Names the workspace knows (staff, dispatchers, drivers, applicants, other names, people who asked IT), as knownNames gives them. */
export const KNOWN_PEOPLE = [
  'Azamat Ozubekov', 'Gulnara Temirkulova', 'Nuriya Sabyrkanova', 'Darya Kenzhebaeva', 'Aidai Duishokeeva', 'Dani Usenkulova',
  'Eli Tashbolotov', 'Will Brenzaro', 'Max Abylkasov', 'Sam Kubatbekov', 'Don Abdyrov', 'Ray Toktogulov', 'Art Usenaliev', 'Guy Mamatkulov', 'Van Sydykov', 'May Sultanbekova', 'Lina Zhumabekova', 'ozubek_az',
  // A driver (AIC-1): first and last names come as separate values.
  'Ruslan', 'Kadyrov',
  // A driver typed on a load recovery (section 98), a word at a time.
  'Baktygul', 'Omurzakova',
];
/** Telegram group titles and team names. */
export const KNOWN_GROUPS = ['Dispatch Bishkek 3', 'Ordovan'];
/** The person a question, ticket or checklist is about: their names, and their own numbers and emails (ownValues). */
export const PERSON = { names: ['Kanykei Myrzabaeva'], own: ['kanykei.m@example.test', '555-0187', '214'] };
/** On a claim: its parties (also known names there) and its own load, policy and insurer-claim numbers, however short. */
export const CLAIM = { party: ['Tolgonai Bekboeva'], numbers: ['LD-4471', '77'] };

export interface SecretCase { id: string; pattern: Pattern; text: string; secrets: string[] }
/** Each secret must be gone from the masked text (compared case-insensitively). */
export const SECRET_CASES: SecretCase[] = [
  { id: 'email', pattern: 'email', text: 'Write to aibek.sooronbaev@example.test today', secrets: ['aibek.sooronbaev@example.test', 'sooronbaev'] },
  { id: 'phone', pattern: 'phone', text: 'Call 555-0142 or +1 (555) 0199 after lunch', secrets: ['0142', '0199'] },
  { id: 'long-number', pattern: 'long-number', text: 'Load 884213 is late again', secrets: ['884213'] },
  { id: 'code', pattern: 'code', text: 'Badge ID KG7731 stopped working', secrets: ['KG7731'] },
  { id: 'vin', pattern: 'vin', text: 'VIN 1FUJGLDR7CLBP8834 on the trailer', secrets: ['1FUJGLDR7CLBP8834'] },
  { id: 'ext', pattern: 'ext', text: 'Put the call through to ext. 318 please', secrets: ['318'] },
  { id: 'ext-long-word', pattern: 'ext', text: 'Her extension #42 rings twice', secrets: ['42'] },
  { id: 'username-known', pattern: 'username', text: '@ozubek_az asked again about the seat', secrets: ['ozubek_az'] },
  { id: 'username-unknown', pattern: 'username', text: 'Forwarded from @tolkun_77: the screen is black', secrets: ['tolkun_77'] },
  { id: 'group-title', pattern: 'group-title', text: 'Someone posted in dispatch bishkek 3 this morning', secrets: ['bishkek'] },
  { id: 'group-title-one-word', pattern: 'group-title-one-word', text: 'They wrote it in Ordovan yesterday', secrets: ['Ordovan'] },
  { id: 'name-latin', pattern: 'name-latin', text: 'Azamat Ozubekov said the laptop is broken', secrets: ['Azamat', 'Ozubekov'] },
  { id: 'name-driver', pattern: 'name-latin', text: 'driver Ruslan Kadyrov needs a new SIM', secrets: ['Ruslan', 'Kadyrov'] },
  { id: 'name-typed-driver', pattern: 'name-latin', text: 'Baktygul Omurzakova took the load in truck stop 401', secrets: ['Baktygul', 'Omurzakova'] },
  { id: 'name-driver-cyrillic', pattern: 'name-russian-case', text: 'Водителю Руслану Кадырову нужна сим-карта, позвони Руслану', secrets: ['Руслану', 'Кадырову'] },
  { id: 'name-latin-lower', pattern: 'name-latin-lower', text: 'azamat and gulnara both lost access', secrets: ['azamat', 'gulnara'] },
  { id: 'name-latin-kyrgyz-case', pattern: 'name-kyrgyz-case', text: 'Send it to Azamatka and azamatdan', secrets: ['Azamatka', 'azamatdan'] },
  { id: 'name-cyrillic', pattern: 'name-cyrillic', text: 'Азамат и Гульнара не могут войти', secrets: ['Азамат', 'Гульнара'] },
  { id: 'name-russian-case', pattern: 'name-russian-case', text: 'Передай Азамату и Гульнаре, спроси у Озубекова и Темиркуловой', secrets: ['Азамату', 'Гульнаре', 'Озубекова', 'Темиркуловой'] },
  { id: 'name-russian-case-2', pattern: 'name-russian-case', text: 'Говорил с Азаматом, письмо от Гульнары', secrets: ['Азаматом', 'Гульнары'] },
  { id: 'name-kyrgyz-case', pattern: 'name-kyrgyz-case', text: 'Азаматка айт, Гульнаранын ноутбугу, Азаматтарга жаз', secrets: ['Азаматка', 'Гульнаранын', 'Азаматтарга'] },
  { id: 'name-iya-stem', pattern: 'name-iya-stem', text: 'У Нурии нет доступа, позвони Нурие или Дарье, напиши Дарьей', secrets: ['Нурии', 'Нурие', 'Дарье', 'Дарьей'] },
  { id: 'name-iya-exact', pattern: 'name-iya-stem', text: 'Нурия и Дарья ждут', secrets: ['Нурия', 'Дарья'] },
  { id: 'name-vowel-ending', pattern: 'name-vowel-ending', text: 'Айдай написала, Айдайга ответь, Дани тоже', secrets: ['Айдай', 'Дани'] },
  { id: 'name-in-brackets', pattern: 'name-in-brackets', text: 'Ask (Azamat) or [Гульнара] or {Ozubekov}', secrets: ['Azamat', 'Гульнара', 'Ozubekov'] },
  { id: 'name-three-letter', pattern: 'name-three-letter', text: 'Eli called twice; Эли тоже', secrets: ['Eli', 'Эли'] },
  { id: 'name-common-word', pattern: 'name-common-word', text: 'Will called about the headset', secrets: ['Will'] },
  { id: 'name-common-three-letter', pattern: 'name-common-word', text: 'Max called about the seat', secrets: ['Max'] },
  { id: 'name-short-mid-sentence', pattern: 'name-common-word', text: 'I asked Sam, then Don, and Макс said no', secrets: ['Sam', 'Don', 'Макс'] },
  { id: 'name-short-cyrillic-case', pattern: 'name-common-word', text: 'Передай Максу, у Макса ноутбук, с Максом, Максга жаз', secrets: ['Максу', 'Макса', 'Максом', 'Максга'] },
  { id: 'name-short-possessive', pattern: 'name-common-word', text: "Max's seat and Sam’s headset", secrets: ['Max', 'Sam'] },
  { id: 'name-may', pattern: 'name-common-word', text: 'May called from the yard', secrets: ['May'] },
  { id: 'own-name', pattern: 'own-name', text: 'Kanykei Myrzabaeva asked; Каныкей и Мырзабаевой нужен пароль', secrets: ['Kanykei', 'Myrzabaeva', 'Каныкей', 'Мырзабаевой'] },
  { id: 'own-number-short', pattern: 'own-number', text: 'Her line 214 rings in the office', secrets: ['214'] },
  { id: 'own-number', pattern: 'own-number', text: 'Her cell is 555-0187', secrets: ['0187'] },
  { id: 'own-email', pattern: 'own-email', text: 'Reset KANYKEI.M@example.test first', secrets: ['kanykei.m'] },
  { id: 'plate', pattern: 'plate', text: 'The other car, plate ABC 123, drove off', secrets: ['ABC 123'] },
  { id: 'plate-state', pattern: 'plate', text: 'It had TX 7KR 2210 on the back', secrets: ['7KR 2210'] },
  { id: 'plate-russian', pattern: 'plate', text: 'госномер 01KG 123ABC, номер AB 12', secrets: ['01KG', '123ABC', 'AB 12'] },
  { id: 'plate-russian-bare', pattern: 'plate', text: 'номер 01KG 123ABC у неё', secrets: ['01KG', '123ABC'] },
  { id: 'plate-spaced', pattern: 'plate', text: 'Their plate 01 KG 123 ABC was dirty', secrets: ['01 KG', '123 ABC'] },
  { id: 'claim-party', pattern: 'claim-party', text: 'Tolgonai Bekboeva was the witness', secrets: ['Tolgonai', 'Bekboeva'] },
  { id: 'claim-number', pattern: 'claim-number', text: 'Load LD-4471, policy 77', secrets: ['4471', '77'] },
];

export interface KeepCase { id: string; text: string; keep: string[]; claimsOnly?: boolean }
/** Each word must reach Claude as written (case-sensitive), with the known names above loaded. */
export const KEEP_CASES: KeepCase[] = [
  { id: 'common-lower', text: 'it will work if you mark it done; max 3 seats', keep: ['will', 'mark', 'max'] },
  { id: 'english-starts-like-a-name', text: 'the line went dead, a random early general reset of the jacket list', keep: ['line', 'random', 'early', 'general', 'jacket'] },
  { id: 'sentence-start', text: 'Line 3 is down. Linen order too.', keep: ['Line', 'Linen'] },
  { id: 'short-words-lower', text: "Don't worry, Don’t panic: the van, the art and a guy. May I? Can you? max 2", keep: ["Don't", 'Don’t', 'van', 'art', 'guy', 'May', 'Can', 'max'] },
  { id: 'short-words', text: 'The IT group: May I do it? A load board seat', keep: ['The', 'May', 'A', 'load board seat'] },
  { id: 'role-words', text: 'Check Admin console and the IT Support group, then Safety', keep: ['Admin console', 'IT Support', 'Safety'] },
  { id: 'russian-everyday', text: 'День прошёл, данные пропали, вера в завтра, ноутбук сломался', keep: ['День', 'данные', 'вера', 'завтра', 'ноутбук'] },
  { id: 'russian-short-words', text: 'Сам сделаю, не надо. Сама перезагрузила. Рай, а не работа', keep: ['Сам', 'Сама', 'Рай'] },
  { id: 'kyrgyz-everyday', text: 'ал келди, жакшы', keep: ['ал', 'келди', 'жакшы'] },
  { id: 'safe-numbers', text: '2 pallets on I-80 at 10:30 on 08.12.2026, 100kg', keep: ['2 pallets', 'I-80', '10:30', '08.12.2026', '100kg'] },
  { id: 'claim-labels', text: 'See R-0011 and C-0010', keep: ['R-0011', 'C-0010'], claimsOnly: true },
];
