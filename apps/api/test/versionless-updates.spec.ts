// Review log check 2, part 2: every PATCH or PUT route whose body DTO has no `version` field, against a checked-in allow-list
// (a ratchet, like the style baseline). A new versionless update fails here until a reviewer confirms it needs no version and adds
// it to versionless-updates.json with the reason; a route that gains a version must leave the list. Read from the source with
// the TypeScript parser, so it needs no database and runs with the unit tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
const allowed: unknown = JSON.parse(readFileSync(join(__dirname, 'versionless-updates.json'), 'utf8'));

const SRC = join(__dirname, '..', 'src');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [join(dir, entry.name)] : []);

interface Dto { members: Set<string>; parents: string[] }
const decorators = (node: ts.Node) => (ts.canHaveDecorators(node) ? ts.getDecorators(node) ?? [] : []);
const call = (decorator: ts.Decorator) => ts.isCallExpression(decorator.expression) && ts.isIdentifier(decorator.expression.expression)
  ? { name: decorator.expression.expression.text, args: decorator.expression.arguments } : null;
const path = (args: ts.NodeArray<ts.Expression> | undefined) => args?.[0] && ts.isStringLiteralLike(args[0]) ? args[0].text : '';
/** Class names in an extends clause: `extends A`, `extends PartialType(A)`, `extends IntersectionType(A, B)`. */
const named = (expression: ts.Expression): string[] => ts.isIdentifier(expression) ? [expression.text]
  : ts.isCallExpression(expression) ? expression.arguments.flatMap(named) : [];

function scan() {
  const dtos = new Map<string, Dto>(), defined = new Map<string, number>(), routes: { route: string; dto: string; where: string }[] = [];
  for (const file of files(SRC)) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isClassDeclaration(node) && node.name) {
        const members = new Set(node.members.flatMap(member => member.name && ts.isIdentifier(member.name) ? [member.name.text] : []));
        const parents = (node.heritageClauses ?? []).filter(clause => clause.token === ts.SyntaxKind.ExtendsKeyword).flatMap(clause => clause.types.flatMap(type => named(type.expression)));
        dtos.set(node.name.text, { members, parents });
        defined.set(node.name.text, (defined.get(node.name.text) ?? 0) + 1);
        const controller = decorators(node).map(call).find(found => found?.name === 'Controller');
        if (controller) for (const member of node.members) {
          if (!ts.isMethodDeclaration(member)) continue;
          const verb = decorators(member).map(call).find(found => found?.name === 'Patch' || found?.name === 'Put');
          if (!verb) continue;
          const body = member.parameters.find(parameter => decorators(parameter).some(decorator => call(decorator)?.name === 'Body'));
          const dto = body?.type && ts.isTypeReferenceNode(body.type) && ts.isIdentifier(body.type.typeName) ? body.type.typeName.text : '(no body)';
          const url = ['/api', path(controller.args), path(verb.args)].filter(Boolean).join('/').replace(/\/+/g, '/');
          routes.push({ route: `${verb.name.toUpperCase()} ${url}`, dto, where: relative(join(SRC, '..'), file).replace(/\\/g, '/') });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  const hasVersion = (name: string, seen = new Set<string>()): boolean => {
    const dto = dtos.get(name);
    if (!dto || seen.has(name)) return false;
    seen.add(name);
    return dto.members.has('version') || dto.parents.some(parent => hasVersion(parent, seen));
  };
  return routes.map(route => ({ ...route, versioned: hasVersion(route.dto), sameName: (defined.get(route.dto) ?? 0) > 1 }));
}

describe('PATCH and PUT routes without a version (ratchet)', () => {
  const routes = scan();
  const list = allowed as Record<string, string>;
  const versionless = routes.filter(route => !route.versioned);

  it('finds the update routes', () => {
    // Guards the scanner itself: a parser change that finds nothing would pass every check below.
    expect(routes.length).toBeGreaterThan(30);
    expect(routes.find(route => route.route === 'PATCH /api/it/guides')).toMatchObject({ dto: 'GuideSaveDto', versioned: true });
  });

  it('reads each body by a class name defined once, so another file’s class can’t answer for it', () => {
    // The scan finds DTOs by name; a second class of the same name (HoldDto, KeywordTryDto exist twice) could pass a versionless body.
    expect(routes.filter(route => route.sameName).map(route => `${route.route} ${route.dto} (${route.where})`)).toEqual([]);
  });

  it('has no new versionless update: each needs a reviewer’s reason in versionless-updates.json', () => {
    const fresh = versionless.filter(route => !(`${route.route} ${route.dto}` in list)).map(route => `${route.route} ${route.dto} (${route.where})`);
    expect(fresh).toEqual([]);
  });

  it('lists only routes still versionless, so the list only shrinks', () => {
    const now = new Set(versionless.map(route => `${route.route} ${route.dto}`));
    expect(Object.keys(list).filter(key => !now.has(key))).toEqual([]);
  });

  it('gives a reason for every route on the list', () => {
    expect(Object.entries(list).filter(([, reason]) => typeof reason !== 'string' || reason.trim().length < 10).map(([key]) => key)).toEqual([]);
  });
});
