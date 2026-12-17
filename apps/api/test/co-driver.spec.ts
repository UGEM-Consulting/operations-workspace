import { answerAsText, maskForCoDriver, needsIdentityCheck, realTicketNumbers } from '../src/modules/it/co-driver';
import { readCoDriverAnswer, readCoDriverPatterns } from '../src/modules/updates/claude';

// Section 76 slice 2: what Co-driver sends is masked, and what Claude answers is checked before the chat shows it.
describe('Co-driver masking and answers', () => {
  it('masks emails, long numbers and every name it knows, the asker apart, as whole words only', () => {
    const masked = maskForCoDriver('@jordanlee Jordan wrote to jordan.lee@example.test from 555-0142 0199; Morgan and the Jordanian office called', ['Jordan Lee', 'jordanlee'], ['Morgan', 'Ellis']);
    expect(masked).not.toMatch(/Jordan\b|jordanlee|example\.test|Morgan|0142|0199/);
    expect(masked).toContain('[the person] [the person] wrote to [email]');
    expect(masked).toContain('[name] and the Jordanian office called');
  });
  it('masks group titles, any @username and hyphenated names, and everyday-word names only when written as a name', () => {
    const masked = maskForCoDriver('In Dispatch 3 group @aziz_k said Anna and Will will call; the manager asked Mark to mark it, email a@b.co', [], ['Anna-Maria Diaz', 'Will Grant', 'Mark Okafor'], ['Dispatch 3 group']);
    expect(masked).toBe('In [group] [name] said [name] and [name] will call; the manager asked [name] to mark it, email [email]');
  });
  it('leaves one-letter names alone, so ordinary words survive', () => {
    expect(maskForCoDriver('A load board seat', ['A'], [])).toBe('A load board seat');
    // A role word in an account's name ("Stage Admin") is never masked: "Admin console" stays readable (staging, Dec 16).
    expect(maskForCoDriver('Stage Admin said: check Admin console and the IT Support group', [], ['Stage Admin', 'IT Support'])).toBe('[name] Admin said: check Admin console and the IT Support group');
  });
  it('keeps only an answer in the agreed form, trimmed, and refuses an empty one', () => {
    expect(readCoDriverAnswer('not json')).toBeNull();
    expect(readCoDriverAnswer(JSON.stringify({ answer: '', causes: [], steps: [], look: [], similar: [] }))).toBeNull();
    expect(readCoDriverAnswer(JSON.stringify({ answer: 'x', causes: 'no', steps: [], look: [], similar: [] }))).toBeNull();
    const answer = readCoDriverAnswer(JSON.stringify({ answer: ' Try this. ', causes: [{ text: 'Locked', sure: 'MOST_LIKELY' }, { text: 'Odd', sure: 'MAYBE' }], steps: [' Unlock ', ''], look: [], similar: ['a', 7] }));
    expect(answer).toEqual({ answer: 'Try this.', causes: [{ text: 'Locked', sure: 'MOST_LIKELY' }], steps: ['Unlock'], look: [], similar: ['A'] });
  });
  it('adds Check who it is first above steps that unlock, reset or change a sign-in', () => {
    const base = { answer: '', causes: [], look: [], similar: [] };
    expect(needsIdentityCheck({ ...base, steps: ['RingCentral Admin › Security: Unlock.'] })).toBe(true);
    expect(needsIdentityCheck({ ...base, steps: ['Reset their 2-step verification.'] })).toBe(true);
    expect(needsIdentityCheck({ ...base, steps: ['Order a new headset.'] })).toBe(false);
  });
  it('turns an answer into the plain lines the next question sends back', () => {
    expect(answerAsText({ answer: 'Likely a lock.', causes: [{ text: 'Locked', sure: 'POSSIBLE' }], steps: ['Unlock', 'Sign in'], look: ['Admin'], similar: [] }))
      .toBe('Likely a lock.\nMight be (possible): Locked\n1. Unlock\n2. Sign in\nLook: Admin');
  });
  // Slice 4: patterns keep only the ticket numbers sent, at least 2 per pattern, at most 5 patterns.
  it('reads patterns, dropping numbers it never sent and patterns left with fewer than 2', () => {
    const read = readCoDriverPatterns(JSON.stringify({ answer: ' Two repeat. ', patterns: [
      { title: 'Locked out', sure: 'LIKELY', text: 'Same error.', tickets: [1, 2, 2, 9, 0, 1.5] },
      { title: 'One real', sure: 'POSSIBLE', text: 'x', tickets: [3, 40] },
      { title: '', sure: 'LIKELY', text: 'no title', tickets: [1, 2] },
      { title: 'Bad sure', sure: 'MAYBE', text: 'x', tickets: [1, 2] }] }), 5);
    expect(read).toEqual({ answer: 'Two repeat.', patterns: [{ title: 'Locked out', sure: 'LIKELY', text: 'Same error.', tickets: [1, 2] }] });
    expect(readCoDriverPatterns(JSON.stringify({ answer: '', patterns: [] }), 5)).toBeNull();
    expect(readCoDriverPatterns('not json', 5)).toBeNull();
  });
  it('shows the real H-numbers where a pattern names the tickets Claude was sent', () => {
    const sent = ['H-0005', 'H-0004', 'H-0003'].map(number => ({ number }));
    expect(realTicketNumbers('Ticket 1 is still open, like Ticket 3.', sent)).toBe('H-0005 is still open, like H-0003.');
    expect(realTicketNumbers('Tickets 1, 2 and 3 came together.', sent)).toBe('H-0005, H-0004 and H-0003 came together.');
    expect(realTicketNumbers('Ticket 9 and 3 tickets in 2 days.', sent)).toBe('Ticket 9 and 3 tickets in 2 days.');
  });
});
