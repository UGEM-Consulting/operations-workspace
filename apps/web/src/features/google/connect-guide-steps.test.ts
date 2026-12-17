import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { guideStepFor, guideSteps } from './connect-guide-steps.ts';

describe('How to connect an MC’s Google account (section 79)', () => {
  it('lists the eight steps in order, only the sign-in client optional, and ends here', () => {
    const steps = guideSteps('Northwind Freight', 'northwind.example.test');
    assert.equal(steps.length, 8);
    assert.deepEqual(steps.map(step => !!step.optional), [false, false, false, false, false, false, true, false]);
    assert.equal(steps[7].where, 'here');
    assert.equal(steps.filter(step => step.copies).length, 1);
  });

  it('names the MC and its domain when known, and general words when not', () => {
    const known = guideSteps('Northwind Freight', 'northwind.example.test');
    assert.match(known[0].title, /northwind\.example\.test/);
    assert.ok(known[1].clicks.some(click => click.includes('ugem-workspace-northwind')));
    const general = guideSteps();
    assert.match(general[0].title, /the MC’s domain/);
    assert.ok(general[1].clicks.some(click => click.includes('ugem-workspace-<mc>')));
  });

  it('never tells people to use domain-wide delegation or a sub-unit per MC', () => {
    const text = guideSteps().flatMap(step => step.clicks).join(' ');
    assert.match(text, /Don’t add domain-wide delegation/);
    assert.match(text, /Don’t make a sub-unit per MC/);
  });

  it('points each failed test line at the step that fixes it', () => {
    assert.equal(guideStepFor('SIGN_IN'), 'steps 3 and 4');
    assert.equal(guideStepFor('READ_USERS'), 'steps 1, 2 and 5');
    assert.equal(guideStepFor('CHANGE_ROLE', 'HTTP_403'), 'steps 5 and 6');
    assert.equal(guideStepFor('CHANGE_ROLE', 'NO_USER_IN_UNITS'), 'step 6');
    assert.equal(guideStepFor('READ_GROUP'), null);
  });

  it('sends no one to the guide when Google didn’t answer or this server can’t open the key', () => {
    for (const code of ['TIMEOUT', 'NETWORK', 'HTTP_5XX', 'BAD_ANSWER', 'HTTP_429']) assert.equal(guideStepFor('READ_USERS', code), null);
    assert.equal(guideStepFor('SIGN_IN', 'KEY_UNREADABLE'), null);
  });

  it('names the project after the whole MC name, or <mc> when there is none to use', () => {
    assert.ok(guideSteps('Saur Trans Inc.')[1].clicks.some(click => click.includes('ugem-workspace-saur-trans-inc')));
    assert.ok(guideSteps('—')[1].clicks.some(click => click.includes('ugem-workspace-<mc>')));
  });
});
