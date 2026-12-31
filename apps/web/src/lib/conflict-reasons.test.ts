// A 409 with a reason is a refusal, not a version conflict (review log, check 5's web part). The web read section 82's
// new 409s as "changed in another tab", and S75/S76 had the same trouble. This test reads the code, not the pages:
//  1. every 409 the API sends with a `reason` (new ConflictException({ reason… })) is listed in REASON_CODES below, so a
//     new code fails here until someone has checked the web pages that call its routes;
//  2. a web file that branches on a 409 (kind === 'conflict' or status === 409) and calls a route of an API module that
//     sends reason codes must check error.reason?.code first, or be in REVIEWED: checked to show the server's own
//     words for any 409 (errorMessage) and only reload, which is right for a refusal too, or to call only routes with plain 409s.
// Routes come from the API's @Controller/@Get/@Post… decorators (a module is the unit); a page's calls from the path
// literals in its file. Not covered: a path built from a variable; a reason held in a variable rather than written in the
// ConflictException; the check is per file, so a file that reads one code passes its other 409 handlers too (a reviewer
// checks a new code against each of them); and the previous release's web (the deploy-overlap sheet still asks for that).
// An API change to a 409 reason runs this web test too: npm test --workspace=@operations/web.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

const apps = join(import.meta.dirname, '..', '..', '..');
const api = join(apps, 'api', 'src');
const web = join(apps, 'web', 'src');

/** Every 409 reason code the API sends, by file. A new one: check each web page that calls its routes reads the code. */
const REASON_CODES: Record<string, string[]> = {
  // Section 92: read by features/users/secure-dialogs.tsx (all three) and Staff accounts' Reset password (PASSWORD_JUST_MADE).
  'api/src/modules/auth/admin-password.ts': ['PASSWORD_JUST_MADE'],
  // Section 92 slice 3, Unlock: read by features/users/locks.tsx.
  'api/src/modules/auth/administration.ts': ['ACCOUNT_OFF'],
  // Unlink Google: read by features/users/secure-dialogs.tsx.
  'api/src/modules/auth/google-sign-in.ts': ['NOT_LINKED'],
  'api/src/modules/auth/mfa.service.ts': ['CODES_LOCKED', 'NOTHING_LOCKED'],
  'api/src/modules/auth/secure-account.ts': ['NO_TWO_STEP', 'PASSWORD_REPLACED'],
  'api/src/modules/dispatch/shared-accounts.ts': ['PREVIOUS_OWNER'],
  // (computed): Google's own refusal code, passed on. GROUP_*, HTTP_409, NOT_ACTIVE, NOT_DISPATCHER and OTHER_DOMAIN: the Dispatch
  // group route (section 83), read only by GoogleGroupButton in features/google/actions.tsx, which shows the server's words for any
  // failure and refreshes, never a version conflict.
  'api/src/modules/google/google-actions.ts': ['(computed)', 'ALIAS', 'ALREADY_ACTIVE', 'BACK', 'BY_HAND', 'EXISTS', 'GROUP_MANAGER', 'GROUP_NESTED', 'GROUP_NOT_MANAGER', 'GROUP_OFF', 'HTTP_409', 'MOVING', 'NOT_ACTIVE', 'NOT_CLOSED', 'NOT_DISPATCHER', 'NOT_FOUND', 'NO_RECEIVER', 'NO_TRANSFER', 'OTHER_DOMAIN', 'RELOAD', 'RESTORE_BY_HAND', 'TRANSFER_FAILED', 'UNKNOWN'],
  'api/src/modules/insurance/claim-video-uploads.ts': ['NOT_FINISHED', 'UPLOAD_ENDED', 'VIDEO_LIMIT'],
  'api/src/modules/insurance/claims-co-driver.ts': ['IN_CLAIM', 'NOT_A_CLAIM', 'NO_WORDS', 'ON_HOLD'],
  'api/src/modules/insurance/claims.ts': ['ON_HOLD'],
  // Section 81 slice 6: Co-driver for staff is off (also DAILY and MONTH, written in a ternary the scan doesn't see); all read by
  // features/co-driver/staff-co-driver.tsx, which checks the code first.
  // Section 95: read by features/it/accounts.tsx (Update offers Reload).
  'api/src/modules/company-accounts/account-requests.ts': ['RELOAD'],
  'api/src/modules/it/co-driver-staff.ts': ['OFF'],
  // Section 95: read by features/it/help-ticket.tsx (shows the latest, keeps what was typed) and the board in help-actions.tsx.
  'api/src/modules/it/help.ts': ['RELOAD'],
  'api/src/modules/it/it.service.ts': ['RELOAD'],
  'api/src/modules/load-boards/requests.ts': ['RELOAD'],
  'api/src/modules/onboarding/onboarding.service.ts': ['ALREADY_HERE', 'ALREADY_HERE_EXPECTED', 'PHONE_ON_FILE', 'SUBMIT_LOCKED'],
  // Section 104: LINK_USED is read by features/sign-up/sign-up-page.tsx; the other two come with the Sign-ups card.
  'api/src/modules/users/sign-ups.service.ts': ['ALREADY_ENDED', 'JUST_USED', 'LINK_USED'],
  // Section 89: the field of Add an MC's RingCentral account the refusal is about; features/ringcentral/connections.tsx shows it there. REMOVED: it goes back to the list, which says so.
  'api/src/modules/ringcentral/ringcentral-connections.ts': ['CLIENT_ID', 'MC', 'REMOVED'],
};

/** Web files reviewed (Dec 18): their 409 handling is right for a refusal too, or their 409 comes from a route that sends no code. */
const REVIEWED: Record<string, string> = {
  'web/src/lib/client-api.ts': 'makes every 409 an ApiError with the server’s message and its reason, for the pages to read',
  'web/src/app/(workspace)/dispatch/dispatchers/[id]/paperwork/page.tsx': 'GET onboarding/applications/:id: its 409 (not ready) carries no code',
  'web/src/app/(workspace)/onboarding/applications/[id]/page.tsx': 'GET onboarding/applications/:id: its 409 (not sent yet) carries no code',
  'web/src/features/insurance/new-claim-page.tsx': 'GET claim-reports/:id/start: its 409 (report handled) carries no code',
  // Dec 19 (section 81 slice 6 made the it module send codes): these call only IT routes whose 409s carry no code.
  'web/src/features/co-driver/co-driver.tsx': 'IT’s Co-driver and it/guides: a 409 there carries no code (shows the server’s words or reads the guide again); Co-driver for staff’s codes are read in staff-co-driver.tsx',
  'web/src/features/settings/help-settings.tsx': 'settings/help: its 409 (changed meanwhile) carries no code; shows the server’s words and refreshes',
  // Dec 31 (section 104 made the users module send codes, for its sign-up links only).
  'web/src/features/users/user-management.tsx': 'users and users/:id: their 409s carry no code; shows the server’s words and, for a hand-over, reads the open records again',
  'web/src/features/google/connections.tsx': 'shows the server’s words (errorMessage) and refreshes',
  'web/src/features/google/compare.tsx': 'google/known and accounts-register/mailboxes send no code; shows the server’s words, for the mark with only Close, and refreshes; the group button’s refusals show the server’s words',
  'web/src/features/google/settings.tsx': 'shows the server’s words (errorMessage) and refreshes',
  'web/src/features/it/accounts-register.tsx': 'accounts-register’s 409s and 404 carry no code: each means it changed meanwhile (or, for a mailbox, Confirm it’s off, Close the record and Keep it on, shows the server’s words); takes the save button away and refreshes',
  'web/src/features/it/follow-ups.tsx': 'Google calls show the server’s words; only Mark as done reads a 409 as already done, and its route sends no code',
  'web/src/features/ringcentral/compare.tsx': 'ringcentral/known and accounts-register/mailboxes send no code (only ringcentral/connections does); shows the server’s words (errorMessage) and refreshes',
  'web/src/features/onboarding/invitations.tsx': 'shows the server’s words (errorMessage) and reloads the rows',
};

const where = (file: string) => relative(apps, file).split(sep).join('/');
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const moduleOf = (file: string) => /api\/src\/modules\/([^/]+)\//.exec(where(file))?.[1];

/** File → the reason codes its ConflictExceptions carry ('(computed)' when the code isn't a literal). */
function reasonCodes(): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const file of sources(api)) {
    const source = parse(file);
    const visit = (node: ts.Node) => {
      if (ts.isNewExpression(node) && node.expression.getText() === 'ConflictException' && node.arguments?.[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
        const reason = node.arguments[0].properties.find(property => property.name?.getText() === 'reason');
        if (reason) {
          const codes: string[] = [];
          const literal = (inner: ts.Node) => { if (ts.isStringLiteral(inner)) codes.push(inner.text); ts.forEachChild(inner, literal); };
          if (ts.isPropertyAssignment(reason)) literal(reason.initializer);
          (found[where(file)] ??= []).push(...(codes.length ? codes : ['(computed)']));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return Object.fromEntries(Object.entries(found).sort().map(([file, codes]) => [file, [...new Set(codes)].sort()]));
}

/** Every API route as a pattern of segments (':' for a parameter), with the module of its controller. */
function routes(): { segments: string[]; module: string }[] {
  const list: { segments: string[]; module: string }[] = [];
  const arg = (decorator: ts.Decorator) => {
    const call = decorator.expression;
    if (!ts.isCallExpression(call)) return null;
    const first = call.arguments[0];
    return { name: call.expression.getText(), path: first && ts.isStringLiteral(first) ? first.text : '' };
  };
  for (const file of sources(api)) {
    const owner = moduleOf(file);
    if (!owner) continue;
    const source = parse(file);
    for (const statement of source.statements) {
      if (!ts.isClassDeclaration(statement)) continue;
      const controller = ts.getDecorators(statement)?.map(arg).find(found => found?.name === 'Controller');
      if (!controller) continue;
      for (const member of statement.members) {
        for (const decorator of ts.getDecorators(member as ts.HasDecorators) ?? []) {
          const method = arg(decorator);
          if (!method || !/^(Get|Post|Put|Patch|Delete)$/.test(method.name)) continue;
          list.push({ segments: [controller.path, method.path].join('/').split('/').filter(Boolean), module: owner });
        }
      }
    }
  }
  return list;
}

/** The API modules a web file calls, from its path literals ('google/connections/${id}/test' → google). */
function modulesCalled(text: string, table: { segments: string[]; module: string }[]): Set<string> {
  const called = new Set<string>();
  for (const match of text.matchAll(/['`]([a-z][a-z0-9-]*(?:\/[^'`\s]*)?)['`]/g)) {
    const segments = match[1].split('?')[0].replace(/\$\{[^}]*\}/g, ':').split('/').filter(Boolean);
    for (const route of table) {
      if (route.segments.length === segments.length && route.segments.every((part, i) => part.startsWith(':') || segments[i] === ':' || part === segments[i])) called.add(route.module);
    }
  }
  return called;
}

describe('a 409 with a reason is read as a refusal, not a version conflict', () => {
  const codes = reasonCodes();
  it('lists every 409 reason code the API sends (a new one: check the pages that call it, then add it here)', () => {
    assert.deepEqual(codes, REASON_CODES);
  });

  const table = routes();
  const sendCodes = new Set(Object.keys(codes).map(file => /modules\/([^/]+)\//.exec(file)?.[1]).filter((module): module is string => !!module));
  const unread: string[] = [];
  const reviewed = new Set<string>();
  for (const file of sources(web)) {
    const text = readFileSync(file, 'utf8');
    if (!/\bkind\s*===\s*'conflict'|\bstatus\s*===\s*409\b/.test(text)) continue;
    const reached = [...modulesCalled(text, table)].filter(module => sendCodes.has(module)).sort();
    if (!reached.length || /\breason\??\.code\b/.test(text)) continue;
    if (where(file) in REVIEWED) { reviewed.add(where(file)); continue; }
    unread.push(`${where(file)} reaches ${reached.join(', ')}`);
  }

  it('finds the routes and the pages that handle a 409 (the scan still reads the code)', () => {
    assert.ok(table.length > 200, `only ${table.length} routes found`);
    assert.ok(Object.keys(codes).length > 3, 'no reason codes found');
  });
  it('checks the code first wherever a 409 can be a refusal', () => {
    assert.deepEqual(unread, [], `These handle a 409 as a conflict but call modules that send reason codes. Check error.reason?.code first, or add them to REVIEWED once checked that they show the server's words for any 409 and only reload, or call only routes with plain 409s:\n${unread.join('\n')}`);
  });
  it('keeps no reviewed file that no longer needs it', () => {
    assert.deepEqual(Object.keys(REVIEWED).filter(file => !reviewed.has(file)), []);
  });
});
