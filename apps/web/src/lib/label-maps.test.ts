// Label maps agree (review log, built check 6): the same status or kind value is never labelled two ways. The demo said
// "Sign-in" where the API said "Sign-in or password"; a page said "Device" where another said "Computer or phone".
// It reads every object literal in the web (the demo included) and the API whose keys are all enum values (SIGN_IN,
// ON_LEAVE…) and whose values are words, and compares two maps when they share at least 3 values and agree on at least
// half of them: maps of one family. A value they then label differently (ignoring case) fails, unless KNOWN lists it.
// KNOWN is a ratchet: an entry no longer seen fails too, so it is removed once the words agree. Never add to it to let a
// new difference in; give the new map the words the others use. Maps of a different family that happen to agree (keyword
// lists, count keys) go in NOT_LABELS.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

const apps = join(import.meta.dirname, '..', '..', '..');
const ROOTS = [join(apps, 'web', 'src'), join(apps, 'api', 'src')];
const ENUM = /^[A-Z][A-Z0-9_]+$/;
// A value that is itself a code (GOOGLE_WORKSPACE, or the key again) makes the map a lookup, not labels; IT or VIN are words.
const isCode = (key: string, value: string) => /^[A-Z0-9]+_[A-Z0-9_]+$/.test(value) || (value === key && /^[A-Z0-9]{4,}$/.test(value));

/** Maps that share enum keys with label maps but hold something else ("file name", as in the failure message). */
const NOT_LABELS = new Set([
  'api/src/modules/updates/help-words.ts WORDS', // the keywords that sort a message, not labels
  'api/src/modules/dispatch/member-list.ts COUNT_KEYS', // the answer's field names
]);

/**
 * Known differences, each [value, ...its labels]. Open and Later ones are rows in docs/workflow/review-log.md (Dec 18,
 * check 6). A stale entry fails here; an added one doesn't, so a reviewer checks any line added to this list.
 */
const KNOWN: [string, ...string[]][] = [
  // Open: closed help requests worded four ways (IT tasks, help ticket, Reports, what Co-driver reads).
  ['AUTO', 'Closed for no answer', 'Closed by itself: no answer for 3 business days', 'Closed: no answer'],
  ['MANAGER', 'Ask your manager', 'Told to ask their manager'],
  // Open: IT tasks' table says the short kind, Needs you and the morning plan the long one.
  ['SIGN_IN', 'Sign-in', 'Team lead sign-in'],
  ['SUSPEND', 'Suspend', 'Suspend for leave'],
  ['RESTORE', 'Restore', 'Restore after leave'],
  ['HELP', 'Help request', 'Help requests'], // a tab of guides is plural: as meant
  // Open: a claim's kind worded three ways (claims, Reports, Co-driver for claims); a report's kind says Accident.
  ['OWN_EQUIPMENT', 'Our truck', 'Our truck or trailer', 'Our equipment'],
  ['AUTO_LIABILITY', 'Auto liability', 'Accident', 'auto liability (an accident)'],
  // Later: Claude's certainty for claims vs IT's possible requests.
  ['MEDIUM', 'likely', 'fairly sure'],
  // Later: the two Stopped lines of Co-driver (claims kept section 80's, IT has section 81's).
  ['STOPPED', 'Stopped. If Claude hadn’t answered yet, this question doesn’t count.', 'Stopped. If no part of the answer had shown yet, this question doesn’t count.'],
  // Later: Google's first two connection steps, "in" vs "across" the domain.
  ['READ_USERS', 'Read users in the domain', 'Read users across the domain'],
  // Later: the top bar search says Awaiting review for both, the badge says which.
  ['SUBMITTED', 'Submitted', 'Awaiting review'],
  ['RESUBMITTED', 'Resubmitted', 'Awaiting review'],
  // Later: an IT task's name vs what the dispatcher's History says it was for.
  ['GOOGLE_WORKSPACE', 'Google Workspace', 'company email'],
  ['RINGCENTRAL', 'RingCentral', 'RingCentral number'],
  ['SMS', 'SMS', 'texting'],
  // Later: Add existing drivers' preview says DL where the driver's page says Regular license (DL).
  ['DL', 'Regular license (DL)', 'DL'],
  // Short forms where space is tight, as meant: Ready for the road steps on Safety home and in the timeline.
  ['ACKNOWLEDGEMENT', 'Acknowledgement', 'Driver and Contractor Acknowledgement'],
  ['PERMITS', 'Permits', 'Permits in the truck'],
  ['SAMSARA', 'Samsara camera', 'Samsara camera and ELD'],
  ['BINDER', 'Truck binder and accident kit', 'Binder and accident kit'],
  ['REGISTRATION', 'truck registration', 'registration'],
  ['CLEARINGHOUSE', 'Clearinghouse query', 'Clearinghouse pre-employment query'],
  ['INSPECTION', 'Inspection', 'Yearly inspection'],
  ['NM', 'New Mexico weight distance', 'New Mexico'], // permitShort beside permitLabels
  ['OR', 'Oregon weight-mile', 'Oregon'],
  ['FORWARD', 'Forwarded', 'Forwarded to the bot'],
  ['PRIVATE', 'Private chat', 'Private chat with the bot'],
  // Role names: the badge's full name, compact where a role is one column of many.
  ['SYSTEM_ADMIN', 'System administrator', 'Administrator'],
  ['IT_SPECIALIST', 'IT specialist', 'IT'],
  ['INSURANCE_CLAIMS_MANAGER', 'Insurance and claims manager', 'Claims manager'],
  // Different families with the same values: what Claude reads about a step, events vs statuses.
  ['PENDING', 'Pending', 'not started'],
  ['COMPLETED', 'Completed', 'done'],
  ['APPLYING', 'Applying', 'Filling in the application'],
  ['LEFT', 'Left', 'Marked as left'],
];

type LabelMap = { where: string; name: string; labels: Record<string, string> };

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function labelMaps(): LabelMap[] {
  const maps: LabelMap[] = [];
  for (const file of ROOTS.flatMap(sources)) {
    const where = relative(apps, file).split(sep).join('/');
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node) => {
      if (ts.isObjectLiteralExpression(node) && node.properties.length >= 2) {
        const labels: Record<string, string> = {};
        const all = node.properties.every(property => {
          if (!ts.isPropertyAssignment(property) || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) || !ENUM.test(property.name.text)) return false;
          // A label, or a label first in a tuple (['Cleared', 'success']).
          const value = ts.isArrayLiteralExpression(property.initializer) ? property.initializer.elements[0] : property.initializer;
          if (!value || !(ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) || isCode(property.name.text, value.text)) return false;
          labels[property.name.text] = value.text;
          return true;
        });
        if (all) {
          let owner: ts.Node | undefined = node.parent;
          while (owner && !ts.isVariableDeclaration(owner) && !ts.isSourceFile(owner)) owner = owner.parent;
          const name = owner && ts.isVariableDeclaration(owner) ? owner.name.getText() : '(inline)';
          if (!NOT_LABELS.has(`${where} ${name}`)) maps.push({ where: `${where}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, name, labels });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return maps;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const known = (value: string, a: string, b: string) =>
  KNOWN.findIndex(([key, ...labels]) => key === value && labels.some(label => same(label, a)) && labels.some(label => same(label, b)));

describe('label maps agree', () => {
  const maps = labelMaps();
  const used = new Set<number>();
  const found: string[] = [];
  for (let i = 0; i < maps.length; i++) for (let j = i + 1; j < maps.length; j++) {
    const [a, b] = [maps[i], maps[j]];
    const shared = Object.keys(a.labels).filter(value => value in b.labels);
    if (shared.length < 3) continue;
    const differ = shared.filter(value => !same(a.labels[value], b.labels[value]));
    if (shared.length - differ.length < Math.max(2, shared.length / 2)) continue; // not one family (labels vs hints, tones…)
    for (const value of differ) {
      const index = known(value, a.labels[value], b.labels[value]);
      if (index >= 0) used.add(index);
      else found.push(`${value}: "${a.labels[value]}" (${a.name}, ${a.where}) vs "${b.labels[value]}" (${b.name}, ${b.where})`);
    }
  }

  it('finds the label maps (the scan still reads the code)', () => {
    assert.ok(maps.length > 150, `only ${maps.length} maps found`);
    assert.ok(maps.some(map => map.where.startsWith('web/src/demo/')) && maps.some(map => map.where.startsWith('api/src/')));
  });
  it('labels each value one way within a family of maps', () => {
    assert.deepEqual(found, [], `The same value is labelled two ways. Use the words the other maps use:\n${found.join('\n')}`);
  });
  it('keeps no known difference that is gone (the allow-list only shrinks)', () => {
    const stale = KNOWN.filter((_, index) => !used.has(index)).map(([key, ...labels]) => `${key}: ${labels.join(' / ')}`);
    assert.deepEqual(stale, [], `These differences are gone: remove them from KNOWN:\n${stale.join('\n')}`);
  });
});
