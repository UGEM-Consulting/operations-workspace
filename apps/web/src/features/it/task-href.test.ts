import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { itTasksSchema } from '../../lib/api-schemas.ts';
import { taskHref } from './task-href.ts';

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
