import { type Amounts, amountsOf, type AmountsInput, COMPANY, FIRST, OWNER, type Terms } from '../src/modules/load-recovery/calculation';

// The examples of the rules sheet, "The amounts" (section 98), and its rules at their edges. All for $5,000 and 1,000 miles, the first driver stopped at 500, unless said.
const $ = (dollars: number) => Math.round(dollars * 100);
const driver = (id: string, pay: number, over: Partial<Terms> = {}): Terms => ({ id, carrier: false, stopped: false, miles: null, payCents: $(pay), emptyCents: 0, keepsPercent: null, ...over });
const cost = (kind: string, amount: number, who: string = FIRST) => ({ id: `${kind} ${who}`, kind, amountCents: $(amount), who });
const work = (over: Partial<AmountsInput> = {}): Amounts => {
 const answer = amountsOf({ priceCents: $(5000), wholeMiles: 1000, firstMiles: 500, drivers: [], costs: [], choices: [], brokerCents: 0, rest: 'DRIVEN', ...over })!;
 expect(answer.outCents).toBe(answer.inCents);
 return answer;
};
const gets = (answer: Amounts, id: string = FIRST) => answer.people.find(one => one.id === id)!.getsCents / 100;
const JO = driver('jo', 3000, { emptyCents: $(400) }), BILLS = [cost('PARKING', 60), cost('TOW', 600, COMPANY)];

describe('The examples of the rules sheet', () => {
 it('1. Jo agreed $3,000 and 80 empty miles, parking, and a tow the company pays', () => {
  const answer = work({ drivers: [JO], costs: BILLS });
  expect([gets(answer), gets(answer, 'jo'), answer.companyPaysCents, answer.companyGetsCents, answer.billsCents, answer.outCents]).toEqual([1540, 3400, $(600), 0, $(660), $(5600)]);
 });
 it('2. the same, and the broker agreed to $500', () => {
  const answer = work({ drivers: [JO], costs: BILLS, brokerCents: $(500) });
  expect([gets(answer), gets(answer, 'jo'), answer.companyPaysCents, answer.outCents]).toEqual([2040, 3400, $(600), $(6100)]);
  expect(answer.people[0]).toMatchObject({ payCents: $(2500), costsCents: $(960), brokerCents: $(500) }); expect(answer.broker).toEqual({ addedCents: $(500), coversCents: $(500), leftCents: 0 });
 });
 it('3. the same, with Jo’s extra pay moved to the company, so $40 is left', () => {
  const moved = { about: 'EXTRA' as const, driverId: 'jo', who: COMPANY }, before = work({ drivers: [JO], costs: BILLS, brokerCents: $(500), choices: [moved] });
  // Until someone is chosen for it, the $40 is nobody's.
  expect([before.broker.coversCents, before.broker.leftCents, before.undecidedCents, before.companyGetsCents]).toEqual([$(460), $(40), $(40), 0]);
  const answer = work({ drivers: [JO], costs: BILLS, brokerCents: $(500), choices: [moved, { about: 'BROKER_LEFT', driverId: null, who: COMPANY }] });
  expect([gets(answer), gets(answer, 'jo'), answer.companyPaysCents, answer.companyGetsCents, answer.undecidedCents]).toEqual([2500, 3400, $(1100), $(40), 0]);
 });
 it('4. Jo stopped after 200 miles and pays a repair; Drew drove the last 300', () => {
  const answer = work({ drivers: [driver('jo', 1200, { stopped: true, miles: 200 }), driver('drew', 1500)], costs: [cost('REPAIR', 300, 'jo')] });
  expect([gets(answer), gets(answer, 'jo'), gets(answer, 'drew'), answer.companyPaysCents]).toEqual([2300, 900, 1500, 0]);
 });
 it('5. the company keeps 35% of the $4,000 Jo agreed', () => {
  const answer = work({ drivers: [driver('jo', 4000, { keepsPercent: 35 })] });
  expect([gets(answer), gets(answer, 'jo'), answer.companyGetsCents, answer.companyKeepsCents]).toEqual([1000, 2600, $(1400), $(1400)]);
 });
 it('6. the same, but Jo stopped after 200 miles', () => {
  const answer = work({ drivers: [driver('jo', 1600, { stopped: true, miles: 200, keepsPercent: 35 }), driver('drew', 1500)] });
  expect([gets(answer), gets(answer, 'jo'), gets(answer, 'drew'), answer.companyGetsCents]).toEqual([1900, 1040, 1500, $(560)]);
 });
 it('7. the broker found a carrier for $1,600', () => {
  const answer = work({ drivers: [driver('granite', 1600, { carrier: true })] });
  expect([gets(answer), answer.carriersCents, answer.companyPaysCents, answer.companyGetsCents, answer.people.length]).toEqual([3400, $(1600), 0, 0, 1]);
 });
 it('8. nobody took over, and the broker takes only $1,000 off', () => {
  const answer = work({ rest: 'NOBODY', costs: [cost('RATE_CUT', 1000)], choices: [{ about: 'NOBODY_DROVE', driverId: null, who: COMPANY }] });
  expect([gets(answer), answer.companyGetsCents, answer.cutCents]).toEqual([2500, $(1500), $(1000)]);
  expect(answer.nobodyDrove).toEqual({ miles: 500, payCents: $(2500), offCents: $(1000), leftCents: $(1500) });
 });
 it('9. nobody took over, and the broker pays nothing', () => {
  const answer = work({ rest: 'NOBODY', costs: [cost('RATE_CUT', 5000)] });
  expect([gets(answer), answer.companyPaysCents, answer.companyGetsCents, answer.undecidedCents]).toEqual([0, 0, 0, 0]);
 });
 it('10. Jo drove 200 miles for $1,200, nobody finished, and the broker pays nothing', () => {
  const answer = work({ rest: 'NOBODY', drivers: [driver('jo', 1200, { miles: 200 })], costs: [cost('RATE_CUT', 5000)] });
  expect([gets(answer), gets(answer, 'jo'), answer.outCents]).toEqual([-1200, 1200, $(6200)]);
 });
 it('11. cents: $4,870 for 1,137 miles, stopped at 412', () => {
  const answer = work({ priceCents: $(4870), wholeMiles: 1137, firstMiles: 412, drivers: [driver('jo', 3105.32, { emptyCents: $(342.4) })] });
  expect(answer.people.map(one => one.byMilesCents)).toEqual([176468, 310532]); expect([gets(answer), gets(answer, 'jo'), answer.people[1].extraCents]).toEqual([1422.28, 3447.72, 0]);
 });
 it('12. cents: Jo agreed to less than by miles, and the company keeps 35% of it', () => {
  const answer = work({ drivers: [driver('jo', 1234.57, { keepsPercent: 35 })] });
  expect([gets(answer), gets(answer, 'jo'), answer.companyGetsCents, answer.people[0].savedCents]).toEqual([3765.43, 802.47, $(432.1), 126543]);
 });
});

describe('Its rules', () => {
 it('never covers more than the first driver’s costs, and a saving doesn’t lower them', () => {
  const answer = work({ drivers: [driver('jo', 2200)], costs: [cost('TOW', 600)], brokerCents: $(1000) });
  expect(answer.broker).toEqual({ addedCents: $(1000), coversCents: $(600), leftCents: $(400) }); expect(answer.people[0]).toMatchObject({ costsCents: $(600), savedCents: $(300), brokerCents: $(600), getsCents: $(2800) });
 });
 it('gives all of the broker’s money to whoever was chosen, and then nothing is left to give', () => {
  const answer = work({ drivers: [JO], brokerCents: $(500), choices: [{ about: 'BROKER', driverId: null, who: 'jo' }, { about: 'BROKER_LEFT', driverId: null, who: COMPANY }] });
  expect([gets(answer), gets(answer, 'jo'), answer.broker.leftCents, answer.companyGetsCents]).toEqual([1600, 3900, 0, 0]);
 });
 it('counts what the company pays and gets apart, and the truck owner’s part as money that comes in', () => {
  const answer = work({ drivers: [driver('jo', 4000, { keepsPercent: 35 })], costs: BILLS, choices: [{ about: 'EXTRA', driverId: 'jo', who: OWNER }] });
  expect([answer.companyPaysCents, answer.companyGetsCents, answer.ownerPaysCents, gets(answer)]).toEqual([$(600), $(1400), $(1500), 2440]);
 });
 it('moves a saving to whoever was chosen, and never to a truck owner or a carrier', () => {
  const saved = (who: string) => work({ drivers: [driver('jo', 2200)], choices: [{ about: 'SAVED', driverId: 'jo', who }] });
  expect([gets(saved(COMPANY)), saved(COMPANY).companyGetsCents]).toEqual([2500, $(300)]);
  expect(gets(saved(OWNER))).toBe(2800); expect(gets(saved('someone who left the load'))).toBe(2800);
 });
 it('takes the miles nobody drove off the first driver’s part of the rate cut, then off the others’', () => {
  const answer = work({ rest: 'NOBODY', costs: [cost('RATE_CUT', 1000, COMPANY), cost('RATE_CUT', 4000)] });
  expect([gets(answer), answer.companyPaysCents]).toEqual([1000, $(1000)]);
  expect(work({ rest: 'NOBODY', costs: [cost('RATE_CUT', 1000, COMPANY), cost('RATE_CUT', 2000)] })).toMatchObject({ companyPaysCents: $(500), cuts: [{ paidCents: $(500) }, { paidCents: 0 }], nobodyDrove: { offCents: $(2500), leftCents: 0 } });
 });
 it('charges the whole rate cut on a load that was delivered', () => expect(gets(work({ drivers: [driver('jo', 2500)], costs: [cost('RATE_CUT', 300)] }))).toBe(2200));
 it('leaves the pay for the miles left out while a driver is being found', () => {
  const answer = work({ rest: 'NOT_YET', drivers: [driver('jo', 1200, { stopped: true, miles: 200 })], costs: [cost('TOW', 600)] });
  expect(answer.notYet).toEqual({ miles: 300, payCents: $(1500) }); expect([gets(answer), gets(answer, 'jo')]).toEqual([1700, 1200]);
 });
 it('gives the first driver the rounding cent when they drive the last miles', () => {
  const answer = work({ priceCents: 100, wholeMiles: 3, firstMiles: null, drivers: [driver('jo', 0.33, { stopped: true, miles: 1 })] });
  expect(answer.people.map(one => [one.miles, one.byMilesCents])).toEqual([[2, 67], [1, 33]]);
 });
 it('pays the last driver what is left when a load was lost after every mile was driven', () => {
  const answer = work({ rest: 'NOBODY', priceCents: 101, wholeMiles: 2, firstMiles: 1, drivers: [driver('jo', 0.5, { miles: 1 })] });
  expect(answer.people.map(one => one.byMilesCents)).toEqual([51, 50]); expect(answer.nobodyDrove).toBeNull();
 });
 it.each([['more miles than the whole trip', { firstMiles: 900, drivers: [driver('jo', 1, { miles: 200 })] }], ['fewer, though the load was delivered', { firstMiles: 500, drivers: [driver('jo', 1, { miles: 400 })] }],
  ['no miles left for whoever drives', { firstMiles: 1000, drivers: [driver('jo', 1)] }]])('works nothing out with %s', (_words, over) => {
  expect(amountsOf({ priceCents: $(5000), wholeMiles: 1000, costs: [], choices: [], brokerCents: 0, rest: 'DRIVEN', ...over })).toBeNull();
 });
 it('makes goes out and comes in equal for any split, payer and percent', () => {
  // A fixed sequence, so a failure repeats.
  let seed = 7; const paid: Record<string, Set<string>> = {};
  const next = (most: number) => { seed = (seed + 0x6d2b79f5) | 0; let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed); mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed; return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * (most + 1)); }, pick = <T,>(list: T[]) => list[next(list.length - 1)];
  for (let turn = 0; turn < 500; turn++) {
   const stopped = 1 + next(200), whoever = [FIRST, COMPANY, 'jo'], payers = [...whoever, OWNER], rest = pick(['DRIVEN', 'NOT_YET', 'NOBODY'] as const);
   const drivers = [driver('jo', next(300000) / 100, { stopped: true, miles: stopped, keepsPercent: next(99) || null, emptyCents: next(50000) }), ...(rest === 'DRIVEN' ? [driver('last', next(300000) / 100, next(1) ? { carrier: true } : { emptyCents: next(50000), keepsPercent: next(99) || null })] : [])];
   const who = (about: string, list: string[]) => { const one = pick(list); (paid[about] ??= new Set()).add(one); return one; }, theirs = (about: 'EXTRA' | 'SAVED' | 'EMPTY', driverId: string, list: string[]) => ({ about, driverId, who: who(about, list) });
   work({ priceCents: 1 + next(900000), wholeMiles: 700 + next(800), firstMiles: next(400), rest, drivers, brokerCents: next(100000), costs: [cost('TOW', next(90000) / 100, who('TOW', payers)), cost('RATE_CUT', next(300000) / 100, who('RATE_CUT', payers))],
    choices: [theirs('EXTRA', 'jo', [FIRST, COMPANY, OWNER]), theirs('EMPTY', 'jo', [FIRST, COMPANY, OWNER]), theirs('SAVED', 'jo', [FIRST, COMPANY]), ...(rest === 'DRIVEN' ? [theirs('EXTRA', 'last', payers), theirs('EMPTY', 'last', payers), theirs('SAVED', 'last', whoever)] : []),
     ...(['BROKER', 'BROKER_LEFT', 'NOBODY_DROVE'] as const).map(about => ({ about, driverId: null, who: who(about, whoever) }))] });
  }
  // Everyone who can be chosen came up, or the check above proves little.
  for (const [about, list] of Object.entries({ TOW: 4, RATE_CUT: 4, EXTRA: 4, EMPTY: 4, SAVED: 3, BROKER: 3, BROKER_LEFT: 3, NOBODY_DROVE: 3 })) expect([about, paid[about].size]).toEqual([about, list]);
 });
});
