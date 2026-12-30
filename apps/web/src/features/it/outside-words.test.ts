import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCompareFrom } from './compare-link.ts';
import { ALL, atCompany, atWords, companyAsked, companyOptions, extensionMatches, formerLines, NOT_KNOWN, nothingWords, outsideCard, outsideHeard, outsideMatches, outsideWords, type Outside } from './outside-words.ts';

// Section 99, slice 5: the Company filter, extensions and the accounts that aren't in the workspace.
const one = (over: Partial<Outside> = {}): Outside => ({ service: 'GOOGLE', value: 'sam.old@example.test', state: 'ACTIVE', account: 'main', company: 'main', known: false, former: null, moved: null, ...over });
const number = (over: Partial<Outside> = {}) => one({ service: 'RINGCENTRAL', value: '2025550149', state: 'ENABLED', account: 'rc1', company: 'blue', ...over });

test('an extension is found alone, as ext., and copied with its number; never by a part in the middle', () => {
  for (const query of ['231', 'ext. 231', 'Ext 231', 'x231', '(202) 555-0181, ext. 231', '23']) assert.ok(extensionMatches('(202) 555-0181', '231', query), query);
  for (const query of ['31', '2310', 'ext. 232', '(202) 555-0199, ext. 231', 'max', '', '0231']) assert.equal(extensionMatches('(202) 555-0181', '231', query), false, query);
  assert.equal(extensionMatches('casey@example.test', null, '231'), false);
});
test('a company in the address that isn’t there shows every company, and an older API has no list', () => {
  assert.equal(companyOptions(undefined), null); assert.equal(companyOptions({ lists: [] } as never), null); assert.equal(companyAsked(null, 'blue'), ALL);
  const options = companyOptions({ companies: [{ key: 'main', name: 'UGEM Consulting' }, { key: 'blue', name: 'Bluebird' }], places: [] } as never)!;
  assert.deepEqual(options.map(option => option.label), ['All companies', 'UGEM Consulting', 'Bluebird', 'Company not known']);
  assert.deepEqual(['blue', NOT_KNOWN, 'gone', null].map(asked => companyAsked(options, asked)), ['blue', NOT_KNOWN, ALL, ALL]);
});
test('a row is under each of its companies, or under Company not known', () => {
  const two = { extension: null, companies: ['blue', 'main'] };
  assert.deepEqual(['blue', 'main', 'lake', NOT_KNOWN, ALL].map(company => atCompany(two, company)), [true, true, false, false, true]);
  assert.deepEqual([{ extension: null, companies: [] }, undefined].map(place => atCompany(place, NOT_KNOWN)), [true, true]);
});
test('nothing found says what was asked, and where', () => {
  const at = atWords('blue', 'Bluebird'), unknown = atWords(NOT_KNOWN, 'Company not known');
  assert.equal(nothingWords('attention', 'harper', ''), 'Nothing matches “harper” here.'); assert.equal(nothingWords('emails', 'harper', at), 'Nothing matches “harper” at Bluebird.');
  assert.equal(nothingWords('attention', '', at), 'Nothing needs attention at Bluebird.'); assert.equal(nothingWords('emails', '', at), 'No company emails at Bluebird.');
  assert.equal(nothingWords('attention', '', unknown), 'Nothing needs attention where the company isn’t known.'); assert.equal(nothingWords('emails', '', ''), 'Nothing here.');
});
test('a search finds one that isn’t in the workspace by the whole or a part, and says its state', () => {
  for (const query of ['sam.old@example.test', 'SAM.OLD', 'old@']) assert.ok(outsideMatches(one(), query), query);
  for (const query of ['(202) 555-0149', '+1 202 555 0149', '0149']) assert.ok(outsideMatches(number(), query), query);
  assert.equal(outsideMatches(one(), ''), false); assert.equal(outsideMatches(number(), 'sam'), false);
  assert.deepEqual(outsideWords(one()), { title: 'sam.old@example.test isn’t in the workspace', text: 'It is active in Google, but nobody in the workspace has it.' });
  assert.match(outsideWords(one({ state: 'SUSPENDED' })).text, /^It is suspended in Google,/); assert.match(outsideWords(one({ state: 'NEWER' })).text, /^It is in Google,/);
  assert.deepEqual(outsideWords(number()), { title: '(202) 555-0149 isn’t in the workspace', text: 'It is enabled in RingCentral, but nobody in the workspace has it.' });
  const robin = one({ value: 'robin.cole@example.test', former: 'Robin Cole' });
  assert.ok(outsideMatches(robin, 'Robin Cole')); assert.deepEqual(outsideWords(robin), { title: 'Robin Cole’s sign-in here is turned off', text: 'robin.cole@example.test is still active in Google.' });
  assert.equal(outsideHeard(robin), 'Robin Cole’s sign-in here is turned off. robin.cole@example.test is still active in Google'); assert.equal(outsideHeard(one()), 'sam.old@example.test isn’t in the workspace');
  assert.deepEqual(formerLines([robin]), ['Robin Cole’s sign-in here is turned off, but robin.cole@example.test is still active in Google.']);
  assert.ok(outsideMatches(number({ moved: 'Kai Lane' }), 'kai')); assert.equal(outsideMatches(number(), 'kai'), false);
  assert.match(outsideWords(number({ known: true })).text, / It is marked as known\.$/);
  assert.doesNotMatch(outsideWords(number({ moved: 'Kai Lane' })).title + outsideWords(number({ moved: 'Kai Lane' })).text, /isn’t in the workspace|nobody/);
});
test('the card counts what isn’t marked as known, follows the company, and its buttons open a list of that many', () => {
  const all = [one({ former: 'Robin Cole', value: 'robin.cole@example.test' }), one(), one({ known: true }), one({ account: 'g2', company: 'blue' }), number()];
  assert.deepEqual(outsideCard(all, ALL).buttons, [{ label: 'See 3 in Google', href: '/it/accounts-register/google?list=outside' }, { label: 'See 1 in RingCentral', href: '/it/accounts-register/ringcentral?list=outside' }]);
  const blue = outsideCard(all, 'blue'); assert.equal(outsideCard(all, ALL).count, 4); assert.deepEqual([blue.count, blue.former.length, blue.buttons[0].href], [2, 0, '/it/accounts-register/google?list=outside&account=g2']);
  assert.equal(outsideCard(all, NOT_KNOWN).count, 0); assert.equal(readCompareFrom({ list: 'outside' })?.list, 'outside');
  const former = (count: number) => formerLines(Array.from({ length: count }, (_, index) => one({ former: `Robin ${index}` })));
  assert.equal(former(3).length, 3); assert.deepEqual(former(4), ['4 former office staff are still active in Google.']);
});
