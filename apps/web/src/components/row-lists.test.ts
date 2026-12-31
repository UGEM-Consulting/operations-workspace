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
const PRESS = /<\w*(Button|Menu|CopyIcon|ContactCell|Renewal)\b|\bcheckIt\(|onClick=|`?(tel|mailto):|telHref\(/;
const TICKS = /<Checkbox\b|type="checkbox"/;

const property = (object: ts.ObjectLiteralExpression, name: string) => object.properties.find(item => item.name?.getText() === name);
const attribute = (element: ts.JsxElement | ts.JsxSelfClosingElement, name: string) =>
  (ts.isJsxElement(element) ? element.openingElement : element).attributes.properties.some(item => item.name?.getText() === name);

/** What is wrong with the lists in this source, and how many lists with rows that open it has. */
function check(text: string, file = 'list.tsx') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), problems: string[] = [];
  let lists = 0;
  const at = (node: ts.Node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  function columns(list: ts.ArrayLiteralExpression) {
    const found: ts.ObjectLiteralExpression[] = [];
    const visit = (node: ts.Node) => { if (ts.isObjectLiteralExpression(node) && property(node, 'key') && property(node, 'cell')) found.push(node); else ts.forEachChild(node, visit); };
    ts.forEachChild(list, visit);
    if (!found.some(column => OPENS.test(column.getText()))) return found.length > 0;
    lists++;
    for (const column of found) {
      const cell = property(column, 'cell')!.getText();
      if (TICKS.test(cell)) problems.push(`${at(column)} rows with a tick box don't open`);
      if (PRESS.test(cell) && !property(column, 'quiet')) problems.push(`${at(column)} a column with something to press needs quiet`);
    }
    return true;
  }
  function item(li: ts.JsxElement) {
    if (!/data-row-link=/.test(li.getText())) return;
    lists++;
    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        if (attribute(node, 'data-row-quiet')) return;
        const tag = (ts.isJsxElement(node) ? node.openingElement : node).getText();
        if (TICKS.test(tag)) problems.push(`${at(node)} rows with a tick box don't open`);
        if (PRESS.test(tag)) problems.push(`${at(node)} something to press in a row that opens needs data-row-quiet around it`);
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
    // It still finds the lists: a change that hides them from this test fails here.
    const lists = results.reduce((sum, result) => sum + result.lists, 0);
    assert.ok(lists >= 28, `found only ${lists} lists with rows that open`);
  });
  it('sees a button, a menu, a contact link and a tick box left unmarked', () => {
    const table = (cell: string, more = '') => check(`const a = <Table columns={[{ key: 'n', cell: r => <Link data-row-link="" href="/a">A</Link> }, ...(x ? [{ key: 'b', ${more} cell: r => ${cell} }] : [])]} />`).problems.length;
    for (const cell of ['<Button>Edit</Button>', '<DropdownMenu />', '<a href={`tel:${r.phone}`}>Call</a>', '<ViewDocumentButton />', '<Checkbox />']) assert.equal(table(cell), 1, cell);
    assert.equal(table('<Button>Edit</Button>', 'quiet: true,'), 0);
    assert.equal(table('<Badge label="Open" />'), 0);
    const row = (group: string) => check(`const a = <li><Link data-row-link="" href="/a">A</Link><div ${group}><Button>Edit</Button></div></li>`).problems.length;
    assert.equal(row(''), 1); assert.equal(row('data-row-quiet=""'), 0);
  });
});
