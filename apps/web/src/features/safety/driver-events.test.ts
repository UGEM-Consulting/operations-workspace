import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DRIVER_EVENT_TITLES, driverEventActor, driverEventTitle } from './driver-events.ts';

// The API's list of driver_events kinds, read as text (the web never imports API code).
const entity = readFileSync(fileURLToPath(new URL('../../../../api/src/modules/safety/safety.entity.ts', import.meta.url)), 'utf8');
const list = /export const DRIVER_EVENTS = \[([\s\S]*?)\] as const/.exec(entity)?.[1] ?? '';
const kinds = [...list.replace(/\/\/.*$/gm, '').matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);

describe('driver activity wording', () => {
  it('reads the API list', () => assert.ok(kinds.length > 60 && kinds.includes('GROUP_UPDATED')));
  it('words every event kind the API writes', () => assert.deepEqual(kinds.filter(kind => !DRIVER_EVENT_TITLES[kind]), []));
  it('words every kind without the fallback, with and without metadata', () => {
    for (const event of kinds) assert.notEqual(driverEventTitle({ event, actor: null, metadata: {} }), 'Change recorded', event);
  });
  it('says what changed in an assignment', () => {
    assert.equal(driverEventTitle({ event: 'DISPATCH_ASSIGNED', actor: 'A', metadata: { first: true } }), 'Assigned to a dispatcher');
    assert.equal(driverEventTitle({ event: 'DISPATCH_ASSIGNED', actor: 'A', metadata: { first: false } }), 'Changed dispatcher or truck');
    assert.equal(driverEventTitle({ event: 'DISPATCH_ASSIGNED', actor: 'A', metadata: { first: false, dispatcherChanged: true } }), 'Changed dispatcher');
    assert.equal(driverEventTitle({ event: 'DISPATCH_ASSIGNED', actor: 'A', metadata: { first: false, dispatcherChanged: true, truckChanged: true, trailerChanged: true } }), 'Changed dispatcher, truck and trailer');
    assert.equal(driverEventTitle({ event: 'DISPATCH_ASSIGNED', actor: null, metadata: { first: false, cover: true, back: true } }), 'Back with their dispatcher after leave');
  });
  it('words Ready for the road steps', () => {
    assert.equal(driverEventTitle({ event: 'ROAD_READY_RECORDED', actor: 'A', metadata: { step: 'SAMSARA', status: 'IN_PROGRESS' } }), 'Ready for the road: Samsara camera in progress');
  });
  it('names who did it', () => {
    assert.equal(driverEventActor({ event: 'CONTRACT_SIGNED', actor: null, metadata: {} }), 'Driver');
    assert.equal(driverEventActor({ event: 'OWNER_SIGNED', actor: null, metadata: {} }), 'Truck owner');
    assert.equal(driverEventActor({ event: 'CONTRACT_OPENED', actor: null, metadata: { owner: true } }), 'Truck owner');
    assert.equal(driverEventActor({ event: 'DISPATCH_ASSIGNED', actor: null, metadata: {} }), 'The workspace');
    assert.equal(driverEventActor({ event: 'CLEARED', actor: 'Sam Lee', metadata: {} }), 'Sam Lee');
  });
});
