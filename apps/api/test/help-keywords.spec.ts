import { readHelpKeywordAnswer } from '../src/modules/updates/claude';
import { checkedProblemWords, keywordRules, NOTICE_WORDS, possibleAlertText, problemWord } from '../src/modules/updates/help-keywords';
import { possibleReport } from '../src/modules/reports/it-report';

// Section 74: IT keywords in group messages. Fictional words only.
describe('IT problem words', () => {
  it('reads straight and curly apostrophes as the same letter, with section 60’s rules', () => {
    const words = ['can’t log in', 'не работает', 'ошибк*'];
    expect(problemWord("I can't log in since Monday", words)).toEqual({ keyword: "can't log in", word: "can't log in" });
    expect(problemWord('Почта НЕ РАБОТАЕТ с утра', words)?.word).toBe('НЕ РАБОТАЕТ');
    expect(problemWord('выдаёт ошибку при входе', words)?.word).toBe('ошибку');
    // Whole words only: no problem word, nothing read.
    expect(problemWord('posted the Dallas load on DAT, rate con sent to your email', words)).toBeNull();
    expect(problemWord('the network works fine', ['not working'])).toBeNull();
  });
  it('decides without Claude more strictly than for messages to IT', () => {
    expect(keywordRules('Outlook не работает с утра')).toBe('NEEDS_HELP');
    expect(keywordRules('can you add the new printer please')).toBe('REQUEST');
    expect(keywordRules('can you resend the rate con please')).toBeNull();
    expect(keywordRules('the rate con has the wrong pickup')).toBeNull();
  });
  it('checks the list as claims keywords are checked', () => {
    expect(checkedProblemWords(['Can’t log in', "can't log in", ' не работает '])).toEqual({ keywords: ["can't log in", 'не работает'] });
    expect(checkedProblemWords(['a*'])).toEqual({ problem: expect.stringContaining('at least 3 letters') });
  });
  it('accepts Claude’s answer only in the agreed form', () => {
    expect(readHelpKeywordAnswer(JSON.stringify({ verdict: 'IT', sure: 'HIGH', kind: 'LOAD_BOARD', broken: true, summary: '  A DAT seat   isn’t working ' })))
      .toEqual({ verdict: 'IT', sure: 'HIGH', kind: 'LOAD_BOARD', broken: true, summary: 'A DAT seat isn’t working' });
    // NOT carries no kind; a made-up kind is dropped; anything else is refused.
    expect(readHelpKeywordAnswer(JSON.stringify({ verdict: 'NOT', sure: 'HIGH', kind: 'EMAIL', broken: false, summary: 'Rate con paperwork' }))?.kind).toBeNull();
    expect(readHelpKeywordAnswer(JSON.stringify({ verdict: 'IT', sure: 'HIGH', kind: 'TRUCK', broken: false, summary: 'x' }))?.kind).toBeNull();
    expect(readHelpKeywordAnswer(JSON.stringify({ verdict: 'MAYBE', sure: 'HIGH', kind: 'NONE', broken: false, summary: 'x' }))).toBeNull();
    expect(readHelpKeywordAnswer('not json')).toBeNull();
  });
  it('tells each group in English and Russian, naming the AI service and passwords, and alerts IT with a count only', () => {
    expect(NOTICE_WORDS.map(words => words.language)).toEqual(['en', 'ru']);
    expect(NOTICE_WORDS[0].text).toContain('an AI service outside the company');
    expect(NOTICE_WORDS[0].text).toContain('Never post passwords');
    expect(NOTICE_WORDS[1].text).toContain('сервис ИИ вне компании');
    expect(possibleAlertText(2, 'https://example.test/it/tasks?view=help')).toBe('🔎 2 possible requests for IT are waiting (from group messages). Open them to create a request or mark them not IT’s.\n\nhttps://example.test/it/tasks?view=help');
  });
  it('counts what IT decided in the period, and the median from the message to the decision in IT’s hours', () => {
    // Monday Dec 7, 2026, 9:00 and 11:00 Eastern (14:00 and 16:00 UTC).
    const at = (hour: number) => new Date(Date.UTC(2026, 11, 7, hour));
    const range = { from: '2026-12-01', to: '2026-12-31', start: new Date(Date.UTC(2026, 11, 1, 5)), end: new Date(Date.UTC(2027, 0, 1, 5)) };
    const report = possibleReport([
      { outcome: 'CREATED', messageAt: at(14), decidedAt: at(15) },
      { outcome: 'NOT_IT', messageAt: at(14), decidedAt: at(17) },
      { outcome: 'FORGOTTEN', messageAt: at(14), decidedAt: at(17) },
      { outcome: 'IGNORED', messageAt: at(14), decidedAt: at(14) },
      { outcome: 'CREATED', messageAt: new Date(Date.UTC(2026, 10, 2, 15)), decidedAt: new Date(Date.UTC(2026, 10, 2, 16)) },
    ], range);
    expect(report).toEqual({ created: 1, added: 0, notIt: 1, forgotten: 1, ignored: 1, medianDecisionHours: 2 });
  });
});
