import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { confirmOnce, createBackGuard, type NavigationLike } from './back-guard.ts';

type Listener = Parameters<NavigationLike['addEventListener']>[1];
type Outcome = 'ok' | 'aborted' | 'nothing' | 'throws';
function setup(outcome: Outcome = 'ok') {
  let listener: Listener | null = null, clock = 0;
  const traversed: string[] = [], queued: (() => void)[] = [];
  // Like the real API: traverseTo answers { committed, finished }, which reject when the traversal is cut short.
  const navigation: NavigationLike = { addEventListener: (_type, next) => { listener = next; }, traverseTo: key => {
    traversed.push(key);
    if (outcome === 'throws') throw new Error('InvalidStateError');
    if (outcome === 'nothing') return undefined;
    const settle = () => outcome === 'ok' ? Promise.resolve() : Promise.reject(new Error('AbortError'));
    return { committed: settle(), finished: settle() };
  } };
  const guard = createBackGuard(navigation, task => queued.push(task), () => clock);
  function back({ key = 'previous', url = 'http://localhost/insurance/claims', sameDocument = true, cancelable = true, navigationType = 'traverse' } = {}) {
    let prevented = false;
    listener?.({ navigationType, cancelable, destination: { key, url, sameDocument }, preventDefault: () => { prevented = true; } });
    return prevented;
  }
  const flush = () => { while (queued.length) queued.shift()!(); };
  return { guard, back, flush, traversed, tick: (ms: number) => { clock += ms; } };
}
const settled = () => new Promise(resolve => setTimeout(resolve, 0));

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
  for (const outcome of ['aborted', 'nothing', 'throws'] as const) {
    it(`asks again after an agreed Back that never ran (${outcome})`, async () => {
      const { guard, back, flush, tick } = setup(outcome);
      guard.add(() => true);
      back({ key: 'list' }); flush(); await settled();
      // With no promises to say it failed, the time limit is what ends it.
      if (outcome === 'nothing') tick(1500);
      assert.equal(back({ key: 'list' }), true);
    });
  }
  it('asks again when the agreed Back starts too late to be the same one', () => {
    const { guard, back, flush, tick } = setup();
    guard.add(() => true);
    back({ key: 'list' }); flush(); tick(5000);
    assert.equal(back({ key: 'list' }), true);
  });
  it('a different Back after an agreed one still asks', () => {
    const { guard, back, flush } = setup();
    guard.add(() => true);
    back({ key: 'list' }); flush();
    assert.equal(back({ key: 'other' }), true);
  });
  it('gives guards where the person is going', () => {
    const { guard, back, flush } = setup();
    const seen: string[] = [];
    guard.add(href => { seen.push(href); return false; });
    back({ url: 'http://localhost/dispatch/dispatchers' }); flush();
    assert.deepEqual(seen, ['http://localhost/dispatch/dispatchers']);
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

describe('confirm once', () => {
  it('asks once per leaving when two forms on a page guard', () => {
    const queued: (() => void)[] = [], asked: string[] = [];
    const ask = (message: string) => { asked.push(message); return true; };
    assert.equal(confirmOnce('first', ask, task => queued.push(task)), true);
    assert.equal(confirmOnce('second', ask, task => queued.push(task)), true);
    assert.deepEqual(asked, ['first']);
    while (queued.length) queued.shift()!();
    confirmOnce('next time', ask, task => queued.push(task));
    assert.deepEqual(asked, ['first', 'next time']);
    while (queued.length) queued.shift()!();
  });
  it('a no keeps asking nothing more and stays', () => {
    const asked: string[] = [];
    assert.equal(confirmOnce('first', message => { asked.push(message); return false; }), false);
    assert.deepEqual(asked, ['first']);
  });
});
