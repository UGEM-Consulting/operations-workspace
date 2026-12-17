import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimsAnswerText, isClaimsPage } from './claims-fill.ts';

// Section 80 slice 1: where the claims Co-driver shows, and what a conversation sends back of an earlier answer.
describe('claims Co-driver', () => {
  it('shows on Insurance pages and Reports › Insurance only', () => {
    assert.equal(isClaimsPage('/insurance/claims', null, 'INSURANCE_CLAIMS_MANAGER'), true);
    assert.equal(isClaimsPage('/insurance/claims/new', null, 'SYSTEM_ADMIN'), true);
    assert.equal(isClaimsPage('/reports', 'insurance', 'SYSTEM_ADMIN'), true);
    // The claims manager's only Reports tab is Insurance; an administrator's default tab is another.
    assert.equal(isClaimsPage('/reports', null, 'INSURANCE_CLAIMS_MANAGER'), true);
    assert.equal(isClaimsPage('/reports', null, 'SYSTEM_ADMIN'), false);
    assert.equal(isClaimsPage('/reports', 'it', 'SYSTEM_ADMIN'), false);
    assert.equal(isClaimsPage('/it/tasks', null, 'SYSTEM_ADMIN'), false);
    assert.equal(isClaimsPage('/insurancex', null, 'SYSTEM_ADMIN'), false);
  });
  it('sends back the answer, its steps and what it prepared, as the chat showed them', () => {
    assert.equal(claimsAnswerText({ answer: { answer: 'Our truck.', steps: ['Ask for a photo.'] }, fill: [{ field: 'kind', value: 'OWN_EQUIPMENT' }, { field: 'loadNumber', value: '447655', from: 'From “…”' }] }),
      'Our truck.\n1. Ask for a photo.\nPrepared Kind: Our truck\nPrepared Load number: 447655');
  });
});
