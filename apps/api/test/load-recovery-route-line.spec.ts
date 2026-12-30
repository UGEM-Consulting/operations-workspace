import { MOST_POINTS, type Point, shortLine, unpackLine } from '../src/modules/load-recovery/route-line';
import { packed } from './fake-map';

describe('The route line of an estimate', () => {
 it('reads the packed line, longitude first', () => {
  // The example in Google's own description of the format.
  expect(unpackLine('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
  expect(unpackLine(packed([[-104.99025, 39.73924], [-96.7026, 40.81362], [179.9, -89.9]]))).toEqual([[-104.99025, 39.73924], [-96.7026, 40.81362], [179.9, -89.9]]);
 });
 it.each([['nothing', undefined], ['no text', { coordinates: [] }], ['an empty line', ''], ['one point', packed([[1, 1]])], ['half a point', packed([[1, 1], [2, 2]]).slice(0, -1)], ['a number that never ends', '~'.repeat(40)], ['letters it never uses', '\u0001\u0002'], ['a point off the earth', packed([[10, 95], [10, 96]])], ['too much of it', '??'.repeat(250_001)]])('answers nothing for %s', (_what, sent) => { expect(unpackLine(sent)).toBeNull(); });

 it('keeps the ends and the bends, and drops the points between', () => {
  expect(shortLine([[0, 0], [1, 0.0001], [2, 0], [3, 2.123456], [4, 0]])).toEqual([[0, 0], [2, 0], [3, 2.1235], [4, 0]]);
  // A way there and back ends where it began.
  expect(shortLine([[0, 0], [5, 5], [0, 0]])).toEqual([[0, 0], [5, 5], [0, 0]]);
 });
 it('never sends more than its most points, however winding, with both ends', () => {
  const line = Array.from({ length: 40_000 }, (_one, index): Point => [index / 1000, 40 + (index % 2) / 50 + Math.sin(index / 300)]), short = shortLine(line);
  expect(short.length).toBeLessThanOrEqual(MOST_POINTS); expect(short.length).toBeGreaterThan(20); expect(short[0]).toEqual([0, 40]); expect(short.at(-1)![0]).toBeCloseTo(39.999, 3);
 });
});
