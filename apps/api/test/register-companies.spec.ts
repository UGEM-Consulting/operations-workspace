import { companiesOf, companyNamed, MAIN, type CompanySources } from '../src/modules/register-says/register-companies';

// Section 99, slice 5: which company an email or number of the Accounts register belongs to.
const NUMBER = '2025550157', ASPEN = { id: 'aspen', name: 'Aspen' }, BIRCH = { id: 'birch', name: 'Birch' };
const held = (over: object = {}) => ({ memberId: 'm1', closed: false, mcId: 'aspen', name: null, email: null, number: NUMBER, ...over });
const sources = (over: Partial<CompanySources> = {}): CompanySources => ({ held: [], mcs: new Map([['aspen', 'Aspen'], ['birch', 'Birch']]), openAt: new Map(), domains: new Map([['birch.example.test', BIRCH]]), ownEmails: new Map(), mainDomain: 'main.example.test', inRingCentral: () => [], ...over });
const holder = (over: object = {}) => ({ memberId: 'm1', status: 'ACTIVE', sources: ['RECORD'], ...over });
const number = (...holders: ReturnType<typeof holder>[]) => ({ kind: 'NUMBER' as const, value: '(202) 555-0157', holders, users: [] as { memberId: string }[] });
const keys = (...args: Parameters<typeof companiesOf>) => companiesOf(...args).map(company => company.key);

describe('The company of an account on the register', () => {
  const there = { sources: ['OTHER_COMPANY'] }, everything = { held: [held()], ownEmails: new Map([['m1', ['kim@birch.example.test']]]), inRingCentral: () => [{ id: 'cedar', name: 'Cedar' }] };
  it('goes by the account at that company, then the email’s domain, then RingCentral', () => {
    expect(keys(number(holder(there)), sources(everything))).toEqual(['aspen']);
    expect(keys(number(holder()), sources(everything))).toEqual(['birch']);
    expect(keys(number(holder()), sources({ ...everything, ownEmails: new Map([['m1', ['kim@main.example.test']]]) }))).toEqual(['cedar']);
    expect(keys(number(holder()), sources())).toEqual([]);
  });
  it('an email goes by its own domain, and one at no known domain isn’t known', () => {
    const email = (value: string) => ({ kind: 'EMAIL' as const, value, holders: [holder()], users: [] });
    expect(['Kim@Main.example.test', 'kim@birch.example.test', 'kim@other.example.test', 'kim@notmain.example.test'].map(value => keys(email(value), sources()))).toEqual([['main'], ['birch'], [], []]);
  });
  it('an open account at a company comes before a closed one, and who works here before who left', () => {
    const both = [held({ closed: true, mcId: 'birch' }), held()];
    expect(keys(number(holder(there)), sources({ held: both }))).toEqual(['aspen']);
    expect(keys(number(holder({ ...there, status: 'LEFT' })), sources({ held: both.slice(0, 1) }))).toEqual(['birch']);
    const two = [held({ memberId: 'gone', mcId: 'birch' }), held()], gone = holder({ ...there, memberId: 'gone', status: 'LEFT' });
    expect(keys(number(gone, holder(there)), sources({ held: two }))).toEqual(['aspen']);
    // Two who left had it at two companies: it is under each.
    expect(keys(number(gone, holder({ ...there, status: 'LEFT' })), sources({ held: two })).sort()).toEqual(['aspen', 'birch']);
  });
  it('a number two RingCentral accounts have is under both, and one only used here goes by who uses it', () => {
    expect(keys(number(), sources({ inRingCentral: () => [ASPEN, BIRCH] }))).toEqual(['aspen', 'birch']);
    expect(keys({ ...number(), users: [{ memberId: 'm1' }] }, sources(everything))).toEqual(['birch']);
  });
  it('one name is one company, chosen or typed', () => {
    const { mcs } = sources();
    expect(companyNamed(mcs, 'aspen', null)).toEqual({ key: 'aspen', name: 'Aspen' }); expect(companyNamed(mcs, null, ' aspen ')).toEqual({ key: 'aspen', name: 'Aspen' });
    expect(companyNamed(mcs, null, 'Harbor Line')).toEqual({ key: 'other:harbor line', name: 'Harbor Line' }); expect(companyNamed(mcs, null, 'ugem consulting')).toEqual(MAIN);
    expect(companyNamed(mcs, null, ' ')).toBeNull();
    // Also when the MC list has the main company, by its RingCentral or its domain.
    const main = { id: 'ugem', name: 'UGEM Consulting' }, email = { kind: 'EMAIL' as const, value: 'kim@ugem.example.test', holders: [holder()], users: [] };
    expect(keys(number(), sources({ inRingCentral: () => [main] }))).toEqual(['main']); expect(keys(email, sources({ domains: new Map([['ugem.example.test', main]]) }))).toEqual(['main']);
  });
});
