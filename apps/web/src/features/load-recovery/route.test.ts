import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { boundsOf, marksOf, placeNames, routeLegend, routeSentence, routeSource } from './route.ts';
import type { Route } from './types.ts';

const sam = { driverId: '1', kind: 'FIRST', inAll: false, name: 'Sam Rivera', from: 'Denver, CO', stop: 'Lincoln, NE', miles: 500, milesFrom: 'MAP', line: [[-105, 39.7], [-100, 41], [-96.7, 40.8]] } as Route['legs'][number];
const jo = { driverId: '2', kind: 'RECOVERY', inAll: false, name: 'Jo Kim', from: 'Lincoln, NE', stop: 'Des Moines, IA', miles: 200, milesFrom: 'MAP', line: [[-96.7, 40.8], [-93.6, 41.6]] } as Route['legs'][number];
const left = { to: 'Chicago, IL', miles: 500, line: [[-96.7, 40.8], [-87.7, 41.9]] } as Route['left'];

describe('the route on the map, in words', () => {
  it('says what was driven and what is left', () => {
    const route: Route = { legs: [sam], left };
    assert.equal(routeSentence(route, 'Denver, CO'), 'Map of the route: Denver, CO to Lincoln, NE, driven, then Lincoln, NE to Chicago, IL, left');
    assert.deepEqual(routeLegend(route, 'Denver, CO'), ['Driven, 500 miles', 'Left, 500 miles']);
    assert.deepEqual(marksOf(route).map(mark => mark.text), ['Denver', 'Stopped: Lincoln', 'Chicago']);
  });
  it('names each driver once more than one drove, or when the line isn’t from the origin', () => {
    const route: Route = { legs: [sam, jo], left: { ...left, miles: 300 } };
    assert.equal(routeSentence(route, 'Denver, CO'), 'Map of the route: Sam Rivera from Denver, CO to Lincoln, NE, Jo Kim from Lincoln, NE to Des Moines, IA, then 300 miles left to Chicago, IL');
    assert.deepEqual(routeLegend(route, 'Denver, CO'), ['Sam Rivera, 500 miles', 'Jo Kim, 200 miles', 'Left, 300 miles']);
    assert.deepEqual(marksOf(route).map(mark => mark.text), ['Denver', 'Stopped: Lincoln', 'Stopped: Des Moines', 'Chicago', 'Sam', 'Jo']);
    assert.deepEqual(routeLegend({ legs: [jo], left: { ...left, miles: null } }, 'Denver, CO'), ['Jo Kim, 200 miles', 'Left']);
  });
  it('says where the miles come from, and nothing when some were typed', () => {
    assert.equal(routeSource({ legs: [sam, jo], left }), 'Miles estimated by map');
    assert.equal(routeSource({ legs: [sam, { ...jo, milesFrom: 'HAND' }], left }), 'Miles changed by hand');
    assert.equal(routeSource({ legs: [{ ...sam, milesFrom: 'TYPED' }], left }), null);
  });
  it('says when a first driver’s miles have some from before their line in them', () => {
    const route: Route = { legs: [{ ...sam, from: 'Omaha, NE', miles: 700, inAll: true }], left: { ...left, miles: 300 } };
    assert.deepEqual(routeLegend(route, 'Denver, CO'), ['Sam Rivera, 700 miles in all', 'Left, 300 miles']);
  });
  it('keeps a carrier’s whole name, and says who it was without one', () => {
    const names = (kind: string, name: string | null) => { const route: Route = { legs: [sam, { ...jo, kind, name }], left }; return [marksOf(route).at(-1)!.text, routeLegend(route, 'Denver, CO')[1]]; };
    assert.deepEqual(names('CARRIER', 'Blue Line Freight'), ['Blue Line Freight', 'Blue Line Freight, 200 miles']);
    assert.deepEqual(names('CARRIER', null), ['The carrier', 'The carrier, 200 miles']);
    assert.deepEqual(names('RECOVERY', null), ['A former driver', 'A former driver, 200 miles']);
  });
  it('fits every line', () => { assert.deepEqual(boundsOf({ legs: [sam, jo], left }), [-105, 39.7, -87.7, 41.9]); });
});

describe('the names on the map', () => {
  const size = { width: 300, height: 210 }, boxes = (names: { x: number; y: number; width: number; dot: boolean }[]) => placeNames(names, size).map((spot, index) => spot && [names[index].x + spot.x, names[index].y + spot.y, names[index].x + spot.x + names[index].width, names[index].y + spot.y + 18]);
  const apart = (all: (number[] | null)[]) => all.every((a, index) => !a || all.every((b, other) => other === index || !b || a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]));
  it('covers no other name and stays on the map, even when the places are close', () => {
    const found = boxes([{ x: 40, y: 122, width: 42, dot: true }, { x: 143, y: 104, width: 98, dot: true }, { x: 183, y: 91, width: 122, dot: true }, { x: 257, y: 86, width: 48, dot: true }, { x: 90, y: 99, width: 28, dot: false }, { x: 163, y: 96, width: 28, dot: false }]);
    assert.ok(found.every(Boolean)); assert.ok(apart(found));
    assert.ok(found.every(box => box![0] >= 0 && box![1] >= 0 && box![2] <= 300 && box![3] <= 210));
  });
  it('keeps off the line when it can', () => {
    const line = [{ x: 150, y: 100 }, { x: 150, y: 200 }];
    assert.deepEqual(placeNames([{ x: 150, y: 100, width: 60, dot: true }], size), [{ x: -30, y: 10 }]);
    assert.deepEqual(placeNames([{ x: 150, y: 100, width: 60, dot: true }], size, [line]), [{ x: -30, y: -28 }]);
  });
  it('leaves out a name there is no room for, and never puts one under the buttons', () => {
    assert.deepEqual(placeNames([{ x: 150, y: 100, width: 400, dot: true }], size), [null]);
    const [spot] = boxes([{ x: 60, y: 60, width: 40, dot: true }]); assert.ok(spot![1] >= 52);
    assert.ok(boxes(Array.from({ length: 12 }, () => ({ x: 150, y: 100, width: 60, dot: true }))).some(box => box === null));
  });
});
