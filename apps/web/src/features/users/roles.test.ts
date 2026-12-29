import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Staff accounts' Role list must offer every role the API has: a new role left out of it can't be given to anyone.
describe('the roles Staff accounts can give', () => {
  it('has every role in the API’s list', () => {
    const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8'), quoted = (text: string) => [...text.matchAll(/'([A-Z_]+)'/g)].map(match => match[1]).sort();
    const api = /export enum Role \{([\s\S]*?)\}/.exec(read('..', '..', '..', '..', 'api', 'src', 'modules', 'users', 'user.entity.ts'))![1], page = /^const roles = \[(.*)\];/m.exec(read('user-management.tsx'))![1];
    assert.ok(quoted(api).length > 9); assert.deepEqual(quoted(page), quoted(api));
  });
});
