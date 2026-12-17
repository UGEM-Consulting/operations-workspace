import { fitContent, maskForCoDriver, searchWords, type SendParts } from '../src/modules/it/co-driver';
import { maskNumbered } from '../src/modules/it/it-claude';
import { lookUpName, nameKey, type NameEntry } from '../src/modules/it/name-variants';
import { CO_DRIVER_MAX_CHARS, costOf, roundCost } from '../src/modules/updates/claude';

// Dec 17 fixes after the outside review of Co-driver (section 76). Every name here is fictional.
describe('Co-driver: what is sent stays within its budget and keeps the question', () => {
  const parts = (over: Partial<SendParts> = {}): SendParts => ({ head: () => ['Ticket about: Email', 'Group: a team group'], items: [], tail: ['Accounts of the person who asked: Google Active'],
    turns: [], question: ['Question: Why is the email bouncing?'], ...over });

  it('sends everything as before when it fits', () => {
    const fitted = fitContent(parts({ items: ['The person who asked (9:01 AM): it bounces'], turns: [['Earlier question 1: hi', 'Your earlier answer 1: hello']] }));
    expect(fitted).toEqual({ keptItems: 1, keptTurns: 1, text: 'Ticket about: Email\nGroup: a team group\nThe person who asked (9:01 AM): it bounces\nAccounts of the person who asked: Google Active'
      + '\n\nEarlier question 1: hi\nYour earlier answer 1: hello\n\nQuestion: Why is the email bouncing?' });
  });

  it('leaves out the oldest earlier turns first, then the oldest messages, and always keeps the question and the headers', () => {
    const long = 'x'.repeat(16_000);
    const fitted = fitContent(parts({ items: [`Old (8:00 AM): ${long}`, `Middle (8:30 AM): ${long}`, 'Newest (9:00 AM): still bouncing'],
      turns: [[`Earlier question 1: ${long}`, 'Your earlier answer 1: a'], ['Earlier question 2: b', `Your earlier answer 2: ${long}`]] }))!;
    expect(fitted.text.length).toBeLessThanOrEqual(CO_DRIVER_MAX_CHARS);
    expect(fitted).toMatchObject({ keptTurns: 0, keptItems: 2 });
    expect(fitted.text).toMatch(/^Ticket about: Email\nGroup: a team group\n\[1 earlier message left out\]\nMiddle/);
    expect(fitted.text).toContain('Newest (9:00 AM): still bouncing');
    expect(fitted.text).toContain('\n\n[2 earlier questions and their answers left out]\n\nQuestion: Why is the email bouncing?');
    expect(fitted.text.endsWith('Question: Why is the email bouncing?')).toBe(true);
    expect(fitted.text).not.toContain('Old (8:00 AM)');
  });

  it('keeps the newer turn when only the older one has to go', () => {
    const fitted = fitContent(parts({ turns: [[`Earlier question 1: ${'y'.repeat(30_000)}`, 'Your earlier answer 1: a'], ['Earlier question 2: b', 'Your earlier answer 2: c']] }))!;
    expect(fitted.keptTurns).toBe(1);
    expect(fitted.text).toContain('[1 earlier question and its answer left out]\nEarlier question 2: b\nYour earlier answer 2: c');
  });

  it('leaves out patterns’ oldest requests from the end and says how many are sent', () => {
    const fitted = fitContent({ head: kept => [`Help requests of the last 7 days, newest first (${kept}):`], items: ['Ticket 1: new', `Ticket 2: ${'z'.repeat(30_000)}`],
      oldestLast: true, itemsLeftOut: n => `[${n} older request${n === 1 ? '' : 's'} left out]`, tail: [], turns: [], question: ['Question: patterns?'] })!;
    expect(fitted.keptItems).toBe(1);
    expect(fitted.text).toBe('Help requests of the last 7 days, newest first (1):\nTicket 1: new\n[1 older request left out]\n\nQuestion: patterns?');
  });

  it('refuses rather than cut when even the question and headers don’t fit', () => {
    expect(fitContent(parts({ question: [`Question: ${'q'.repeat(100)}`] }), 50)).toBeNull();
  });
});

describe('Co-driver: names in another script or spelling are masked too', () => {
  it('folds Latin and Cyrillic spellings of a name to one key', () => {
    for (const [a, b] of [['Azamat', 'Азамат'], ['Aibek', 'Айбек'], ['Aybek', 'Айбек'], ['Nurlan', 'Нурлан'], ['Zhyldyz', 'Жылдыз'], ['Jyldyz', 'Жылдыз'], ['Chyngyz', 'Чыңгыз'],
      ['Chyngyz', 'Чингиз'], ['Ömürbek', 'Өмүрбек'], ['Umut', 'Үмүт'], ['Yulia', 'Юлия'], ['Yuliya', 'Юлия'], ['Sergey', 'Сергей'], ['Yelena', 'Елена'], ['Fyodor', 'Фёдор'],
      ['Mukhammed', 'Мухаммед'], ['Muhamed', 'Мухаммед'], ['Elmira', 'Эльмира'], ['Natalya', 'Наталья'], ['Aleksei', 'Alexey'], ['Tsoi', 'Цой'], ['Dzhamila', 'Жамила']])
      expect([a, nameKey(a)]).toEqual([a, nameKey(b)]);
    expect(nameKey('Azamat')).not.toBe(nameKey('Asel'));
  });

  it('masks a stored Latin name written in Cyrillic, lower case too, and with Russian and Kyrgyz case endings', () => {
    const masked = maskForCoDriver('азамат не может войти, напишите Азамату и Нурланом; Аселге тоже, Айбектин почта', ['Azamat Quellbrook'], ['Nurlan Vantorp', 'Asel Brindlecomb', 'Aibek Osterwick']);
    expect(masked).toBe('[the person] не может войти, напишите [the person] и [name]; [name] тоже, [name] почта');
  });

  it('masks a stored Cyrillic name written in Latin letters, and other Latin spellings', () => {
    expect(maskForCoDriver('Aybek and zhyldyz say chyngyz is locked out', [], ['Айбек Фенворт', 'Жылдыз', 'Чыңгыз'])).toBe('[name] and [name] say [name] is locked out');
  });

  it('keeps everyday words that are also names readable unless written as a name, and leaves other words alone', () => {
    const others = ['Bakyt Quillstrom', 'Vera Lindqvist', 'Will Grant'];
    expect(maskForCoDriver('бакыт сказал, что вера в систему есть; Бакыт ждёт, Вера тоже; will call', [], others)).toBe('бакыт сказал, что вера в систему есть; [name] ждёт, [name] тоже; will call');
    // A short key (ал is "he" in Kyrgyz) and an ending on a short name never mask; only Russian and Kyrgyz endings count (not -s).
    expect(maskForCoDriver('ал келди, Ali emes; Azamats', [], ['Al', 'Ali', 'Azamat'])).toBe('ал келди, [name] emes; Azamats');
    expect(maskForCoDriver('владелец позвонил', [], ['Vlad'])).toBe('владелец позвонил');
    // A mark already made is passed over (Персон is "person" by key), and a role word in Cyrillic is never a name.
    expect(maskForCoDriver('Админ console, [the person] here', [], ['Админ', 'Персон'])).toBe('Админ console, [the person] here');
  });

  it('looks a word up by key, capitalised only for an everyday word', () => {
    const names = new Map<string, NameEntry>([[nameKey('Bakyt'), { kind: 'name', common: true }], [nameKey('Nurlan'), { kind: 'the person', common: false }]]);
    expect(lookUpName('бакыт', names)).toBeNull();
    expect(lookUpName('Бакыт', names)).toEqual({ kind: 'name', common: true });
    expect(lookUpName('Бакытка', names)).toBeNull();
    expect(lookUpName('нурланга', names)).toEqual({ kind: 'the person', common: false });
  });

  it('masks declined names, feminine surnames, Latin-written and plural endings, and names in brackets; not short everyday words or English words', () => {
    const others = ['Gulnara Brindle', 'Petrova', 'Yulia', 'Timur', 'Azamat', 'Den', 'Gene', 'Jack'];
    expect(maskForCoDriver('у Гульнары нет доступа, позвоните Гульнаре; Петровой и Юлии тоже; Timurga, Azamatka jaz; Азаматтарга, Тимурдагы; [Азамат] пишет; Добрый день, Ден; general jacket', [], others))
      .toBe('у [name] нет доступа, позвоните [name]; [name] и [name] тоже; [name], [name] jaz; [name], [name]; [[name]] пишет; Добрый день, [name]; general jacket');
  });

  it('masks -ия names in their soft-sign cases, but not English words or indeclinable vowel endings', () => {
    expect(maskForCoDriver('Натальи нет, Наталье и Натальей; Дарьей, Юлией и Юлию; данные, random line early, Lane', [], ['Natalia', 'Daria', 'Yulia', 'Dani', 'Rand', 'Lina', 'Earl']))
      .toBe('[name] нет, [name] и [name]; [name], [name] и [name]; данные, random line early, Lane');
  });

  it('masks the everyday forms of a known full name, with their endings, in either script', () => {
    expect(maskForCoDriver('Лена и Серёже писали, Sasha тоже; ленин компьютер', [], ['Elena Brindle', 'Sergey Vantorp', 'Aleksandr Osterwick']))
      .toBe('[name] и [name] писали, [name] тоже; [name] компьютер'); // ленин: Lena's
    // Only for a name the workspace knows: Лена stays when no Elena is known.
    expect(maskForCoDriver('Лена писала', [], ['Sergey Vantorp'])).toBe('Лена писала');
  });

  it('numbers a Cyrillic spelling in a draft like any name and puts it back as written', () => {
    const { masked, values } = maskNumbered('Азамат позвонил, Azamat ждёт', ['Azamat Quellbrook'], []);
    // The name as stored is numbered first (the exact pass), its Cyrillic spelling next.
    expect(masked).toBe('[name 2] позвонил, [name 1] ждёт');
    expect(values.get('[name 2]')).toBe('Азамат');
  });
});

describe('Co-driver: similar tickets and real cost', () => {
  it('turns a ticket’s words into safe full-text queries, Cyrillic for Russian and Latin for English', () => {
    expect(searchWords(['Не могу войти в DAT, пишет: "seat in use" (x2)', 'DAT again; войти!'])).toEqual({ russian: 'могу | войти | пишет', english: 'dat | seat | use | again' });
    expect(searchWords(['ok 12', ''])).toEqual({ russian: '', english: '' });
    expect(searchWords(['a\'b & c | d:* (e) !f'])).toEqual({ russian: '', english: '' });
  });

  it('prices a call from the usage the API returned, at Opus 5.5’s rates, and gives null without usage', () => {
    expect(costOf({ input_tokens: 5000, output_tokens: 1000 })).toBeCloseTo(0.04, 10);
    expect(costOf({ input_tokens: 1_000_000, output_tokens: 0, cache_creation_input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(4 + 5 + 0.2, 10);
    expect(costOf({ input_tokens: 10, output_tokens: 10, cache_read_input_tokens: null })).toBeCloseTo(0.00024, 10);
    expect(costOf(undefined)).toBeNull();
    expect(costOf({ output_tokens: 10 })).toBeNull();
    expect(roundCost(0.0236)).toBe(0.024);
  });
});
