// node --test scripts/ci-scope.test.mjs — the rules that decide what CI may skip on a feature branch.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { needOf, scopeOf, webFilesReadByApi } from './ci-scope.mjs';

test('a web file the API suites read counts as an API change', () => {
  const refs = webFilesReadByApi([
    "import { allowedEndpoint } from '../../web/src/lib/bff-policy';",
    "readFileSync(join(__dirname, '../../web/src/lib/session-cookie.ts'), 'utf8')",
    "const SCANNED = ['apps/api/src', 'apps/web/src'];",
  ]);
  assert.deepEqual(refs.sort(), ['apps/web/src/lib/bff-policy', 'apps/web/src/lib/session-cookie']);
  assert.equal(scopeOf(['apps/web/src/lib/bff-policy.ts'], refs).api, true);
  assert.equal(scopeOf(['apps/web/src/lib/session-cookie.ts'], refs).api, true);
  assert.equal(scopeOf(['apps/web/src/lib/bff-policy-notes.ts'], refs).api, false);
  assert.equal(scopeOf(['apps/web/src/app/page.tsx'], refs).api, false);
});

test('the real API suites still read the BFF policy, so the scan finds it', () => {
  const dir = new URL('../apps/api/test/', import.meta.url);
  const sources = readdirSync(dir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => readFileSync(new URL(f, dir), 'utf8'));
  assert.ok(webFilesReadByApi(sources).includes('apps/web/src/lib/bff-policy'));
});

test('each area needs only its own checks', () => {
  assert.equal(needOf('apps/api/src/modules/it/it.service.ts'), 'api');
  assert.equal(needOf('apps/web/src/app/(app)/it/page.tsx'), 'web');
  assert.equal(needOf('docs/areas/it.md'), 'none');
  assert.equal(needOf('AGENTS.md'), 'none');
  assert.equal(needOf('.claude/agents/review-ux.md'), 'none');
});

test('anything shared, or unknown, runs everything', () => {
  for (const f of [
    'package.json',
    'package-lock.json',
    '.github/workflows/ci.yml',
    'scripts/check-visual.mjs',
    'packages/shared/README.md',
    'render.yaml',
    'docs/workflow/route-roles.json',
    'docs/workflow/visual-baseline.json',
    'tsconfig.base.json',
    'something/new.ts',
  ]) {
    assert.equal(needOf(f), 'all', f);
  }
});

test('the scope is the union of what the branch changed', () => {
  assert.deepEqual(scopeOf(['docs/areas/it.md']), { api: false, web: false, all: false, reason: 'docs only' });
  assert.equal(scopeOf(['apps/api/src/a.ts', 'docs/x.md']).api, true);
  assert.equal(scopeOf(['apps/api/src/a.ts', 'docs/x.md']).web, false);
  const both = scopeOf(['apps/api/src/a.ts', 'apps/web/src/b.tsx']);
  assert.equal(both.api && both.web && !both.all, true);
  assert.equal(scopeOf(['apps/web/src/b.tsx', 'package-lock.json']).all, true);
});

test('no changes found runs everything', () => {
  assert.equal(scopeOf([]).all, true);
});
