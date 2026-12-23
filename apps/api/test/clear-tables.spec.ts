import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearTables } from './clear-tables';

describe('clearing tables between tests', () => {
  it('gives only the cleanup’s own transaction a longer statement limit', async () => {
    const ran: string[] = [];
    await clearTables({ transaction: async (work: (em: unknown) => Promise<unknown>) => work({ query: async (sql: string) => { ran.push(sql); } }) } as never, 'TRUNCATE users CASCADE');
    expect(ran).toEqual([expect.stringMatching(/^SET LOCAL statement_timeout = \d+$/), 'TRUNCATE users CASCADE']);
  });
  it('is used for every TRUNCATE … CASCADE in the suites', () => {
    const direct = readdirSync(__dirname).filter(file => file.endsWith('.spec.ts') && file !== 'clear-tables.spec.ts')
      .flatMap(file => [...readFileSync(join(__dirname, file), 'utf8').matchAll(/\bquery\(\s*(['"`])(?:(?!\1)[\s\S])*?\bTRUNCATE\b(?:(?!\1)[^;])*?\bCASCADE\b/g)].map(() => file));
    expect([...new Set(direct)]).toEqual([]);
  });
});
