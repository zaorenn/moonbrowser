// A glance: Alt and a click on a link holds the link up over the page, as a card, without leaving the page.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';
import { web } from './web.mjs';

let net, f;
const page = `<title>A</title><body style="margin:0"><a id="b" href="http://b.com/" style="display:block;font:40px sans-serif;padding:20px">B</a><a id="c" href="http://c.com/" style="display:block;font:40px sans-serif;padding:20px">C</a>`;
before(async () => {
  net = await web({ 'a.com': page, 'b.com': '<title>B</title><body style="margin:0"><a id="d" href="http://d.com/" style="display:block;font:40px sans-serif;height:60px">D</a>', 'c.com': '<title>C</title>', 'd.com': '<title>D</title>' });
  f = await open({ prefs: net.prefs });
});
after(async () => { await f?.close(); net?.close(); });

const G = 'resource://moon/glance.sys.mjs';
/** A real press of the mouse on an element of the selected page, with Alt held or not. */
async function press(id, alt) {
  await f.content();
  const el = (await f.call('WebDriver:FindElement', { using: 'css selector', value: '#' + id })).value;
  const key = Object.values(el)[0], A = '\uE00A';
  await f.call('WebDriver:PerformActions', { actions: [
    { type: 'key', id: 'k', actions: alt ? [{ type: 'keyDown', value: A }, { type: 'pause', duration: 0 }, { type: 'pause', duration: 0 }, { type: 'pause', duration: 0 }, { type: 'keyUp', value: A }] : [] },
    { type: 'pointer', id: 'p', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', origin: { 'element-6066-11e4-a52e-4f735466cecf': key }, x: 0, y: 0 }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] },
  ] });
  await f.call('WebDriver:ReleaseActions');
  await f.chrome();
}
const now = () => f.run(() => ({
  tabs: gBrowser.visibleTabs.length,
  selected: gBrowser.selectedBrowser.currentURI.spec,
  glance: document.documentElement.hasAttribute('moon-glance'),
  split: gBrowser.selectedTab.splitview?.tabs.map(t => t.linkedBrowser.currentURI.spec) ?? null,
  marks: gBrowser.tabs.filter(t => t.hasAttribute('moon-glance') || t.hasAttribute('moon-glancing')).length,
}));

test('Alt and a click glances at a link; Escape puts it down and the page is as it was', async () => {
  await f.go('http://a.com/');
  await f.chrome();
  const before = await now();
  await press('b', true);
  const g = await f.until(() => document.documentElement.hasAttribute('moon-glance') && gBrowser.selectedBrowser.currentURI.spec === 'http://b.com/' && gBrowser.selectedTab.linkedBrowser.contentTitle === 'B' && gBrowser.selectedTab.splitview?.tabs.map(t => t.linkedBrowser.currentURI.spec));
  assert.deepEqual(g, ['http://a.com/', 'http://b.com/']);
  assert.equal(await f.run(() => gBrowser.selectedTab.getAttribute('moon-space') === gBrowser.selectedTab.splitview.tabs[0].getAttribute('moon-space')), true);
  // the card stands over a dimmed page, and the glance is not a tab of its own in the list
  assert.deepEqual(await f.run(() => { const r = q => document.querySelector(q).getBoundingClientRect(); const p = r('#tabbrowser-tabpanels'), c = gBrowser.selectedBrowser.closest('.browserSidebarContainer').getBoundingClientRect(); return [c.width < p.width * 0.9, c.left > p.left, getComputedStyle(gBrowser.selectedTab).display]; }), [true, true, 'none']);
  // Escape, pressed in the glanced page itself
  await f.content();
  await f.call('WebDriver:PerformActions', { actions: [{ type: 'key', id: 'k', actions: [{ type: 'keyDown', value: '\uE00C' }, { type: 'keyUp', value: '\uE00C' }] }] });
  await f.call('WebDriver:ReleaseActions');
  await f.chrome();
  await f.until(() => !document.documentElement.hasAttribute('moon-glance') && gBrowser.visibleTabs.length && !gBrowser.tabs.some(t => t.closing));
  assert.deepEqual(await now(), { ...before, marks: 0 });
});

test('a plain click is followed as ever', async () => {
  await press('c', false);
  assert.equal(await f.until(() => gBrowser.selectedBrowser.currentURI.spec === 'http://c.com/' && !document.documentElement.hasAttribute('moon-glance')), true);
  await f.go('http://a.com/');
  await f.chrome();
});

test('a glance can be kept as a tab, or set beside the page', async () => {
  const tabs = (await now()).tabs;
  await press('b', true);
  await f.until(() => document.documentElement.hasAttribute('moon-glance') && gBrowser.selectedTab.linkedBrowser.contentTitle === 'B');
  await f.run(G => ChromeUtils.importESModule(G).keep(window), G);
  let n = await now();
  assert.equal(n.tabs, tabs + 1);
  assert.equal(n.selected, 'http://b.com/');
  assert.equal(n.split, null);
  assert.equal(n.glance, false);
  assert.equal(n.marks, 0);
  await f.run(() => gBrowser.removeTab(gBrowser.selectedTab, { animate: false }));

  await f.until(() => gBrowser.selectedBrowser.currentURI.spec === 'http://a.com/');
  await press('b', true);
  await f.until(() => document.documentElement.hasAttribute('moon-glance') && gBrowser.selectedTab.linkedBrowser.contentTitle === 'B');
  await f.run(G => ChromeUtils.importESModule(G).beside(window), G);
  n = await now();
  assert.deepEqual(n.split, ['http://a.com/', 'http://b.com/']);
  assert.equal(n.glance, false);
  assert.equal(n.marks, 0);
  await f.run(() => { const s = gBrowser.selectedTab.splitview; const b = s.tabs[1]; s.unsplitTabs('test'); gBrowser.removeTab(b, { animate: false }); });
});

test('a link glanced from the glance takes its place; the veil puts it down', async () => {
  await f.until(() => gBrowser.selectedBrowser.currentURI.spec === 'http://a.com/');
  const tabs = (await now()).tabs;
  await press('b', true);
  await f.until(() => gBrowser.selectedTab.linkedBrowser.contentTitle === 'B');
  // (a press in the glance itself: through the window, at the link's place on the card)
  await f.run(() => {
    const r = gBrowser.selectedBrowser.getBoundingClientRect(), u = window.windowUtils, x = r.left + 15, y = r.top + 25;
    for (const type of ['mousedown', 'mouseup']) window.synthesizeMouseEvent(type, x, y, { button: 0, buttons: type === 'mousedown' ? 1 : 0, clickCount: 1, modifiers: u.MODIFIER_ALT }, { isDOMEventSynthesized: true, isWidgetEventSynthesized: false, isAsyncEnabled: true });
  });
  await f.until(() => gBrowser.selectedBrowser.currentURI.spec === 'http://d.com/');
  assert.equal((await now()).tabs, tabs + 1);
  assert.equal(await f.run(() => gBrowser.tabs.filter(t => t.hasAttribute('moon-glance')).length), 1);
  await f.run(() => document.getElementById('moon-glance-veil').click());
  const n = await f.until(() => !document.documentElement.hasAttribute('moon-glance') && gBrowser.selectedBrowser.currentURI.spec === 'http://a.com/');
  assert.equal(n, true);
  assert.equal((await now()).marks, 0);
});
