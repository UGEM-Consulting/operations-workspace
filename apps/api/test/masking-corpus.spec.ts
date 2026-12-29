import { Marks, maskPlates } from '../src/modules/insurance/claims-co-driver';
import { escapeRegExp, maskForCoDriver, maskStepText, ownValues } from '../src/modules/it/co-driver';
import { maskNumbered } from '../src/modules/it/it-claude';
import { maskText } from '../src/modules/updates/keywords';
import { CLAIM, KEEP_CASES, KNOWN_GROUPS, KNOWN_PEOPLE, type Pattern, PERSON, SECRET_CASES } from './masking-corpus';

/**
 * The masking corpus (review-log.md, built check 1). Every masking function gets every case of the patterns it promises to mask
 * (AGENTS.md's Scope and the area docs say which); a secret that survives fails, and so does an everyday word that is masked.
 * A pattern a function doesn't promise is listed as such, per function, and not run.
 */

const BASE: Pattern[] = ['email', 'phone', 'long-number', 'code', 'vin'];
const NAMES: Pattern[] = ['username', 'group-title', 'group-title-one-word', 'name-latin', 'name-latin-lower', 'name-cyrillic', 'name-russian-case',
  'name-kyrgyz-case', 'name-iya-stem', 'name-vowel-ending', 'name-in-brackets', 'name-three-letter', 'name-common-word'];
const OWN: Pattern[] = ['own-name', 'ext', 'own-number', 'own-email'];
const own = ownValues(PERSON.own.find(value => /^\d{3}$/.test(value))!, [{ phone: PERSON.own.find(value => /-/.test(value)), email: PERSON.own.find(value => value.includes('@')) }]);

/** doesNotPromise: what the use leaves to its rules (a narrowed promise must change both lists, so it shows in review). */
interface Masker { name: string; uses: string; promises: Pattern[]; doesNotPromise: Pattern[]; claims?: boolean; mask: (text: string) => string }
const MASKERS: Masker[] = [
  { name: 'maskText', uses: 'claim keywords, claim translations, IT sorting, IT keywords in groups (section 61: no names, the settings say so)',
    promises: BASE, doesNotPromise: [...NAMES, ...OWN, 'plate', 'claim-party', 'claim-number'], mask: text => maskText(text) },
  { name: 'maskForCoDriver', uses: 'Co-driver for IT: questions, earlier turns, help tickets, guides, similar tickets',
    promises: [...BASE, ...NAMES, 'own-name', 'ext'], doesNotPromise: ['own-number', 'own-email', 'plate', 'claim-party', 'claim-number'], mask: text => maskForCoDriver(text, PERSON.names, KNOWN_PEOPLE, KNOWN_GROUPS) },
  { name: 'maskStepText', uses: 'Co-driver on a setup or removal step (slice 4)',
    promises: [...BASE, ...NAMES, ...OWN], doesNotPromise: ['plate', 'claim-party', 'claim-number'], mask: text => maskStepText(text, own, PERSON.names, KNOWN_PEOPLE, KNOWN_GROUPS) },
  { name: 'maskNumbered', uses: 'Draft the note or a message to the vendor (section 68, slice 5)',
    promises: [...BASE, ...NAMES, ...OWN], doesNotPromise: ['plate', 'claim-party', 'claim-number'], mask: text => maskNumbered(text, KNOWN_PEOPLE, KNOWN_GROUPS, { names: PERSON.names, own }).masked },
  { name: 'maskPlates', uses: 'the claims pass for plates, before Marks runs maskForCoDriver', promises: ['plate'], doesNotPromise: [...BASE, ...NAMES, ...OWN, 'claim-party', 'claim-number'], mask: text => maskPlates(text, kind => `[${kind}]`) },
  { name: 'Marks.mask', uses: 'Co-driver for claims (section 80): reports, claims, earlier turns, questions', claims: true,
    promises: [...BASE, ...NAMES, 'ext', 'plate', 'claim-party', 'claim-number'], doesNotPromise: OWN.filter(pattern => pattern !== 'ext'),
    mask: text => new Marks([...KNOWN_PEOPLE, ...CLAIM.party], KNOWN_GROUPS, CLAIM.party, CLAIM.numbers).mask(text) },
];

/**
 * Known gaps: the ratchet (like docs/workflow/style-baseline.json). `function:case` → why it is open. A case listed here must still
 * leak (or still be masked, for a keep case): when a fix closes it, this test fails until the line is removed, so the list only
 * shrinks. Each is an open row in docs/workflow/review-log.md. Never add a line to make a new change pass.
 */
const MAY_GAP = 'May (a name, the month and "May I") is never masked, nor Can and the other short function words: only SHORT_NAMES in co-driver.ts are';
const LINE_GAP = 'A capitalised English word that is a known name plus a case ending (Line, Linen for Lina) is masked: over-masking, so the sentence reaches Claude less readable';
const PLATE_GAP = 'A plate written in four spaced groups (plate 01 KG 123 ABC) is not masked: a later group must hold a digit';
const BARE_GAP = 'After the bare word номер a later group is at most 4 characters, so 01KG 123ABC loses only 01KG (maskText keeps 123ABC as an amount); widening it masks words such as груза in номер груза 447655';
const KNOWN_GAPS: Record<string, string> = { ...Object.fromEntries(['maskForCoDriver', 'maskStepText', 'maskNumbered', 'Marks.mask'].flatMap(name => [
  [`${name}:name-may`, MAY_GAP],
  [`${name}:keep:sentence-start`, LINE_GAP],
])), ...Object.fromEntries(['maskPlates', 'Marks.mask'].flatMap(name => [[`${name}:plate-spaced`, PLATE_GAP], [`${name}:plate-russian-bare`, BARE_GAP]])) };

const leaks = (masked: string, secrets: string[]) => secrets.filter(secret => masked.toLowerCase().includes(secret.toLowerCase()));

describe('Masking corpus', () => {
  it('counts their accounts at other companies as their own values: a bare extension there is masked too', () => {
    const values = ownValues('301', [{ companyAccounts: [{ company: 'Harbor Line', ringCentralNumber: '+15555550101', ringCentralExtension: '204' }] }]);
    expect(values).toEqual(['+15555550101', '301', '204']);
    expect(maskStepText('204 at the other company is off, SMS still on', values, [], [], [])).not.toContain('204');
  });
  for (const masker of MASKERS) {
    describe(`${masker.name} (${masker.uses})`, () => {
      const promised = SECRET_CASES.filter(item => masker.promises.includes(item.pattern));
      for (const item of promised) {
        const gap = KNOWN_GAPS[`${masker.name}:${item.id}`];
        it(`${gap ? 'known gap: ' : ''}masks ${item.id}`, () => {
          const masked = masker.mask(item.text);
          if (gap) expect({ masked, leaked: leaks(masked, item.secrets).length > 0 }).toEqual({ masked, leaked: true });
          else expect({ masked, leaked: leaks(masked, item.secrets) }).toEqual({ masked, leaked: [] });
        });
      }
      const notPromised = [...new Set(SECRET_CASES.map(item => item.pattern))].filter(pattern => !masker.promises.includes(pattern));
      it(`does not promise: ${notPromised.join(', ') || '(nothing)'}`, () => expect([...notPromised].sort()).toEqual([...masker.doesNotPromise].sort()));
      for (const item of KEEP_CASES.filter(keep => !keep.claimsOnly || masker.claims)) {
        const gap = KNOWN_GAPS[`${masker.name}:keep:${item.id}`];
        it(`${gap ? 'known gap: ' : ''}keeps ${item.id} as written`, () => {
          const masked = masker.mask(item.text);
          // Whole words only: Line must not count as kept because Linen is.
          const lost = item.keep.filter(word => !new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, 'u').test(masked));
          if (gap) expect({ masked, lostSome: lost.length > 0 }).toEqual({ masked, lostSome: true });
          else expect({ masked, lost }).toEqual({ masked, lost: [] });
        });
      }
    });
  }

  it('lists only real gaps: every KNOWN_GAPS key names a function and a case in the corpus', () => {
    const cases = new Set([...SECRET_CASES.map(item => item.id), ...KEEP_CASES.map(item => `keep:${item.id}`)]);
    const stray = Object.keys(KNOWN_GAPS).filter(key => { const [name, ...rest] = key.split(':'); return !MASKERS.some(masker => masker.name === name) || !cases.has(rest.join(':')); });
    expect(stray).toEqual([]);
  });
  it('holds every pattern at least once, and fictional data only', () => {
    const patterns: Pattern[] = [...BASE, ...NAMES, ...OWN, 'plate', 'claim-party', 'claim-number'];
    expect(patterns.filter(pattern => !SECRET_CASES.some(item => item.pattern === pattern))).toEqual([]);
    const text = [...SECRET_CASES, ...KEEP_CASES].map(item => item.text).join('\n') + PERSON.own.join(' ');
    expect(text.match(/[\w.+-]+@[\w.-]+/g)?.filter(email => !email.endsWith('@example.test'))).toEqual([]);
    expect(text.match(/555[-\s)]*0\d{3}/g)?.filter(phone => !/01\d\d$/.test(phone)) ?? []).toEqual([]);
  });
});
