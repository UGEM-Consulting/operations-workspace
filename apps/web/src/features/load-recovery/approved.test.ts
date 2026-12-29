import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadRecoveries, loadRecovery } from '../../demo/load-recovery.ts';
import { approvalWords, approveWords, asApproved, changeWords, copyText, missingWords, sentence, tellWords } from './approved.ts';
import { eventTitle, localText, toldProblems, type RecoveryDetail, type RecoveryEvent } from './types.ts';

// The rules sheet's example: Ivo Lark's hotel bill came late, so the amounts were approved twice.
const read = (number: number): RecoveryDetail => structuredClone(loadRecovery(loadRecoveries(new URLSearchParams('status=ALL')).items.find(item => item.number === number)!.id, 'RECOVERY_MANAGER')!);
const when = () => 'Dec 31, 2026, 10:15 AM';

describe('Load recovery approvals', () => {
  it('copies the newest approval, and what is already counted in it', () => {
    assert.equal(copyText(read(9), when), ['Load recovery LR-0009 · Load 79940. Approval 2, by Riley Stone, Dec 31, 2026, 10:15 AM. It replaces approval 1.', 'Pay Ivo Lark $1,740.00.', 'Pay Nell Byrd $3,400.00.', 'The company pays $600.00 (tow).',
      'Already counted in Ivo Lark’s amount: taken off, extra pay for Nell Byrd $500.00, empty miles $400.00, parking $60.00 and hotel $300.00; added, $500.00 from the broker. Don’t take off or add them again.'].join('\n'));
  });
  it('shows an approval with only the receipts it was based on, and lets none be added there', () => {
    const data = read(9), [approval] = data.approvals, [parking, tow] = data.receipts!.items; approval.costs = approval.costs.map(cost => ({ ...cost, receipts: cost.id === tow.costId ? [tow.id] : [] })); data.receipts!.takes = true;
    const then = asApproved(data, approval).receipts!; assert.deepEqual([then.items.map(one => one.id), then.takes, data.receipts!.items.length], [[tow.id], false, 2]); assert.notEqual(parking.id, tow.id);
    assert.equal(asApproved({ ...data, receipts: null }, approval).receipts, null);
  });
  it('never copies a reason, a note, a phone or an Other cost’s name', () => {
    const data = read(9); data.recovery.note = 'Private note'; data.money.costs[0] = { ...data.money.costs[0], kind: 'OTHER', name: 'Taxi for a relative', reason: 'Was ill', who: 'COMPANY' };
    const text = copyText(data, when);
    for (const never of ['Private', 'Taxi', 'relative', 'ill', '555', 'axle']) assert.ok(!text.includes(never), never);
    assert.match(text, /\(other and tow\)/);
  });
  it('counts only what a rate cut really took, on a load that wasn’t delivered', () => {
    const data = read(20), [cut] = data.money.costs; data.recovery.status = 'FINISHED'; data.approvals = read(9).approvals.slice(0, 1);
    const text = copyText(data, when), sam = data.money.amounts!.people[0]; assert.match(text, /^Already counted in Gus Hollow’s amount: taken off, extra pay for Ines Vale \$200\.00\. Don’t/m); assert.match(text, /\$500\.00 was taken from pay for miles nobody drove, so nobody pays that part\.$/m); assert.equal(sam.payCents - 20_000, sam.getsCents);
    data.money.amounts!.cuts = [{ id: cut.id, paidCents: 10_000 }]; assert.match(copyText(data, when), /extra pay for Ines Vale \$200\.00 and broker’s rate cut \$100\.00\. Don’t/);
  });
  it('says the percent the company keeps and what the truck’s owner pays, and copies nothing before it is approved', () => {
    const data = read(9), jo = data.money.amounts!.people[1]; data.given!.keepsPercent = 35; jo.keptCents = 105_000; data.money.costs[1].who = 'OWNER'; data.money.amounts!.ownerPaysCents = 60_000; data.money.amounts!.companyPaysCents = 0;
    const text = copyText(data, when); assert.match(text, /^Already counted in Nell Byrd’s amount: taken off, the company’s 35% \$1,050\.00; added, \$400\.00 for empty miles\. Don’t/m); assert.match(text, /^The truck owner pays \$600\.00 \(tow\)\.$/m);
    data.recovery.status = 'AMOUNTS'; assert.equal(copyText(data, when), '');
  });
  it('says pay nothing to a driver who owes, and that the broker pays a carrier', () => {
    const data = read(9); data.money.amounts!.people[0].getsCents = -70_000; assert.match(copyText(data, when), /^Ivo Lark owes \$700\.00\. Pay nothing\.$/m);
    const carrier = read(18); carrier.recovery.status = 'FINISHED'; carrier.approvals = read(9).approvals.slice(0, 1); assert.match(copyText(carrier, when), /^Granite Haul: \$1,600\.00, paid by the broker\. Nothing to pay\.$/m);
  });
  it('says who gets what, before approving and in an earlier approval', () => {
    const data = read(9); assert.equal(approveWords(data), 'Ivo Lark gets $1,740.00, Nell Byrd gets $3,400.00 and the company pays $600.00.'); assert.equal(approvalWords(data, data.approvals[0]), 'Ivo Lark $2,040.00, Nell Byrd $3,400.00, company pays $600.00');
    assert.equal(tellWords(data, data.approvals[0], 'FIRST'), 'Approval 1. Ivo gets $2,040.00. Costs taken off: $960.00, of which the broker pays $500.00.');
    const old = asApproved(data, data.approvals[0]); assert.deepEqual([old.money.amounts!.people[0].getsCents, old.money.costs.length, old.given!.name, old.given!.miles], [204_000, 2, 'Nell Byrd', 500]);
  });
  it('says what changed for each one since the approval before', () => {
    const data = read(9); assert.equal(changeWords(data), 'Ivo Lark had $2,040.00 before and gets $1,740.00 now, $300.00 less. Nothing changed for Nell Byrd or the company.');
    const says = (items: [string, number, number][]) => changeWords({ ...data, changes: { since: 1, items: items.map(([id, wasCents, nowCents]) => ({ id, wasCents, nowCents, byCents: nowCents - wasCents })) } });
    assert.match(says([['FIRST', 20_000, -10_000]]), /^Ivo Lark had \$200\.00 before and owes \$100\.00 now\. /); assert.match(says([['FIRST', -10_000, -30_000]]), /^Ivo Lark owed \$100\.00 before and owes \$300\.00 now, \$200\.00 more\. /);
    assert.equal(says([['FIRST', 1, 1], ['COMPANY_PAYS', 0, 500], ['COMPANY_GETS', 0, 0]]), 'The company paid $0.00 before and pays $5.00 now, $5.00 more. Nothing changed for Ivo Lark.'); assert.equal(says([['FIRST', 1, 1]]), 'No amount changed.');
  });
  it('names each missing thing and the field where it is typed', () => {
    const data = read(20); assert.deepEqual(data.missing.map(item => missingWords(data, item)), [{ words: 'Who gets the $1,000.00 the broker still pays', field: 'who NOBODY_DROVE' }]);
    const tow = read(9), cost = tow.money.costs[1]; assert.deepEqual(missingWords(tow, { what: 'COST_REASON', costId: cost.id }), { words: 'Why the company pays the tow', field: `reason ${cost.id}` }); assert.equal(missingWords(tow, { what: 'LOAD_NUMBER' }).field, null);
    tow.money.milesOff = 100; tow.given!.miles = 400; assert.equal(missingWords(tow, { what: 'MILES_OFF' }).words, 'Miles: 500 + 400 is 100 less than the whole trip');
    assert.ok(missingWords(tow, { what: 'SOMETHING_NEW' }).words);
  });
  it('titles the history, and refuses a time before the approval or not yet here', () => {
    const title = (kind: string, metadata: object, driver: string | null = null) => eventTitle({ kind, metadata, driver } as unknown as RecoveryEvent);
    assert.deepEqual([title('APPROVED', { approval: 1 }), title('APPROVED', { approval: 2 }), title('REOPENED', {})], ['Amounts approved', 'Amounts approved again', 'Reopened']);
    assert.equal(title('DRIVER_TOLD', { getsCents: 204_000, how: 'PHONE' }, 'Ivo Lark'), 'Ivo Lark told $2,040.00, by phone'); assert.equal(title('DRIVER_TOLD', { getsCents: -500, how: 'IN_PERSON', disputed: true, corrected: true }, 'Ivo Lark'), 'Correction: Ivo Lark told they owe $5.00, in person. Ivo disputes it');
    assert.deepEqual(toldProblems({ toldAt: localText('2026-01-03T12:15:40Z') }, '2026-01-03T12:15:40Z', new Date('2026-01-03T12:16:00Z')), {}); const at = new Date('2026-01-05T12:00:00Z'); assert.match(toldProblems({ toldAt: '2026-01-01T08:00' }, '2026-01-03T12:00:00Z', at).toldAt, /before these amounts/); assert.match(toldProblems({ toldAt: '2026-01-09T08:00' }, '2026-01-03T12:00:00Z', at).toldAt, /hasn’t come yet/); assert.deepEqual(toldProblems({ toldAt: '2026-01-04T08:00' }, '2026-01-03T12:00:00Z', at), {});
  });
  it('makes a typed reason a sentence', () => { assert.equal(sentence('hotel bill came late'), 'Hotel bill came late.'); assert.equal(sentence('Late bill!'), 'Late bill!'); });
});
