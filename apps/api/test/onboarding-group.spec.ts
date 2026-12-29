import type { EntityManager } from 'typeorm';
import { onboardingMessage, onboardingUpdates, type GroupMessage, type OnboardingUpdate } from '../src/modules/updates/onboarding-group';
import type { OnboardingKind } from '../src/modules/updates/groups';

// Section 49: the onboarding and offboarding group's messages, from fictional rows (no database).
type Row = Record<string, unknown>;
const member = (id: string, extra: Row = {}): Row => ({ id, name: `Person ${id}`, position: 'DISPATCHER', supportType: 'SUPPORT', status: 'ACTIVE', leftAt: null, jobTitle: null, mc: 'Northwind Freight', team: 'Red team',
  helps: null, helpsTeam: null, lastDay: null, noticeBy: null, leftBy: null, approvedBy: null, setup: null, seats: null, removal: null, ...extra });
const db = (members: Row[], applications: Row[] = []) => ({ query: async (sql: string) => (sql.includes('FROM dispatcher_applications') ? applications : members) as never }) as unknown as Pick<EntityManager, 'query'>;
const one = async (rows: Row[], kind: OnboardingKind, id: string, applications: Row[] = []) => (await onboardingUpdates(db(rows, applications), kind, [id]))[0] as OnboardingUpdate;
const send = async (rows: Row[], items: [OnboardingKind, string][], applications: Row[] = []) => await onboardingMessage(db(rows, applications), items.map(([kind, referenceId]) => ({ kind, referenceId })), 'https://w.example.test') as GroupMessage;
const removal = { emailDone: 'ARCHIVED', ringCentralOff: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'], numberOutcome: null,
  profile: { displayName: 'x', companyEmail: 'person@example.test', ringCentralNumber: '+12025550101', mcName: 'Northwind Freight', teamName: null, setUpAt: null, seats: [{ provider: 'DAT' }, { provider: 'DAT' }] } };

describe('onboarding and offboarding group messages', () => {
  it('words each update with its details, never contact details', async () => {
    expect(await one([member('a', { jobTitle: 'Senior dispatcher', approvedBy: 'Avery Quinn' })], 'ONB_APPROVED', 'a')).toMatchObject({ icon: '✅', what: 'Approved', details: 'Senior dispatcher at Northwind Freight (Red team) · by Avery Quinn' });
    expect((await one([member('b', { position: 'SUPPORT', supportType: 'UPDATER', team: null, helpsTeam: 'Red team', approvedBy: 'Avery Quinn' })], 'ONB_APPROVED', 'b')).details).toBe('Updater for the Red team, Northwind Freight · by Avery Quinn');
    expect(await one([member('c', { position: 'SUPPORT', team: null, helps: 'Riley Santos' })], 'ONB_LAST_DAY', 'c')).toMatchObject({ icon: '📅', what: 'Last day today', details: 'Support for Riley Santos, Northwind Freight · IT removes their access today' });
    const seats = [{ provider: 'DAT', account: 'Northwind DAT', placeholder: false }, { provider: 'TRUCKSTOP', account: 'Truckstop account not recorded', placeholder: true }];
    expect((await one([member('d', { setup: { email: true, number: true }, seats })], 'ONB_SETUP_DONE', 'd')).details).toBe('Northwind Freight (Red team) · Google Workspace email, RingCentral number, DAT (Northwind DAT), Truckstop');
    expect(await one([member('e', { lastDay: '2026-12-11', noticeBy: 'Avery Quinn' })], 'ONB_LEAVING', 'e')).toMatchObject({ what: 'Leaving', details: 'Dispatcher at Northwind Freight (Red team) · last day Fri, Dec 11 · by Avery Quinn' });
    expect(await one([member('f', { status: 'LEFT', leftAt: '2026-11-02 12:00:00+00', leftBy: 'Avery Quinn' })], 'ONB_LEAVING', 'f')).toMatchObject({ what: 'Left', details: 'Dispatcher at Northwind Freight (Red team) · last day Mon, Nov 2 · by Avery Quinn' });
    const removed = await one([member('g', { removal })], 'ONB_REMOVED', 'g');
    expect(removed.details).toBe('Northwind Freight · Google Workspace email archived, RingCentral user turned off, 2 DAT seats ended');
    expect(removed.details).not.toMatch(/example\.test|555/);
    const handed = { ...removal, profile: { ...removal.profile, seats: [], shared: { uses: [], usedBy: [{ kind: 'EMAIL', value: removal.profile.companyEmail, users: [] }], handOverToId: 'z', handOverTo: 'Jamie Cole' } } };
    expect((await one([member('h', { removal: handed })], 'ONB_REMOVED', 'h')).details).toBe('Northwind Freight · Google Workspace email kept for Jamie Cole, RingCentral user turned off');
    // Section 95: the main number is handed over only when it is the one shared, however it was typed.
    const number = (value: string) => ({ ...removal, profile: { ...removal.profile, seats: [], shared: { uses: [], usedBy: [{ kind: 'RINGCENTRAL', value, users: [] }], handOverToId: 'z', handOverTo: 'Jamie Cole' } } });
    expect((await one([member('i', { removal: number('(202) 555-0101') })], 'ONB_REMOVED', 'i')).details).toBe('Northwind Freight · Google Workspace email archived, RingCentral number handed over to Jamie Cole');
    expect((await one([member('j', { removal: number('(202) 555-0102') })], 'ONB_REMOVED', 'j')).details).toBe('Northwind Freight · Google Workspace email archived, RingCentral user turned off');
    expect(await one([], 'ONB_REVIEW', 'r', [{ id: 'r', name: 'Jordan Miles', position: 'DISPATCHER', supportType: 'SUPPORT', manager: 'Avery Quinn' }])).toMatchObject({ icon: '📝', name: 'Jordan Miles', details: 'Dispatcher · their manager Avery Quinn', path: '/onboarding/applications/r' });
  });

  it('says only that the email step is done when IT recorded nothing, and leaves out a leaving no longer true', async () => {
    const unrecorded = { ...removal, emailDone: null, profile: { ...removal.profile, seats: [] } };
    expect((await one([member('a', { removal: unrecorded })], 'ONB_REMOVED', 'a')).details).toBe('Northwind Freight · Google Workspace email step done, RingCentral user turned off');
    // A notice cancelled, or a leaving undone, before the message went.
    expect(await onboardingUpdates(db([member('b')]), 'ONB_LEAVING', ['b'])).toEqual([false]);
    expect(await onboardingMessage(db([member('b')]), [{ kind: 'ONB_LEAVING', referenceId: 'b' }], 'https://w.example.test')).toBeNull();
    // Left out, not counted, beside an update that is still true.
    const mixed = await send([member('b'), member('c')], [['ONB_LEAVING', 'b'], ['ONB_LAST_DAY', 'c']]);
    expect(mixed.text).not.toMatch(/Person b|leaving/i);
  });

  it('leaves out an empty details line', async () => {
    const message = await send([member('a', { mc: null, team: null })], [['ONB_SETUP_DONE', 'a']]);
    expect(message.text).toBe('<b>Onboarding and offboarding</b>\n\n💻 IT setup done: <b>Person a</b>');
  });

  it('escapes names, gives a button per person shown two to a row, and one button to the right list for the rest', async () => {
    expect((await send([member('a', { name: 'Ann <b>&' })], [['ONB_LAST_DAY', 'a']])).text).toContain('<b>Ann &lt;b&gt;&amp;</b>');
    const ids = ['1', '2', '3', '4', '5', '6', '7'];
    const many = await send(ids.map(id => member(id)), ids.map(id => ['ONB_LAST_DAY', id]));
    expect(many.keyboard.map(row => row.map(button => button.text))).toEqual([['Person 1', 'Person 2'], ['Person 3', 'Person 4'], ['Person 5', 'Person 6'], ['Open dispatchers']]);
    expect((await send(['1', '2', '3'].map(id => member(id)), ['1', '2', '3'].map(id => ['ONB_LAST_DAY', id]))).keyboard.map(row => row.length)).toEqual([2, 1]);
    expect(await send([], [['ONB_REMOVED', 'x']])).toEqual({ text: '<b>Onboarding and offboarding</b>\n\nAccess removed for 1 person.', html: true, keyboard: [[{ text: 'Open dispatchers', url: 'https://w.example.test/dispatch/dispatchers' }]] });
    // Updates cut to fit get no button of their own; when they're all applications, the button opens Applications.
    const long = 'x'.repeat(1500);
    const apps = ['1', '2', '3'].map(id => ({ id, name: `Applicant ${id}`, position: 'DISPATCHER', supportType: 'SUPPORT', manager: long }));
    const cut = await send([], apps.map(app => ['ONB_REVIEW', app.id]), apps);
    expect(cut.text).toContain('And 1 more update in the workspace.');
    expect(cut.text).not.toContain('Applicant 3');
    expect(cut.keyboard.map(row => row.map(button => button.text))).toEqual([['Applicant 1', 'Applicant 2'], ['Open applications']]);
    expect(cut.keyboard[1][0].url).toBe('https://w.example.test/onboarding/applications');
  });
});
