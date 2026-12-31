// Lists whose rows open (section 103) are marked right (review log, S103-27). It reads every table and list with a
// data-row-link link: a column or group that holds buttons, a menu, Copy or contact links must be quiet, so a press that
// just misses one doesn't leave the page; and rows with a tick box must not open.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, it } from 'node:test';
import ts from 'typescript';

const src = join(import.meta.dirname, '..');
/** The link itself, or the cell that draws it. */
const OPENS = /data-row-link=|<NameCell\b/;
/** Something to press: a component named for it, a handler, or a contact link. */
const PRESS = /<\w*(Button|Menu|CopyIcon|ContactCell|Renewal)\b|<button\b|onClick=|\b(tel|mailto):|telHref\(/;
const TICKS = /<Checkbox\b|type="checkbox"/;
/** Right though this reading can't tell. */
const KNOWN: Record<string, string> = {
  'app/(workspace)/it/tasks/page.tsx person': 'only a team lead sign-in has buttons here, and it has no link, so its row does not open',
  'app/(workspace)/it/tasks/page.tsx progress': 'the same buttons on a computer',
};
/** Draws a cell of other lists, and has none itself. */
const NO_LIST = ['features/dispatch/glance.tsx'];

const property = (object: ts.ObjectLiteralExpression, name: string) => object.properties.find(item => item.name?.getText() === name);
const attributes = (element: ts.JsxElement | ts.JsxSelfClosingElement) => (ts.isJsxElement(element) ? element.openingElement : element).attributes.properties.filter(ts.isJsxAttribute);
const tagName = (element: ts.JsxElement | ts.JsxSelfClosingElement) => (ts.isJsxElement(element) ? element.openingElement : element).tagName.getText();
const isElement = (node: ts.Node): node is ts.JsxElement | ts.JsxSelfClosingElement => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
const each = (node: ts.Node, see: (child: ts.Node) => void) => { const visit = (child: ts.Node) => { see(child); ts.forEachChild(child, visit); }; ts.forEachChild(node, visit); };

/** What is wrong with the lists in this source, and how many lists with rows that open it has. */
function check(text: string, file = 'list.tsx') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), problems: string[] = [];
  let lists = 0;
  const at = (node: ts.Node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  // This file's own helpers and components by name: a column kept in a const, a cell or a button drawn by a function.
  const own = new Map<string, ts.Node>(), uses: (ts.JsxElement | ts.JsxSelfClosingElement)[] = [];
  each(source, node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) own.set(node.name.text, node.initializer);
    if (ts.isFunctionDeclaration(node) && node.name) own.set(node.name.text, node);
    if (isElement(node)) uses.push(node);
  });
  /** The node's text with that of the helpers it calls. */
  const full = (node: ts.Node, seen = new Set<string>()): string => {
    let words = node.getText();
    const add = (name: string) => { const helper = own.get(name); if (helper && !seen.has(name)) { seen.add(name); words += full(helper, seen); } };
    const see = (child: ts.Node) => { if (ts.isCallExpression(child) && ts.isIdentifier(child.expression)) add(child.expression.text); };
    see(node); each(node, see);
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.initializer)) add(node.initializer.text);
    return words;
  };
  function columns(list: ts.ArrayLiteralExpression) {
    const found: ts.ObjectLiteralExpression[] = [];
    const visit = (node: ts.Node) => {
      const named = ts.isIdentifier(node) && node.parent === list ? own.get(node.text) : undefined, column = named ?? node;
      if (ts.isObjectLiteralExpression(column) && property(column, 'key') && property(column, 'cell')) found.push(column); else ts.forEachChild(node, visit);
    };
    ts.forEachChild(list, visit);
    if (!found.some(column => OPENS.test(full(property(column, 'cell')!)))) return found.length > 0;
    lists++;
    for (const column of found) {
      const cell = full(property(column, 'cell')!), quiet = property(column, 'quiet')?.getText(), key = property(column, 'key')!.getText().replace(/^key:\s*|'/g, '');
      if (TICKS.test(cell)) problems.push(`${at(column)} rows with a tick box don't open`);
      if (PRESS.test(cell) && (!quiet || quiet === 'quiet: false') && !KNOWN[`${file} ${key}`]) problems.push(`${at(column)} a column with something to press needs quiet`);
    }
    return true;
  }
  function item(li: ts.JsxElement) {
    // The li of a component that is given the link: what it is given (its actions) counts as if written in it.
    let owner: ts.Node = li;
    while (owner.parent && !ts.isFunctionDeclaration(owner)) owner = owner.parent;
    const name = ts.isFunctionDeclaration(owner) ? owner.name?.text : undefined;
    const given = uses.filter(use => tagName(use) === name && attributes(use).some(prop => OPENS.test(prop.getText()))).flatMap(attributes);
    if (!/data-row-link=/.test(li.getText()) && !given.length) return;
    lists++;
    const visit = (node: ts.Node) => {
      if (isElement(node)) {
        if (attributes(node).some(prop => prop.name.getText() === 'data-row-quiet')) return;
        const tag = (ts.isJsxElement(node) ? node.openingElement : node).getText();
        if (TICKS.test(tag)) problems.push(`${at(node)} rows with a tick box don't open`);
        if (PRESS.test(tag)) problems.push(`${at(node)} something to press in a row that opens needs data-row-quiet around it`);
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isIdentifier(node.expression)) {
        const prop = node.expression.text;
        if (given.some(item => item.name.getText() === prop && PRESS.test(item.getText()))) problems.push(`${at(node)} ${prop} has something to press and needs data-row-quiet around it`);
      }
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(li, visit);
  }
  const visit = (node: ts.Node) => {
    if (ts.isArrayLiteralExpression(node) && columns(node)) return;
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'li') item(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { problems, lists };
}

describe('lists whose rows open (section 103)', () => {
  it('mark their buttons quiet and have no tick boxes', () => {
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.tsx'));
    const results = files.map(file => check(readFileSync(join(src, file), 'utf8'), relative(src, join(src, file)).split(sep).join('/')));
    assert.deepEqual(results.flatMap(result => result.problems), []);
    // Every file with a mark has a list this can read, so none is passed over in silence.
    const marked = files.map((file, index) => ({ file: relative(src, join(src, file)).split(sep).join('/'), lists: results[index].lists, text: readFileSync(join(src, file), 'utf8') })).filter(({ text }) => OPENS.test(text));
    assert.deepEqual(marked.filter(({ file, lists }) => !lists && !NO_LIST.includes(file)).map(({ file }) => file), []);
  });
  it('the phone’s Call, Email and Telegram, drawn for other lists, are in a quiet group', () => {
    const strip = readFileSync(join(src, NO_LIST[0]), 'utf8'), quiet = strip.indexOf('data-row-quiet=""'), end = strip.indexOf('</span>}', strip.indexOf('t.me', quiet));
    assert.ok(quiet > 0 && end > quiet);
    assert.match(strip.slice(quiet, end), /tel|telHref/); assert.match(strip.slice(quiet, end), /mailto:/); assert.match(strip.slice(quiet, end), /t\.me/);
  });
  it('sees a button, a menu, a contact link and a tick box left unmarked', () => {
    const table = (cell: string, more = '') => check(`const a = <Table columns={[{ key: 'n', cell: r => <Link data-row-link="" href="/a">A</Link> }, ...(x ? [{ key: 'b', ${more} cell: r => ${cell} }] : [])]} />`).problems.length;
    for (const cell of ['<Button>Edit</Button>', '<DropdownMenu />', '<a href={`tel:${r.phone}`}>Call</a>', '<ViewDocumentButton />', '<Checkbox />']) assert.equal(table(cell), 1, cell);
    assert.equal(table('<Button>Edit</Button>', 'quiet: true,'), 0);
    assert.equal(table('<Button>Edit</Button>', 'quiet: false,'), 1);
    assert.equal(table('<Badge label="Open" />'), 0);
    const row = (group: string) => check(`const a = <li><Link data-row-link="" href="/a">A</Link><div ${group}><Button>Edit</Button></div></li>`).problems.length;
    assert.equal(row(''), 1); assert.equal(row('data-row-quiet=""'), 0);
  });
  it('follows a column, a button and a link kept in this file’s own helpers', () => {
    const named = (quiet: string) => check(`const name = { key: 'n', cell: r => link(r) }; const link = r => <Link data-row-link="" href="/a">A</Link>; const edit = r => <Button>Edit</Button>;
      const a = <Table columns={[name, { key: 'b', ${quiet} cell: r => edit(r) }]} />`);
    assert.deepEqual([named('').lists, named('').problems.length, named('quiet: true,').problems.length], [1, 1, 0]);
    const row = (group: string) => check(`function Row({ name, actions }) { return <li>{name}<div ${group}>{actions}</div></li>; }
      const a = <Row name={<Link data-row-link="" href="/a">A</Link>} actions={<Button>Edit</Button>} />`);
    assert.deepEqual([row('').lists, row('').problems.length, row('data-row-quiet=""').problems.length], [1, 1, 0]);
  });
});
