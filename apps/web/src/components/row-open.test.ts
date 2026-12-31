import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRowOpener, focusBack, rowLink } from './row-open.ts';

// A small stand-in for the page: elements with a tag, attributes and children, enough for the selectors row-open.ts uses.
class El {
  parentElement: El | null = null;
  clicked = 0; focused = 0; href = '';
  tag: string; attributes: Record<string, string>; children: El[];
  constructor(tag: string, attributes: Record<string, string> = {}, children: El[] = []) {
    this.tag = tag; this.attributes = attributes; this.children = children;
    for (const child of children) child.parentElement = this;
    this.href = attributes.href ?? '';
  }
  matches(selector: string) {
    return selector.split(',').some(one => { const [, tag, name, value] = /^([a-z]*)(?:\[([a-z-]+)(?:="([^"]*)")?\])?$/.exec(one.trim())!;
      return (!tag || tag === this.tag) && (!name || (name in this.attributes && (value === undefined || this.attributes[name] === value))); });
  }
  closest(selector: string): El | null { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  querySelector(selector: string): El | null { for (const child of this.children) { const found = child.matches(selector) ? child : child.querySelector(selector); if (found) return found; } return null; }
  contains(other: unknown): boolean { return other === this || this.children.some(child => child.contains(other)); }
  click() { this.clicked++; }
  focus() { this.focused++; }
}
const link = () => new El('a', { href: '/teams/1', 'data-row-link': '' }, [new El('span')]);
const press = (target: unknown, more: object = {}) => ({ target, button: 0, detail: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false, stopped: false, preventDefault() { this.stopped = true; }, ...more });
function page() {
  const name = link(), plain = new El('td'), badge = new El('span'), button = new El('button'), beside = new El('td', { 'data-row-quiet': '' }, [button]);
  const fields = ['input', 'select', 'textarea', 'label', 'summary', 'form'].map(tag => new El(tag)), dialogText = new El('p'), roleButton = new El('span', { role: 'button' }), editable = new El('div', { contenteditable: '' });
  const windowText = new El('p'), menuItem = new El('span'), other = new El('a', { href: 'tel:1' });
  const row = new El('tr', {}, [new El('td', {}, [name]), plain, new El('td', {}, [badge]), new El('td', {}, [other]), beside, new El('td', {}, [new El('dialog', {}, [windowText]), new El('div', { role: 'menu' }, [menuItem])]),
    new El('td', {}, [...fields, new El('div', { role: 'dialog' }, [dialogText]), roleButton, editable])]);
  const table = new El('table', {}, [row, new El('tr', {}, [new El('td')])]);
  const tabs: string[] = [], state = { selected: false };
  const opener = createRowOpener({ selected: () => state.selected, newTab: href => tabs.push(href) });
  const full = (target: El, more: object = {}, from: El = target) => { opener.down(press(from, more)); opener.click(press(target, more)); };
  return { controls: [...fields, dialogText, roleButton, editable], name, plain, badge, button, beside, windowText, menuItem, other, row, table, tabs, state, opener, full };
}

describe('pressing a row (section 103)', () => {
  it('a plain cell and a status badge open the link, which gets the focus', () => {
    const p = page();
    p.full(p.plain); assert.equal(p.name.clicked, 1); assert.equal(p.name.focused, 1);
    p.full(p.badge); assert.equal(p.name.clicked, 2);
    assert.deepEqual(p.tabs, []);
  });
  it('the link itself, buttons, other links, fields, a quiet group, a window and a menu in the row are left alone', () => {
    const p = page();
    for (const target of [p.name, p.name.children[0], p.button, p.beside, p.other, p.windowText, p.menuItem, ...p.controls]) {
      p.full(target); assert.equal(p.name.clicked, 0, `${target.tag} ${JSON.stringify(target.attributes)}`);
    }
  });
  it('a row with no marked link opens nothing', () => {
    const p = page();
    p.full(p.table.children[1].children[0]);
    assert.equal(p.name.clicked, 0);
  });
  it('a list inside a row keeps to its own rows', () => {
    const inner = link(), innerText = new El('span'), outerText = new El('span'), outer = link();
    new El('li', {}, [outerText, new El('ul', {}, [new El('li', {}, [inner, innerText])])]);
    assert.equal(rowLink(innerText), inner);
    assert.equal(rowLink(outerText), null);
    const cell = new El('td'); new El('li', {}, [outer, new El('table', {}, [new El('tr', {}, [cell])])]);
    assert.equal(rowLink(cell), outer);
  });
  it('a list in a window drawn inside a row still opens its own rows', () => {
    const inner = link(), cell = new El('td');
    new El('tr', {}, [link(), new El('dialog', {}, [new El('tr', {}, [new El('td', {}, [inner]), cell])])]);
    assert.equal(rowLink(cell), inner);
  });
  it('selecting text, and the press that clears a selection, open nothing', () => {
    const p = page();
    p.opener.down(press(p.plain)); p.state.selected = true; p.opener.click(press(p.plain));
    p.opener.down(press(p.plain)); p.state.selected = false; p.opener.click(press(p.plain));
    assert.equal(p.name.clicked, 0);
    p.full(p.plain); assert.equal(p.name.clicked, 1);
  });
  it('a press begun on a button, a link or another row and let go on this one opens nothing', () => {
    const p = page();
    for (const from of [p.button, p.name, p.table.children[1].children[0]]) p.full(p.plain, {}, from);
    assert.equal(p.name.clicked, 0);
  });
  it('a double-click opens once', () => {
    const p = page();
    p.full(p.plain); p.full(p.plain, { detail: 2 });
    assert.equal(p.name.clicked, 1);
  });
  it('Ctrl, Cmd and the middle button open a new tab, and the middle button never starts scrolling', () => {
    const p = page();
    p.full(p.plain, { ctrlKey: true }); p.full(p.plain, { metaKey: true });
    const down = press(p.plain, { button: 1 }); p.opener.down(down); p.opener.middle(press(p.plain, { button: 1 }));
    assert.deepEqual(p.tabs, ['/teams/1', '/teams/1', '/teams/1']); assert.equal(down.stopped, true); assert.equal(p.name.clicked, 0);
    const beside = press(p.beside, { button: 1 }); p.opener.down(beside); p.opener.middle(press(p.beside, { button: 1 }));
    assert.equal(p.tabs.length, 3); assert.equal(beside.stopped, false);
  });
  it('the middle button opens no tab for a press something else handled, or one begun elsewhere, and the right button none at all', () => {
    const p = page(), middle = { button: 1 };
    p.opener.down(press(p.plain, middle)); p.opener.middle(press(p.plain, { ...middle, defaultPrevented: true }));
    for (const from of [p.button, p.beside, p.name, p.table.children[1].children[0]]) { p.opener.down(press(from, middle)); p.opener.middle(press(p.plain, middle)); }
    // The browser sends the right button the same way.
    p.opener.down(press(p.plain, { button: 2 })); p.opener.middle(press(p.plain, { button: 2 }));
    assert.deepEqual(p.tabs, []);
    p.opener.down(press(p.plain, middle)); p.opener.middle(press(p.plain, middle));
    assert.deepEqual(p.tabs, ['/teams/1']);
  });
  it('Shift, Alt, the right button and a press something else handled are left alone', () => {
    const p = page();
    for (const more of [{ shiftKey: true }, { altKey: true }, { button: 2 }, { defaultPrevented: true }]) p.full(p.plain, more);
    assert.equal(p.name.clicked, 0); assert.deepEqual(p.tabs, []);
  });
});

describe('a window closed over the list (section 103)', () => {
  const thing = (row: boolean) => { let blur = () => {}; const it = { focused: 0, tabIndex: 0, dataset: {} as DOMStringMap, matches: () => row, addEventListener: (_: string, run: () => void) => { blur = run; }, focus() { it.focused++; } };
    return { it: it as unknown as HTMLElement & { focused: number }, blur: () => blur() }; };
  it('a row’s name has the focus and the ring, until it loses the focus', () => {
    const link = thing(true), heading = thing(false);
    focusBack(link.it, heading.it);
    assert.deepEqual([link.it.focused, link.it.dataset.focusRing, heading.it.focused], [1, '', 0]);
    link.blur(); assert.equal('focusRing' in link.it.dataset, false);
  });
  it('another link has the focus and no ring of ours; with no link left the title has the focus', () => {
    const card = thing(false), heading = thing(false);
    focusBack(card.it, heading.it); assert.deepEqual([card.it.focused, 'focusRing' in card.it.dataset], [1, false]);
    focusBack(null, heading.it); assert.deepEqual([heading.it.focused, heading.it.tabIndex], [1, -1]);
  });
});
