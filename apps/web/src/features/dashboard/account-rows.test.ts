import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accountRows, leftAccounts } from './account-rows.ts';

describe('accounts of people who left, in Needs you (section 99 slice 4)', () => {
  it('names each kind and where it opens', () => {
    const { on, byHand } = accountRows({ google: 2, ringcentral: 3, byHand: 2 });
    assert.deepEqual([...on, ...byHand].map(row => [row.key, row.title, row.href]), [
      ['google-left', '2 Google accounts still active for people who left', '/it/accounts-register#reg-list-STILL_ON'],
      ['rc-left', '3 numbers still enabled in RingCentral for people who left', '/it/accounts-register/ringcentral?what=left'],
      ['by-hand', '2 accounts of people who left to check by hand', '/it/accounts-register#reg-list-BY_HAND']]);
  });
  it('says one as one', () => {
    const { on, byHand } = accountRows({ google: 1, ringcentral: 1, byHand: 1 });
    assert.deepEqual([...on, ...byHand].map(row => row.title), ['1 Google account still active for someone who left', '1 number still enabled in RingCentral for someone who left', '1 account of someone who left to check by hand']);
    assert.equal(byHand[0].detail, 'The workspace can’t see whether it is off');
  });
  it('shows RingCentral’s row alone with an older API, and asks for it only then', async () => {
    let asked = 0; const status = async () => { asked++; return { leftEnabled: 2 }; };
    const older = accountRows((await leftAccounts(async () => 'OLDER', status))!);
    assert.deepEqual([older.on.map(row => row.title), older.byHand], [['2 numbers still enabled in RingCentral for people who left'], []]); assert.equal(asked, 1);
    assert.equal(await leftAccounts(async () => 'OLDER', async () => null), null); assert.equal(await leftAccounts(async () => null, status), null);
    assert.deepEqual(await leftAccounts(async () => ({ google: 1, ringcentral: 0, byHand: 3 }), status), { google: 1, ringcentral: 0, byHand: 3 }); assert.equal(asked, 1);
  });
  it('says who hasn’t left yet', () => assert.deepEqual(accountRows({ google: 1, ringcentral: 3, byHand: 0, leaving: { google: 1, ringcentral: 1 } }).on.map(row => row.title), ['1 Google account still active for someone who is leaving', '3 numbers still enabled in RingCentral for people who left or are leaving']));
  it('has no row for nothing', () => assert.deepEqual(accountRows({ google: 0, ringcentral: 0, byHand: 0 }), { on: [], byHand: [] }));
});
