import { maskNumbered, namesBack, planRows, putBack } from '../src/modules/it/it-claude';
import { readMorningPlan } from '../src/modules/updates/claude';
import { maskText } from '../src/modules/updates/keywords';

// Section 76 slice 5 (section 68 parts 1 and 2): what the morning plan and the drafts send, and how their answers are read.
describe('Morning plan and drafts', () => {
  const needs = {
    tasks: [
      { kind: 'REMOVAL', id: 'r1', name: 'Taylor Brooks', status: 'IN_PROGRESS', dueDay: '2026-12-14', overdue: true, overdueDays: 2 },
      { kind: 'SETUP', id: 's1', name: 'Alex Kim', status: 'PENDING', dueDay: '2026-12-16', overdue: false, overdueDays: null },
      { kind: 'HELP', id: 'h1', name: 'Taylor Brooks', status: 'BLOCKED', dueDay: null, overdue: false, overdueDays: null },
    ],
    messages: [{ outbox: 'GROUPS', failed: 1, stuck: 0 }, { outbox: 'STAFF', failed: 0, stuck: 0 }],
    possible: { count: 2, urgent: 1, overdue: 0 }, followUps: [], planOn: true,
  } as never;

  it('sends Needs you in its own order with people as Person 1, 2… (the same person the same number) and puts the names back after', () => {
    const rows = planRows(needs, { locks: [{ id: 'u1', name: 'Casey Morgan', until: new Date('2026-12-16T15:42:00Z') }] }, new Map([['r1', ['RingCentral', 'Shared passwords']]]));
    expect(rows.map(row => row.key)).toEqual(['r1', 'possible', 'lock-u1', 's1', 'h1', 'out-GROUPS']);
    expect(rows.map(row => row.line)).toEqual([
      'Removal · Person 1 · 2 days overdue · steps left: RingCentral, Shared passwords',
      'Possible requests from group messages · 2 to decide · 1 urgent',
      expect.stringMatching(/^Locked out after wrong codes · Person 2 · lock ends 10:42\sAM$/),
      'Setup · Person 3 · due today',
      'Help request · Person 1 · blocked',
      'Messages not delivered · Telegram groups · 1 failed in the last 7 days']);
    for (const name of ['Taylor', 'Brooks', 'Casey', 'Alex', 'Kim']) expect(rows.map(row => row.line).join('\n')).not.toContain(name);
    expect(namesBack('Person 2 first, then Person 1 and Person 9.', rows)).toBe('Casey Morgan first, then Taylor Brooks and Person 9.');
  });

  it('reads a plan only when every row is there exactly once, with a reason', () => {
    expect(readMorningPlan(JSON.stringify({ order: [{ row: 2, reason: ' Overdue  first. ' }, { row: 1, reason: 'Then this.' }] }), 2)).toEqual({ order: [{ row: 2, reason: 'Overdue first.' }, { row: 1, reason: 'Then this.' }] });
    for (const bad of [{ order: [{ row: 1, reason: 'Only one.' }] }, { order: [{ row: 1, reason: 'A' }, { row: 1, reason: 'B' }] }, { order: [{ row: 1, reason: 'A' }, { row: 3, reason: 'B' }] },
      { order: [{ row: 1, reason: 'A' }, { row: 2, reason: ' ' }] }, { order: [{ row: 1.5, reason: 'A' }, { row: 2, reason: 'B' }] }, { plan: [] }])
      expect(readMorningPlan(JSON.stringify(bad), 2)).toBeNull();
    expect(readMorningPlan('not json', 2)).toBeNull();
  });

  it('numbers every masked value, the same value the same mark, and puts each back', () => {
    const { masked, values } = maskNumbered('Call Odalys at 469 555 0142, then odalys@example.test; ODALYS again at 469 555 0142, case AB12C3', ['Odalys'], []);
    expect(masked).toBe('Call [name 1] at [number 1], then [email 1]; [name 1] again at [number 1], case [code 1]');
    expect(putBack('Called [name 1] at [number 1] about [code 1]; [number 2] stays.', values)).toBe('Called Odalys at 469 555 0142 about AB12C3; [number 2] stays.');
    // The person's own number as a whole, a short extension after "ext", and a name that is also a word: a mark is never masked again.
    const second = maskNumbered('Number said 555-0142 is hers, ext 214, case 48213', ['Number'], [], { names: ['Ysolde'], own: ['555-0142'] });
    expect(second.masked).toBe('[name 1] said [number 1] is hers, ext [number 2], case [number 3]');
    expect(putBack('[name 1]: [number 1], ext [number 2], case [number 3]', second.values)).toBe('Number: 555-0142, ext 214, case 48213');
    // A name made of digits ("11", as a Telegram name can be) never matches inside a held mark, however many marks there are.
    const codes = Array.from({ length: 12 }, (_, i) => `x${i}y`);
    const third = maskNumbered(`${codes.join(' ')} 11 said`, ['11'], []);
    expect(third.masked).toBe(`${codes.map((_, i) => `[code ${i + 1}]`).join(' ')} [name 1] said`);
    expect(third.values.get('[code 12]')).toBe('x11y');
    // Everywhere else masking is unchanged: the kind alone.
    expect(maskText('Call 469 555 0142 or odalys@example.test')).toBe('Call [number] or [email]');
  });
});
