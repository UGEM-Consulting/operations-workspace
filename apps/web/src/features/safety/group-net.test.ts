import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { netGroupChanges, type GroupChangeLike } from './group-net.ts';

// As askGroupChange records them: `unit` is the truck the driver is on when the change happens.
const change = (id: string, day: number, rest: Partial<GroupChangeLike>): GroupChangeLike =>
  ({ id, reason: 'DISPATCHER_CHANGED', unit: '9101', newUnit: null, createdAt: `2026-11-${String(day).padStart(2, '0')}T12:00:00Z`, doneAt: null, remove: null, add: null, ...rest });
const names = (people: { name: string }[]) => people.map(person => person.name);

describe('net Telegram group changes', () => {
  it('needs nothing when the truck and the dispatcher both went and came back', () => {
    const result = netGroupChanges([
      change('a', 16, { reason: 'TRUCK_CHANGED', unit: '9101', newUnit: '9102' }),
      change('b', 17, { unit: '9102', remove: 'Blake Chen', add: 'Riley Santos' }),
      change('c', 20, { reason: 'TRUCK_CHANGED', unit: '9102', newUnit: '9101' }),
      change('d', 21, { unit: '9101', remove: 'Riley Santos', add: 'Blake Chen' }),
    ], 'Quinn Roadready');
    assert.deepEqual(result.ids, ['a', 'b', 'c', 'd']);
    assert.deepEqual(result.groups, []);
  });
  it('says who to add and who to remove now, ignoring changes already done', () => {
    const result = netGroupChanges([change('a', 2, { remove: 'Blake Chen', add: 'Riley Santos' }), change('x', 1, { doneAt: '2026-11-02T00:00:00Z', add: 'Old' })], 'Quinn Roadready');
    assert.deepEqual(result.ids, ['a']);
    assert.deepEqual(result.groups, [{ unit: '9101', add: [{ name: 'Riley Santos', who: 'dispatcher' }], remove: [{ name: 'Blake Chen', who: 'dispatcher' }] }]);
  });
  it('brings the current dispatcher to the new truck after a dispatcher change and then a truck change', () => {
    const result = netGroupChanges([change('a', 2, { remove: 'Blake Chen', add: 'Riley Santos' }), change('b', 3, { reason: 'TRUCK_CHANGED', unit: '9101', newUnit: '9102' })], 'Quinn Roadready');
    assert.deepEqual(result.groups.map(group => [group.unit, names(group.add), names(group.remove)]),
      [['9101', [], ['Quinn Roadready', 'Blake Chen']], ['9102', ['Quinn Roadready', 'Riley Santos'], []]]);
  });
  it('moves the driver and adds the new dispatcher to the new truck when one save changes both', () => {
    const result = netGroupChanges([change('a', 4, { unit: '9101', newUnit: '9102', remove: 'Blake Chen', add: 'Riley Santos' })], 'Quinn Roadready');
    assert.deepEqual(result.groups, [
      { unit: '9101', add: [], remove: [{ name: 'Quinn Roadready', who: 'driver' }, { name: 'Blake Chen', who: 'dispatcher' }] },
      { unit: '9102', add: [{ name: 'Quinn Roadready', who: 'driver' }, { name: 'Riley Santos', who: 'dispatcher' }], remove: [] }]);
  });
  it('brings the dispatcher along on a truck-only change', () => {
    const recorded = netGroupChanges([change('a', 5, { reason: 'TRUCK_CHANGED', unit: '9101', newUnit: '9102', dispatcher: 'Riley Santos' })], 'Quinn Roadready');
    const older = netGroupChanges([change('a', 5, { reason: 'TRUCK_CHANGED', unit: '9101', newUnit: '9102' })], 'Quinn Roadready', 'Riley Santos');
    for (const result of [recorded, older]) assert.deepEqual(result.groups.map(group => [group.unit, names(group.add), names(group.remove)]),
      [['9101', [], ['Quinn Roadready', 'Riley Santos']], ['9102', ['Quinn Roadready', 'Riley Santos'], []]]);
  });
  it('removes the driver and dispatcher from the group when the truck is taken away', () => {
    const result = netGroupChanges([change('a', 6, { reason: 'TRUCK_CHANGED', unit: '9101', newUnit: null, noTruck: true, dispatcher: 'Riley Santos' })], 'Quinn Roadready');
    assert.deepEqual(result.groups.map(group => [group.unit, names(group.add), names(group.remove)]), [['9101', [], ['Quinn Roadready', 'Riley Santos']]]);
  });
  it('removes the driver and their dispatcher when the driver left', () => {
    const result = netGroupChanges([change('a', 3, { reason: 'DRIVER_LEFT', remove: 'Riley Santos' })], 'Quinn Roadready');
    assert.deepEqual(names(result.groups[0].remove), ['Quinn Roadready', 'Riley Santos']);
  });
});
