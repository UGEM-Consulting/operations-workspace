import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SEARCH_INDEX, searchSettings } from './search-index.ts';

const labels = (query: string) => searchSettings(query, SEARCH_INDEX).map(entry => entry.label);

describe('Settings search (section 78)', () => {
  it('finds a setting by a common word, not only its name', () => {
    assert.ok(labels('2FA').includes('Require two-step verification for all staff'));
    assert.ok(labels('ai').includes('Co-driver'));
    assert.ok(labels('sso').includes('Sign in with Google'));
  });

  it('needs every typed word, in any order and case', () => {
    assert.deepEqual(labels('MONTH co-driver'), ['Co-driver questions a month and each person a day', 'Co-driver for claims']);
    assert.ok(labels('limit').length >= 6);
  });

  it('finds settings on other Admin pages, marked with where they are', () => {
    const found = searchSettings('retention', SEARCH_INDEX);
    assert.equal(found[0]?.where, 'Admin › Keeping records');
    assert.equal(found[0]?.nav, 'retention');
  });

  it('finds nothing for an unknown word or an empty box', () => {
    assert.deepEqual(labels('wifi'), []);
    assert.deepEqual(labels('   '), []);
  });

  it('gives every Settings entry an address under /settings and every other one a menu item', () => {
    for (const entry of SEARCH_INDEX) assert.ok(entry.nav ? !entry.href.startsWith('/settings') : entry.href.startsWith('/settings'), entry.label);
  });
});
