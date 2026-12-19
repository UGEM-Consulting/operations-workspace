import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Only one module talks to Anthropic (review-log.md, built check 1, with the masking corpus): ClaudeClient in updates/claude.ts.
 * Every Claude use goes through one of its methods, which take text the caller has masked, so a new Claude call can't skip the
 * masked path unnoticed. A new file on any list below fails this test until it is added here, in a change the privacy reviewer reads.
 */
const ROOT = join(__dirname, '..', '..', '..');
const SCANNED = ['apps/api/src', 'apps/web/src', 'packages', 'scripts'];

/** The Anthropic SDK: imported only by the client. */
const SDK_IMPORTERS = ['apps/api/src/modules/updates/claude.ts'];
/** Anthropic's address or base URL setting: the validated setting and the client only. */
const ADDRESS_READERS = ['apps/api/src/config/environment.ts', 'apps/api/src/modules/updates/claude.ts'];
/** The API key: the setting, the client, and System health (whether one is set, never the key). */
const KEY_READERS = ['apps/api/src/config/environment.ts', 'apps/api/src/modules/updates/claude.ts', 'apps/api/src/modules/health/system-health.ts'];
/** The modules that call ClaudeClient's methods, each masking what it sends (maskText, maskForCoDriver, maskStepText, maskNumbered, Marks). */
const CLAUDE_CALLERS = [
  'apps/api/src/modules/insurance/claims-co-driver.ts', // Co-driver for claims: Marks.mask
  'apps/api/src/modules/insurance/claude-settings.ts', // Try a message: maskText
  'apps/api/src/modules/it/co-driver.ts', // Co-driver for IT: maskForCoDriver, maskStepText
  'apps/api/src/modules/it/co-driver-reply.ts', // Draft a reply (section 81 slice 5): maskNumbered, refused with any mark left
  'apps/api/src/modules/it/co-driver-staff.ts', // Co-driver for staff (section 81 slice 6): maskForCoDriver; nothing sent without a matching staff guide
  'apps/api/src/modules/it/guides.ts', // how to do a step: the step's words and the manager's choice only
  'apps/api/src/modules/it/it-claude.ts', // morning plan (numbered rows, no names) and drafts: maskNumbered
  'apps/api/src/modules/updates/claim-bot.ts', // claim reports: maskText
  'apps/api/src/modules/updates/claude.ts', // the client itself
  'apps/api/src/modules/updates/help-bot.ts', // IT sorting and keywords in groups: maskText
  'apps/api/src/modules/updates/updates.module.ts', // provides it
];

function files(dir: string): string[] {
  let entries;
  try { entries = readdirSync(join(ROOT, dir), { withFileTypes: true }); } catch { return []; }
  return entries.flatMap(entry => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return ['node_modules', '.next', 'dist', 'build'].includes(entry.name) ? [] : files(path);
    return /\.(ts|tsx|js|mjs|cjs)$/.test(entry.name) && !/\.(spec|test)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
const sources = SCANNED.flatMap(files).map(path => ({ path: relative(ROOT, join(ROOT, path)).split(sep).join('/'), text: readFileSync(join(ROOT, path), 'utf8') }));
const matching = (pattern: RegExp) => sources.filter(file => pattern.test(file.text)).map(file => file.path).sort();

describe('Only ClaudeClient talks to Anthropic', () => {
  it('scans the code', () => expect(sources.length).toBeGreaterThan(100));
  it('imports the Anthropic SDK only in updates/claude.ts', () => {
    expect(matching(/from\s+['"]@anthropic-ai\/|require\(\s*['"]@anthropic-ai\/|import\(\s*['"]@anthropic-ai\//)).toEqual([...SDK_IMPORTERS].sort());
  });
  it('names Anthropic’s address only in the setting and the client', () => {
    expect(matching(/anthropic\.com|ANTHROPIC_API_BASE|ANTHROPIC_API\b/)).toEqual([...ADDRESS_READERS].sort());
  });
  it('reads the API key only in the setting, the client and System health', () => {
    expect(matching(/ANTHROPIC_API_KEY/)).toEqual([...KEY_READERS].sort());
  });
  it('lets only the listed modules call ClaudeClient', () => {
    expect(matching(/\bClaudeClient\b/)).toEqual([...CLAUDE_CALLERS].sort());
  });
  it('keeps the SDK out of the web app', () => {
    expect(readFileSync(join(ROOT, 'apps/web/package.json'), 'utf8')).not.toMatch(/anthropic/i);
  });
});
