import { emptyPayOf, extraOf, firstPayOf, leftOf, offerOf, partOf, priceMilesOf } from '../src/modules/load-recovery/amounts';
import { cents } from '../src/modules/load-recovery/load-recovery.dto';

// The splits by miles of the rules sheet's examples (section 98); the rest of each example comes with slice 3a.
describe('Load recovery amounts', () => {
 it('splits $5,000 for 1,000 miles in halves, with the extra pay and empty miles of the first example', () => {
  const offer = offerOf({ priceCents: 500000, wholeMiles: 1000, milesDriven: 500, others: [] });
  expect(offer).toEqual({ milesLeft: 500, payCents: 250000, perMileCents: 500 });
  expect(extraOf(offer, 300000)).toBe(50000); expect(extraOf(offer, 220000)).toBe(-30000);
  expect(emptyPayOf(80, offer.perMileCents)).toBe(40000);
  expect(partOf(offer, 300000, 200)).toBe(120000);
 });
 it('gives the last driver the rounding cent: $4,870 for 1,137 miles, stopped at 412', () => {
  const offer = offerOf({ priceCents: 487000, wholeMiles: 1137, milesDriven: 412, others: [] });
  expect(offer).toEqual({ milesLeft: 725, payCents: 310532, perMileCents: 428 });
  expect(487000 - offer.payCents).toBe(176468); expect(emptyPayOf(80, 428)).toBe(34240);
 });
 it('leaves the last driver what the others didn’t drive, each rounded on their own: Sam 500, Jo 200, 300 left', () => {
  expect(offerOf({ priceCents: 500000, wholeMiles: 1000, milesDriven: 500, others: [200] })).toEqual({ milesLeft: 300, payCents: 150000, perMileCents: 500 });
  const three = { priceCents: 100, wholeMiles: 3, milesDriven: 1, others: [1] }; expect(firstPayOf(three)).toBe(33); expect(offerOf(three)).toEqual({ milesLeft: 1, payCents: 34, perMileCents: 33 });
  expect(priceMilesOf({ priceCents: 500000, wholeMiles: 1000, milesDriven: 500, others: [300, 200] })).toBeNull();
 });
 it('leaves no number until everyone’s miles are known, and never fewer than none', () => {
  expect([leftOf(1000, [500, 200]), leftOf(1000, [500, null]), leftOf(null, [500]), leftOf(1000, [700, 400])]).toEqual([300, null, null, 0]);
 });
 it('rounds half up, and pays nothing for no miles', () => {
  expect(offerOf({ priceCents: 101, wholeMiles: 2, milesDriven: 1, others: [] })).toEqual({ milesLeft: 1, payCents: 50, perMileCents: 51 });
  expect(offerOf({ priceCents: 500000, wholeMiles: 1000, milesDriven: 0, others: [] }).payCents).toBe(500000);
  expect(partOf(offerOf({ priceCents: 500000, wholeMiles: 1000, milesDriven: 500, others: [] }), 300000, 0)).toBe(0);
 });
 it('needs the price, the whole trip and the miles driven, with some left', () => {
  const all = { priceCents: 500000, wholeMiles: 1000, milesDriven: 500, others: [] };
  expect(priceMilesOf(all)).toEqual(all); expect(priceMilesOf({ ...all, milesDriven: 0, others: [] })).toEqual({ ...all, milesDriven: 0, others: [] });
  for (const over of [{ priceCents: null }, { wholeMiles: null }, { milesDriven: null }, { milesDriven: 1000 }]) expect(priceMilesOf({ ...all, ...over })).toBeNull();
 });
 it.each([['5000', 500000], ['$5,000.00', 500000], ['4.28', 428], ['4.5', 450], ['0', 0], ['12,345.67', 1234567]])('reads %s', (typed, value) => expect(cents(typed)).toBe(value));
 it.each(['5,00', '5.000', '1,00,000', '-5', '5k', '$', '1.234'])('refuses %s', typed => expect(cents(typed)).toBeNaN());
});
