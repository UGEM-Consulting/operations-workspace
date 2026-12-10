import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createBackGuard, type NavigationLike } from './back-guard.ts';

type Listener = Parameters<NavigationLike['addEventListener']>[1];
function setup() {
  let listener: Listener | null = null;
  const traversed: string[] = [], queued: (() => void)[] = [];
  const navigation: NavigationLike = { addEventListener: (_type, next) => { listener = next; }, traverseTo: key => { traversed.push(key); return Promise.resolve(); } };
  const guard = createBackGuard(navigation, task => queued.push(task));
  function back({ key = 'previous', sameDocument = true, cancelable = true, navigationType = 'traverse' } = {}) {
    let prevented = false;
    listener?.({ navigationType, cancelable, destination: { key, sameDocument }, preventDefault: () => { prevented = true; } });
    return prevented;
  }
  const flush = () => { while (queued.length) queued.shift()!(); };
  return { guard, back, flush, traversed };
}

describe('back guard', () => {
  it('lets Back through when nothing is changed', () => {
    const { guard, back } = setup();
    guard.add(() => false)();
    assert.equal(back(), false);
  });
  it('stays on the page when the person keeps editing', () => {
    const { guard, back, flush, traversed } = setup();
    let asked = 0;
    guard.add(() => { asked++; return false; });
    assert.equal(back(), true);
    flush();
    assert.equal(asked, 1);
    assert.deepEqual(traversed, []);
  });
  it('goes back once, without asking again, when the person discards', () => {
    const { guard, back, flush, traversed } = setup();
    let asked = 0;
    guard.add(() => { asked++; return true; });
    assert.equal(back({ key: 'list' }), true);
    flush();
    assert.deepEqual(traversed, ['list']);
    assert.equal(back({ key: 'list' }), false, 'the traversal agreed to runs');
    assert.equal(back({ key: 'list' }), true, 'a later Back asks again');
    assert.equal(asked, 1);
  });
  it('asks the newest guard first and stops at the first that keeps the person', () => {
    const { guard, back, flush, traversed } = setup();
    const order: string[] = [];
    guard.add(() => { order.push('page'); return true; });
    guard.add(() => { order.push('dialog'); return false; });
    back(); flush();
    assert.deepEqual(order, ['dialog']);
    assert.deepEqual(traversed, []);
  });
  it('leaves links, reloads, other documents and traversals it may not cancel to the browser', () => {
    const { guard, back } = setup();
    guard.add(() => false);
    assert.equal(back({ navigationType: 'push' }), false);
    assert.equal(back({ navigationType: 'reload' }), false);
    assert.equal(back({ sameDocument: false }), false);
    assert.equal(back({ cancelable: false }), false);
  });
  it('does nothing without the Navigation API', () => {
    const guard = createBackGuard(null);
    const remove = guard.add(() => false);
    assert.equal(guard.size, 1);
    remove();
    assert.equal(guard.size, 0);
  });
});
