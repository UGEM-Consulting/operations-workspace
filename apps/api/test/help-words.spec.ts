import { helpLanguage, isSignUpLink, secretIn, suggestKind, mentionRules } from '../src/modules/updates/help-words';
import { addBusinessHours, businessDaysPassed } from '../src/modules/updates/help-hours';

// Section 69: the help bot's fixed word rules, in English, Russian and Kyrgyz, with no Claude.
describe('help request words', () => {
  it('suggests what a request is about, a product named before general sign-in words', () => {
    expect(suggestKind('Cannot log in to DAT')).toBe('LOAD_BOARD');
    expect(suggestKind('моя почта не открывается')).toBe('EMAIL');
    expect(suggestKind('RingCentral не работает')).toBe('RINGCENTRAL');
    expect(suggestKind('принтер не печатает')).toBe('DEVICE');
    expect(suggestKind('забыл пароль')).toBe('SIGN_IN');
    expect(suggestKind('сыр сөз унуттум')).toBe('SIGN_IN');
    expect(suggestKind('the data looks wrong')).toBeNull();
    expect(suggestKind('hello')).toBeNull();
  });
  it('knows the language a request was written in', () => {
    expect(helpLanguage('email is down')).toBe('en');
    expect(helpLanguage('почта не работает')).toBe('ru');
    expect(helpLanguage('почта иштебей жатат')).toBe('ky');
    expect(helpLanguage('кирүү мүмкүн эмес')).toBe('ky');
  });
  it('treats a staff sign-up link, or its secret alone, as a password, and no other link', () => {
    const secret = 'a1'.repeat(32);
    for (const text of [`https://workspace.example.test/sign-up#${secret}`, `here: ${secret}`, `workspace.example.test/sign-up#${secret.slice(0, 40)}`]) { expect(isSignUpLink(text)).toBe(true); expect(secretIn(text)).toBe('PASSWORD'); }
    for (const text of [`https://workspace.example.test/apply#${secret}`, 'the sign-up page is https://workspace.example.test/sign-up', 'how do I sign-up #3 for DAT?', 'a'.repeat(63)]) expect(isSignUpLink(text)).toBe(false);
  });
  it('deletes only a clear password, hides a possible code, and leaves error codes alone', () => {
    expect(secretIn('my password is Hunter22!')).toBe('PASSWORD');
    expect(secretIn('пароль: Qwerty123')).toBe('PASSWORD');
    expect(secretIn('SSN 123-45-6789')).toBe('PASSWORD');
    expect(secretIn('I forgot my password')).toBeNull();
    expect(secretIn('the code was 482913')).toBe('CODE');
    expect(secretIn('код 4829')).toBe('CODE');
    expect(secretIn('error code 0x80070005 when it opens')).toBeNull();
    expect(secretIn('код ошибки 1234')).toBeNull();
    expect(secretIn('call me at 2025550101')).toBeNull();
  });
});
describe('IT hours', () => {
  it('counts only Monday to Friday, 8 AM to 6 PM Eastern, skipping federal holidays', () => {
    // Friday Dec 11, 2026, 5 PM Eastern (22:00 UTC) plus 4 hours: 1 hour Friday, 3 Monday from 8 AM, so Monday 11 AM Eastern.
    expect(addBusinessHours(new Date('2026-12-11T22:00:00Z'), 4).toISOString()).toBe('2026-12-14T16:00:00.000Z');
    // Asked on Christmas (a Friday): counted from Monday Dec 28, 8 AM.
    expect(addBusinessHours(new Date('2026-12-25T15:00:00Z'), 1).toISOString()).toBe('2026-12-28T14:00:00.000Z');
  });
  it('tells when 3 business days have passed', () => {
    expect(businessDaysPassed(new Date('2026-12-10T15:00:00Z'), 3, new Date('2026-12-14T15:00:00Z'))).toBe(false);
    expect(businessDaysPassed(new Date('2026-12-10T15:00:00Z'), 3, new Date('2026-12-15T15:00:00Z'))).toBe(true);
  });
});

describe('mentionRules (section 69)', () => {
  it.each([
    ['@it_person thanks!', 'NOTHING'], ['спасибо, понял', 'NOTHING'], ['рахмат', 'NOTHING'], ['@it_person', 'NOTHING'],
    ['@it_person DAT is not working', 'NEEDS_HELP'], ['почта не открывается', 'NEEDS_HELP'], ['телефон иштебей жатат', 'NEEDS_HELP'], ['I can’t log in', 'NEEDS_HELP'],
    ['@it_person can you add a seat for Sam', 'REQUEST'], ['нужно добавить email', 'REQUEST'],
    ['@it_person about tomorrow', null],
  ])('%s → %s', (text, verdict) => expect(mentionRules(text)).toBe(verdict));
});

describe('review cases (section 69)', () => {
  it('never takes emails, usernames or error codes for a password', () => {
    expect(secretIn('/it please reset the password for jsmith@ugem.com')).toBeNull();
    expect(secretIn('password reset for john_smith please')).toBeNull();
    expect(secretIn('password change fails with error 0x80070005')).toBeNull();
    expect(secretIn('password reset gives error AADSTS50126')).toBeNull();
    expect(secretIn('my password is Summer2024!')).toBe('PASSWORD');
    expect(secretIn('пароль 483920')).toBe('PASSWORD');
  });
  it('matches urgent and request phrases as whole words', () => {
    expect(mentionRules('@it_person the applicant list is ready')).toBeNull();
    expect(mentionRules('@it_person this download is big')).toBeNull();
    expect(mentionRules('@it_person a terror movie')).toBeNull();
    expect(mentionRules('@it_person errors everywhere')).toBe('NEEDS_HELP');
    expect(mentionRules('@it_person my laptop crashed')).toBe('NEEDS_HELP');
    expect(mentionRules('@it_person my address changed')).toBe('REQUEST');
  });
  it('checks every place a word appears for the kind', () => {
    expect(suggestKind('update my DAT login')).toBe('LOAD_BOARD');
  });
});

describe('second review cases (section 69)', () => {
  it('looks only next to the password word, and finds a mouse', () => {
    expect(secretIn('Forgot my password, call me at ext 4521')).toBeNull();
    expect(secretIn('the password for DAT is Abc12345')).toBe('PASSWORD');
    expect(suggestKind('мышка не работает')).toBe('DEVICE');
    expect(suggestKind('сломалась мышь')).toBe('DEVICE');
  });
});

describe('third review cases (section 69)', () => {
  it('counts digits only straight after the password word, and reads thank-yous', () => {
    expect(secretIn('my password doesn’t work for 4521')).toBeNull();
    expect(secretIn('password: 483920')).toBe('PASSWORD');
    expect(secretIn('my new password is 483920')).toBe('PASSWORD');
    expect(mentionRules('thanks @it_person, works now')).toBe('NOTHING');
    expect(mentionRules('спасибо, всё заработало')).toBe('NOTHING');
    expect(mentionRules('@it_person not working again')).toBe('NEEDS_HELP');
  });
  it('starts off-hours requests at 8:00 exactly', () => {
    // Saturday 2026-12-12 10:03 Eastern: the next opening is Monday 8:00, so one hour later is 9:00.
    expect(addBusinessHours(new Date('2026-12-12T15:03:00Z'), 1).toISOString()).toBe('2026-12-14T14:00:00.000Z');
    expect(addBusinessHours(new Date('2026-12-12T15:03:00Z'), 0).toISOString()).toBe('2026-12-14T13:00:00.000Z');
  });
});

describe('fourth review cases (section 69)', () => {
  it('checks every password word, and counts hours across 6 PM from 8:00 exactly', () => {
    expect(secretIn('Password reset didn’t work. My new password: Xy7!pq9')).toBe('PASSWORD');
    // Friday 2026-12-11 17:10 Eastern, 4 hours: 50 minutes Friday, then Monday 8:00 + 3h10 = 11:10.
    expect(addBusinessHours(new Date('2026-12-11T22:10:00Z'), 4).toISOString()).toBe('2026-12-14T16:10:00.000Z');
    // Across the clocks going back (Sunday 2026-11-01): Friday 17:00 EDT + 2h = Monday 9:00 EST.
    expect(addBusinessHours(new Date('2026-10-30T21:00:00Z'), 2).toISOString()).toBe('2026-11-02T14:00:00.000Z');
  });
});
