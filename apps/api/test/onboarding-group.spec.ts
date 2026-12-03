import type { EntityManager } from 'typeorm';
import { onboardingMessage, onboardingUpdates } from '../src/modules/updates/onboarding-group';

// Section 49: the onboarding and offboarding group's messages, from fictional rows (no database).
type Row = Record<string, unknown>;
const member = (id: string, extra: Row = {}): Row => ({ id, name: `Person ${id}`, position: 'DISPATCHER', supportType: 'SUPPORT', status: 'ACTIVE', leftAt: null, jobTitle: null, mc: 'Northwind Freight', team: 'Red team',
  helps: null, helpsTeam: null, lastDay: null, noticeBy: null, leftBy: null, approvedBy: null, setup: null, seats: null, removal: null, ...extra });
const db = (members: Row[], applications: Row[] = []) => ({ query: async (sql: string) => (sql.includes('FROM dispatcher_applications') ? applications : members) as never }) as unknown as Pick<EntityManager, 'query'>;

describe('onboarding and offboarding group messages', () => {
  it('words each update with its details, never contact details', async () => {
    const approved = await onboardingUpdates(db([member('a', { jobTitle: 'Senior dispatcher', approvedBy: 'Avery Quinn' })]), 'ONB_APPROVED', ['a']);
    expect(approved[0]).toMatchObject({ icon: '✅', what: 'Approved', details: 'Senior dispatcher at Northwind Freight (Red team) · by Avery Quinn' });
    const updater = await onboardingUpdates(db([member('b', { position: 'SUPPORT', supportType: 'UPDATER', team: null, helpsTeam: 'Red team', approvedBy: 'Avery Quinn' })]), 'ONB_APPROVED', ['b']);
    expect(updater[0]!.details).toBe('Updater for the Red team, Northwind Freight · by Avery Quinn');
    const support = await onboardingUpdates(db([member('c', { position: 'SUPPORT', team: null, helps: 'Riley Santos' })]), 'ONB_LAST_DAY', ['c']);
    expect(support[0]).toMatchObject({ icon: '📅', what: 'Last day today', details: 'Support for Riley Santos, Northwind Freight · IT removes their access today' });
    const setup = await onboardingUpdates(db([member('d', { setup: { email: true, number: true }, seats: [{ provider: 'DAT', account: 'Northwind DAT', placeholder: false }, { provider: 'TRUCKSTOP', account: 'Truckstop account not recorded', placeholder: true }] })]), 'ONB_SETUP_DONE', ['d']);
    expect(setup[0]!.details).toBe('Northwind Freight (Red team) · Google Workspace email, RingCentral number, DAT (Northwind DAT), Truckstop');
    const leaving = await onboardingUpdates(db([member('e', { lastDay: '2026-12-11', noticeBy: 'Avery Quinn' })]), 'ONB_LEAVING', ['e']);
    expect(leaving[0]).toMatchObject({ what: 'Leaving', details: 'Dispatcher at Northwind Freight (Red team) · last day Fri, Dec 11 · by Avery Quinn' });
    const left = await onboardingUpdates(db([member('f', { status: 'LEFT', leftAt: '2026-11-02 12:00:00+00', leftBy: 'Avery Quinn' })]), 'ONB_LEAVING', ['f']);
    expect(left[0]).toMatchObject({ what: 'Left', details: 'Dispatcher at Northwind Freight (Red team) · last day Mon, Nov 2 · by Avery Quinn' });
    const removal = { emailDone: 'ARCHIVED', ringCentralOff: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'], numberOutcome: null,
      profile: { displayName: 'x', companyEmail: 'person@example.test', ringCentralNumber: '+12025550101', mcName: 'Northwind Freight', teamName: null, setUpAt: null, seats: [{ provider: 'DAT' }, { provider: 'DAT' }] } };
    const removed = await onboardingUpdates(db([member('g', { removal })]), 'ONB_REMOVED', ['g']);
    expect(removed[0]!.details).toBe('Northwind Freight · Google Workspace email archived, RingCentral user turned off, 2 DAT seats ended');
    expect(removed[0]!.details).not.toMatch(/example\.test|555/);
    const handed = await onboardingUpdates(db([member('h', { removal: { ...removal, profile: { ...removal.profile, seats: [], shared: { uses: [], usedBy: [{ kind: 'EMAIL', value: 'x', users: [] }], handOverToId: 'z', handOverTo: 'Jamie Cole' } } } })]), 'ONB_REMOVED', ['h']);
    expect(handed[0]!.details).toBe('Northwind Freight · Google Workspace email kept for Jamie Cole, RingCentral user turned off');
    const review = await onboardingUpdates(db([], [{ id: 'r', name: 'Jordan Miles', position: 'DISPATCHER', supportType: 'SUPPORT', manager: 'Avery Quinn' }]), 'ONB_REVIEW', ['r']);
    expect(review[0]).toMatchObject({ icon: '📝', name: 'Jordan Miles', details: 'Dispatcher · their manager Avery Quinn', path: '/onboarding/applications/r' });
  });

  it('escapes names, gives a button per person two to a row, and one Open dispatchers button past six people', async () => {
    const odd = await onboardingMessage(db([member('a', { name: 'Ann <b>&' })]), [{ kind: 'ONB_LAST_DAY', referenceId: 'a' }], 'https://w.example.test');
    expect(odd.text).toContain('<b>Ann &lt;b&gt;&amp;</b>');
    const ids = ['1', '2', '3', '4', '5', '6', '7'];
    const many = await onboardingMessage(db(ids.map(id => member(id))), ids.map(id => ({ kind: 'ONB_LAST_DAY', referenceId: id })), 'https://w.example.test');
    expect(many.keyboard.map(row => row.map(button => button.text))).toEqual([['Person 1', 'Person 2'], ['Person 3', 'Person 4'], ['Person 5', 'Person 6'], ['Open dispatchers']]);
    const three = await onboardingMessage(db(['1', '2', '3'].map(id => member(id))), ['1', '2', '3'].map(id => ({ kind: 'ONB_LAST_DAY', referenceId: id })), 'https://w.example.test');
    expect(three.keyboard.map(row => row.length)).toEqual([2, 1]);
    const nobody = await onboardingMessage(db([]), [{ kind: 'ONB_REMOVED', referenceId: 'x' }], 'https://w.example.test');
    expect(nobody).toEqual({ text: '<b>Onboarding and offboarding</b>\n\nAccess removed for 1 person.', html: true, keyboard: [[{ text: 'Open dispatchers', url: 'https://w.example.test/dispatch/dispatchers' }]] });
  });
});
