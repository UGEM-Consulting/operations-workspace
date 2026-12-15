// Style check (design gate, part 3): counts one-off Tailwind values and raw colours in the web's TSX and fails when a change
// adds more of a kind than the baseline allows. It is a ratchet: existing ones are tolerated and cleaned up over time.
//   node scripts/check-styles.mjs            check against docs/workflow/style-baseline.json
//   node scripts/check-styles.mjs --update   lower the baseline after a cleanup (never raise it to let new ones in)
// Values that use the theme (var(--…)), grid templates, aspect ratios and data-[…] selectors are fine and not counted.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const src = join(root, 'apps', 'web', 'src');
const baselineFile = join(root, 'docs', 'workflow', 'style-baseline.json');

const KINDS = {
  'font size': /(?<![\w-])text-\[(?!var\()[\d.]+(px|rem|em)\]/g,
  'line height': /(?<![\w-])leading-\[(?!var\()[^\]]+\]/g,
  'letter spacing': /(?<![\w-])tracking-\[(?!var\()[^\]]+\]/g,
  spacing: /(?<![\w-])-?(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|inset|top|bottom|left|right)-\[(?!var\()[^\]]+\]/g,
  'width and height': /(?<![\w-])(w|h|size|min-w|max-w|min-h|max-h)-\[(?!var\()[\d.]+(px|rem|em)\]/g,
  'colour value': /(?<![\w-])(text|bg|border|ring|fill|stroke|outline|from|to|via)-\[(#|rgb|hsl|oklch)[^\]]*\]/g,
  'raw colour': /['"`(\s:]#[0-9a-fA-F]{3,8}\b/g,
};

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'demo' ? [] : files(path); // demo records draw placeholder pictures
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

const counts = Object.fromEntries(Object.keys(KINDS).map(kind => [kind, 0]));
const where = Object.fromEntries(Object.keys(KINDS).map(kind => [kind, new Map()]));
for (const file of files(src)) {
  const text = readFileSync(file, 'utf8');
  for (const [kind, pattern] of Object.entries(KINDS)) {
    const found = text.match(pattern)?.length ?? 0;
    if (!found) continue;
    counts[kind] += found;
    where[kind].set(relative(root, file).replaceAll('\\', '/'), found);
  }
}

if (process.argv.includes('--update')) {
  const old = JSON.parse(readFileSync(baselineFile, 'utf8'));
  const raised = Object.keys(counts).filter(kind => counts[kind] > (old[kind] ?? 0));
  if (raised.length) { console.error(`Refusing to raise the baseline (${raised.join(', ')}). Use theme values instead.`); process.exit(1); }
  writeFileSync(baselineFile, JSON.stringify(counts, null, 2) + '\n');
  console.log('Baseline lowered:', counts);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
let failed = false;
for (const [kind, count] of Object.entries(counts)) {
  const allowed = baseline[kind] ?? 0;
  const mark = count > allowed ? 'MORE' : count < allowed ? 'fewer' : 'same';
  console.log(`${kind.padEnd(17)} ${String(count).padStart(4)} (baseline ${allowed}) ${mark}`);
  if (count > allowed) {
    failed = true;
    const top = [...where[kind]].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, n]) => `${f} (${n})`).join(', ');
    console.error(`  New one-off ${kind} values. Use the theme's scale instead. Most in: ${top}`);
  }
}
if (failed) process.exit(1);
if (Object.keys(counts).some(kind => counts[kind] < (baseline[kind] ?? 0))) console.log('Fewer than the baseline: run node scripts/check-styles.mjs --update to lock in the cleanup.');
