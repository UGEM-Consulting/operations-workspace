import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { itTasksSchema } from '../../lib/api-schemas.ts';
import { opensWindow, taskHref, taskScroll } from './task-href.ts';

const id = '00000000-0000-4000-8000-000000000001';
const kinds = itTasksSchema.shape.items.element.shape.kind.options;

test('every kind of IT task opens a page that exists', () => {
  const pages = new URL('../../app/(workspace)/it/tasks/', import.meta.url);
  for (const kind of kinds) for (const completedAt of [null, '2026-12-01T12:00:00Z']) {
    const path = new URL(taskHref({ kind, id, completedAt }), 'http://x').pathname.replace('/it/tasks', '').replace(id, '[id]').replace(/^\//, '');
    assert.ok(existsSync(new URL(`${path ? `${path}/` : ''}page.tsx`, pages)), `${kind}: ${path}`);
  }
});
test('only a setup opens the setup checklist', () => {
  assert.deepEqual(kinds.filter(kind => taskHref({ kind, id }) === `/it/tasks/${id}`), ['SETUP']);
});
test('a sign-in has no page: it opens the list that shows it, waiting or done', () => {
  assert.equal(taskHref({ kind: 'SIGN_IN', id }), '/it/tasks?view=signin');
  assert.equal(taskHref({ kind: 'SIGN_IN', id, completedAt: '2026-12-01T12:00:00Z' }), '/it/tasks?view=finished');
});
test('a kind from a newer API opens the list', () => assert.equal(taskHref({ kind: 'SOMETHING_NEW', id }), '/it/tasks'));
test('a kind opens in a window exactly when the window has its page (section 95)', () => {
  const windows = new URL('../../app/(workspace)/it/tasks/@task/(window)/', import.meta.url);
  for (const kind of kinds) {
    const href = taskHref({ kind, id }), path = new URL(href, 'http://x').pathname.replace('/it/tasks', '').replace(id, '[id]').replace(/^\//, '');
    assert.equal(opensWindow(href), !!path && existsSync(new URL(`(.)${path}/page.tsx`, windows)), kind);
    // The page behind a window keeps its place; a full page starts at its top.
    assert.equal(taskScroll(href), opensWindow(href) ? false : undefined, kind);
  }
});
test('a list that fails to load again leaves a task\'s window open: the segment with the window\'s slot catches its own errors', () => {
  assert.ok(existsSync(new URL('../../app/(workspace)/it/tasks/error.tsx', import.meta.url)));
});
test('a link pressed anywhere else opens a page, from its top', () => {
  const href = '/it/tasks/help/00000000-0000-4000-8000-000000069001';
  for (const from of ['/it/tasks', '/it/tasks/help/x', '/it/tasks/seats/x']) assert.equal(taskScroll(href, from), false, from);
  for (const from of ['/security', '/it/tasks-old', '/dispatch/dispatchers']) assert.equal(taskScroll(href, from), undefined, from);
});
