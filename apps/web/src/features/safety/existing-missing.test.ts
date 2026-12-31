import assert from 'node:assert/strict';
import { it } from 'node:test';
import { existingMissing } from './existing-missing.ts';
import type { ExistingSummary } from './types';

const record = { addedAt: '2026-11-20T12:00:00Z', paperDone: 8, paperOpen: 0, paperTotal: 8, paperOnly: 3, toCheck: 0, reviewed: true, linkSentAt: '2026-12-01T12:00:00Z', catchUpSentAt: null };
it('says the one next step for a driver added from a paper file (section 103)', () => {
  const next = (more: Partial<ExistingSummary>) => existingMissing({ ...record, ...more })?.next;
  assert.equal(next({ toCheck: 1, paperDone: 6 }), 'Check scans');
  assert.equal(next({ linkSentAt: null, paperDone: 6 }), 'Send catch-up link');
  assert.equal(next({ reviewed: false }), 'Record review');
  assert.equal(next({ paperDone: 6 }), 'Finish the paper file');
  assert.equal(next({ paperDone: 6, reviewed: false }), 'Finish the paper file');
  assert.equal(next({}), 'Check the catch-up link');
  assert.equal(existingMissing({ ...record, paperOnly: 0 }), null);
});
