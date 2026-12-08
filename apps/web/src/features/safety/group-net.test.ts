import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { netGroupChanges, type GroupChangeLike } from './group-net.ts';

const change = (id: string, day: number, rest: Partial<GroupChangeLike>): GroupChangeLike =>
  ({ id, reason: 'DISPATCHER_CHANGED', unit: '9101', newUnit: null, createdAt: `2026-11-${String(day).padStart(2, '0')}T12:00:00Z`, doneAt: null, remove: null, add: null, ...rest });

describe('net Telegram group changes', () => {
  it('cancels someone added and later removed, and a truck left and come back to', () => {
    const result = netGroupChanges([
      change('a', 16, { reason: 'TRUCK_CHANGED', unit: '9101', newUnit: '9102' }),
      change('b', 16, { reason: 'DISPATCHER_CHANGED', unit: '9102', remove: 'Blake Chen', add: 'Riley Santos' }),
      change('c', 20, { reason: 'TRUCK_CHANGED', unit: '9102', newUnit: '9101' }),
      change('d', 21, { reason: 'DISPATCHER_CHANGED', unit: '9102', remove: 'Riley Santos', add: 'Blake Chen' }),
    ], 'Quinn Roadready');
    assert.deepEqual(result.ids, ['a', 'b', 'c', 'd']);
    assert.deepEqual(result.groups, []);
  });
  it('says who to add and who to remove now', () => {
    const result = netGroupChanges([change('a', 2, { remove: 'Blake Chen', add: 'Riley Santos' }), change('x', 1, { doneAt: '2026-11-02T00:00:00Z', add: 'Old' })], 'Quinn Roadready');
    assert.deepEqual(result.ids, ['a']);
    assert.deepEqual(result.groups, [{ unit: '9101', add: [{ name: 'Riley Santos', who: 'dispatcher' }], remove: [{ name: 'Blake Chen', who: 'dispatcher' }] }]);
  });
  it('moves the driver and adds the new dispatcher to the new truck when one save changes both', () => {
    const result = netGroupChanges([change('a', 4, { unit: '9101', newUnit: '9102', remove: 'Blake Chen', add: 'Riley Santos' })], 'Quinn Roadready');
    assert.deepEqual(result.groups, [
      { unit: '9101', add: [], remove: [{ name: 'Blake Chen', who: 'dispatcher' }, { name: 'Quinn Roadready', who: 'driver' }] },
      { unit: '9102', add: [{ name: 'Riley Santos', who: 'dispatcher' }, { name: 'Quinn Roadready', who: 'driver' }], remove: [] }]);
  });
  it('removes the driver and their dispatcher when the driver left', () => {
    const result = netGroupChanges([change('a', 3, { reason: 'DRIVER_LEFT', remove: 'Riley Santos' })], 'Quinn Roadready');
    assert.deepEqual(result.groups[0].remove.map(person => person.name), ['Riley Santos', 'Quinn Roadready']);
  });
});
