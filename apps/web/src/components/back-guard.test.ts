import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { comesBack, confirmOnce, createLeaveGuard, samePage, type NavigationLike } from './back-guard.ts';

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
  const here = { href: 'http://localhost/insurance/claims/new', origin: 'http://localhost', pathname: '/insurance/claims/new' };
  const guard = createLeaveGuard(navigation, { later: task => queued.push(task), now: () => clock, here: () => here });
  function back({ key = 'previous', url = 'http://localhost/insurance/claims', sameDocument = true, cancelable = true, navigationType = 'traverse' } = {}) {
    let prevented = false;
    listener?.({ navigationType, cancelable, destination: { key, url, sameDocument }, preventDefault: () => { prevented = true; } });
    return prevented;
  }
  const flush = () => { while (queued.length) queued.shift()!(); };
  function click(href: string | null, extra: { button?: number; ctrlKey?: boolean; attributes?: Record<string, string> } = {}) {
    let prevented = false;
    const attributes: Record<string, string> = { ...(href === null ? {} : { href }), ...extra.attributes };
    const link = href === null ? null : { getAttribute: (name: string) => attributes[name] ?? null };
    guard.onClick({ button: extra.button ?? 0, metaKey: false, ctrlKey: extra.ctrlKey ?? false, shiftKey: false, altKey: false, defaultPrevented: false,
      target: { closest: () => link }, preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => {} });
    return prevented;
  }
  return { guard, back, flush, click, traversed, tick: (ms: number) => { clock += ms; } };
}
const settled = () => new Promise(resolve => setTimeout(resolve, 0));

describe('back guard', () => {
  it('a page behind a window is not asked when the window closes back to it, and is for anything else', () => {
    const own = '/it/tasks/help/1', here = { href: 'http://localhost/it/tasks/help/2', origin: 'http://localhost', pathname: '/it/tasks/help/2' };
    for (const href of [own, `http://localhost${own}`, `${own}?from=list`]) assert.equal(comesBack(href, own, here), true, href);
    // '/' is what a full reload (Open as a page) asks with.
    for (const href of ['/it/tasks', '/', '/it/tasks/help/11', '/it/tasks/help/2', `https://elsewhere.test${own}`]) assert.equal(comesBack(href, own, here), false, href);
    assert.equal(comesBack(own, undefined, here), false);
    // A window with the page's own address took its place in the history, so closing leaves the page too.
    assert.equal(comesBack(own, own, { ...here, pathname: own }), false);
  });
  it('a button that goes Back asks even when the page behind has the same address', () => {
    const { guard } = setup();
    let asked = 0, went = 0;
    guard.add(() => { asked++; return false; });
    assert.equal(guard.goBack('http://localhost/insurance/claims/new', () => { went++; }), false);
    assert.deepEqual([asked, went], [1, 0]);
  });
  it('a button that goes Back asks first, once, and stays when the person says no', () => {
    const { guard, back, flush, traversed, tick } = setup();
    let asked = 0, answer = false, went = 0;
    guard.add(() => { asked++; return answer; });
    const press = () => guard.goBack('http://localhost/it/tasks', () => { went++; });
    assert.equal(press(), false); assert.equal(press(), false);
    assert.deepEqual([asked, went], [2, 0]);
    answer = true;
    assert.equal(press(), true); assert.equal(went, 1);
    // Its own Back goes through without a second question; a later one is asked again.
    assert.equal(back(), false); flush();
    assert.deepEqual([asked, traversed.length], [3, 0]);
    assert.equal(back(), true);
    assert.equal(press(), true); tick(2000);
    assert.equal(back(), true);
  });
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
    const guard = createLeaveGuard(null);
    const remove = guard.add(() => false);
    assert.equal(guard.size, 1);
    remove();
    assert.equal(guard.size, 0);
  });
});

describe('confirm once', () => {
  it('asks the same question once per leaving, and a different question still', () => {
    const queued: (() => void)[] = [], asked: string[] = [];
    const ask = (message: string) => { asked.push(message); return true; };
    assert.equal(confirmOnce('first', ask, task => queued.push(task)), true);
    assert.equal(confirmOnce('first', ask, task => queued.push(task)), true);
    assert.deepEqual(asked, ['first']);
    assert.equal(confirmOnce('Leave without copying the link?', ask, task => queued.push(task)), true);
    assert.deepEqual(asked, ['first', 'Leave without copying the link?']);
    while (queued.length) queued.shift()!();
    confirmOnce('first', ask, task => queued.push(task));
    assert.deepEqual(asked, ['first', 'Leave without copying the link?', 'first']);
    while (queued.length) queued.shift()!();
  });
  it('a no keeps asking nothing more and stays', () => {
    const asked: string[] = [];
    assert.equal(confirmOnce('first', message => { asked.push(message); return false; }), false);
    assert.deepEqual(asked, ['first']);
  });
});

describe('leave guard order, links and the same page', () => {
  it('asks an open dialog before the page, even when the page changed after the dialog opened', () => {
    const { guard, back, flush } = setup();
    const order: string[] = [];
    guard.add(() => { order.push('dialog'); return false; }, true);
    guard.add(() => { order.push('page'); return true; });
    back(); flush();
    assert.deepEqual(order, ['dialog']);
    assert.equal(guard.mayLeave('/dispatch'), false);
    assert.deepEqual(order, ['dialog', 'dialog']);
  });
  it('asks before any link on the page leaves, and keeps the person here on no', () => {
    const { guard, click } = setup();
    let answer = false, asked = 0;
    guard.add(() => { asked++; return answer; });
    assert.equal(click('/insurance/claims'), true);
    answer = true;
    assert.equal(click('/insurance/claims'), false);
    assert.equal(asked, 2);
  });
  it('leaves new tabs, other buttons, plain clicks and same-page links alone', () => {
    const { guard, click } = setup();
    let asked = 0;
    guard.add(() => { asked++; return false; });
    assert.equal(click('/insurance/claims', { ctrlKey: true }), false);
    assert.equal(click('/insurance/claims', { button: 1 }), false);
    assert.equal(click(null), false);
    assert.equal(click('/insurance/claims/new?report=1'), false);
    assert.equal(click('#what-happened'), false);
    assert.equal(asked, 0);
  });
  it('never asks for Back within the same page', () => {
    const { guard, back } = setup();
    guard.add(() => false);
    assert.equal(back({ url: 'http://localhost/insurance/claims/new?period=last3' }), false);
  });
  it('says the person just agreed to leave, for a moment', () => {
    const { guard, tick } = setup();
    guard.add(() => true);
    assert.equal(guard.leftRecently(), false);
    guard.mayLeave('/reports');
    assert.equal(guard.leftRecently(), true);
    tick(3000);
    assert.equal(guard.leftRecently(), false);
  });
  it('compares pages by path only', () => {
    const here = { href: 'http://localhost/settings/claude?period=2026-11', origin: 'http://localhost', pathname: '/settings/claude' };
    assert.equal(samePage('/settings/claude?period=last3', here), true);
    assert.equal(samePage('/settings', here), false);
    assert.equal(samePage('https://example.test/settings/claude', here), false);
  });
});

describe('which links leave the page', () => {
  it('leaves phone, email, other apps, other sites, new tabs, downloads and links that ask themselves alone; asks for _self', () => {
    const { guard, click } = setup();
    let asked = 0;
    guard.add(() => { asked++; return false; });
    for (const href of ['tel:+12025550101', 'mailto:dispatch@example.test', 'https://t.me/example', 'https://example.test/elsewhere']) assert.equal(click(href), false, href);
    assert.equal(click('/insurance/claims', { attributes: { target: '_blank' } }), false);
    assert.equal(click('/insurance/claims', { attributes: { download: '' } }), false);
    assert.equal(click('/apply/resume', { attributes: { 'data-own-leave-check': '' } }), false);
    assert.equal(asked, 0);
    assert.equal(click('/insurance/claims', { attributes: { target: '_self' } }), true);
    assert.equal(click('http://localhost/insurance/claims'), true);
    assert.equal(asked, 2);
  });
});

describe('after a question', () => {
  it('gives a guard a retry for Back, which runs the same Back again and asks the guards still there', () => {
    const { guard, back, flush, traversed } = setup();
    let retry: (() => void) | undefined;
    const remove = guard.add((_href, again) => { retry = again; return false; }, true);
    back({ key: 'list' }); flush();
    assert.ok(retry);
    remove();
    retry!();
    assert.deepEqual(traversed, ['list']);
    assert.equal(back({ key: 'list' }), false, 'nothing left to ask, so the Back runs');
  });
  it('a retry that is cut short or refused throws nothing', async () => {
    for (const outcome of ['aborted', 'nothing', 'throws'] as const) {
      const { guard, back, flush, traversed } = setup(outcome), lost: unknown[] = [], onLost = (error: unknown) => { lost.push(error); };
      let retry: (() => void) | undefined;
      const remove = guard.add((_href, again) => { retry = again; return false; }, true);
      back({ key: 'list' }); flush(); remove();
      process.on('unhandledRejection', onLost);
      retry!(); await new Promise(resolve => setImmediate(resolve));
      process.off('unhandledRejection', onLost);
      assert.deepEqual([outcome, traversed, lost], [outcome, ['list'], []]);
    }
  });
  it('a link has no retry: the dialog carries it out itself', () => {
    const { guard, click } = setup();
    let retry: unknown = 'unset';
    guard.add((_href, again) => { retry = again; return false; }, true);
    click('/insurance/claims');
    assert.equal(retry, undefined);
  });
  it('a touch or key after a yes means the person stayed: closing the tab asks again', () => {
    const { guard } = setup();
    guard.add(() => true);
    guard.mayLeave('/reports');
    assert.equal(guard.leftRecently(), true);
    guard.stayed();
    assert.equal(guard.leftRecently(), false);
  });
});
