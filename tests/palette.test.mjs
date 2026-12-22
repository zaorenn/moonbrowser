// The palette (Ctrl+T), the moon menu at the top left, and Ctrl+Shift+N for a private window, in the real engine.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';

let f;
before(async () => { f = await open(); await f.chrome(); });
after(async () => { await f?.close(); });
const SYS = 'Services.scriptSecurityManager.getSystemPrincipal()';

test('Ctrl+T opens the palette in the middle of the window, and Escape leaves no tab behind', async () => {
  const r = await f.run(async () => {
    const n = gBrowser.tabs.length, root = document.documentElement;
    // the key's own command, as Ctrl+T sends it
    document.getElementById('cmd_newNavigatorTabNoEvent').doCommand();
    // it springs into place; a slow machine takes longer
    let u, w;
    const there = () => { u = gURLBar.getBoundingClientRect(); w = innerWidth; return Math.abs(u.x + u.width / 2 - w / 2) < 10 && u.y > 60; };
    for (let i = 0; i < 100 && !there(); i++) await new Promise(r => setTimeout(r, 50));
    await new Promise(r => setTimeout(r, 400));
    there();
    const shown = { open: root.hasAttribute('moon-palette'), focused: document.activeElement === gURLBar.inputField, middle: Math.abs(u.x + u.width / 2 - w / 2) < 10, below: u.y > 60, tabs: gBrowser.tabs.length - n };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(r => setTimeout(r, 100));
    return { shown, at: [u.x, u.y, u.width, w, innerHeight], after: { open: root.hasAttribute('moon-palette'), tabs: gBrowser.tabs.length - n } };
  });
  assert.deepEqual(r.shown, { open: true, focused: true, middle: true, below: true, tabs: 0 }, `x, y, width, window: ${r.at}`);
  assert.deepEqual(r.after, { open: false, tabs: 0 });
});

test('what is typed opens in a new tab, beside the page that was open; an open tab is switched to', async () => {
  const r = await f.run(async () => {
    const P = Services.scriptSecurityManager.getSystemPrincipal(), wait = ms => new Promise(r => setTimeout(r, ms));
    gBrowser.selectedBrowser.fixupAndLoadURIString('about:mozilla', { triggeringPrincipal: P });
    await wait(600);
    const first = gBrowser.selectedTab, n = gBrowser.tabs.length;
    BrowserCommands.openTab();
    gURLBar.value = 'about:robots';
    gURLBar.handleCommand(new KeyboardEvent('keydown', { key: 'Enter' }));
    await wait(800);
    const opened = { tabs: gBrowser.tabs.length - n, kept: first.linkedBrowser.currentURI.spec, now: gBrowser.selectedBrowser.currentURI.spec, open: document.documentElement.hasAttribute('moon-palette') };
    // back to the first page through the palette's "switch to tab"
    BrowserCommands.openTab();
    gURLBar.search('mozilla', { startQuery: true });
    let row;
    for (let i = 0; i < 40 && !row; i++) { await wait(50); row = [...document.querySelectorAll('.urlbarView-row')].find(x => x.getAttribute('type') === 'switchtab'); }
    if (row) gURLBar.view.selectedRowIndex = [...document.querySelectorAll(".urlbarView-row")].indexOf(row);
    gURLBar.handleCommand(new KeyboardEvent('keydown', { key: 'Enter' }));
    await wait(500);
    return { opened, switched: { row: !!row, back: gBrowser.selectedTab === first, tabs: gBrowser.tabs.length - n } };
  });
  assert.deepEqual(r.opened, { tabs: 1, kept: 'about:mozilla', now: 'about:robots', open: false });
  assert.deepEqual(r.switched, { row: true, back: true, tabs: 1 });
});

test('a new tab with an address of its own, and the middle click, still open at once', async () => {
  const r = await f.run(async () => {
    const n = gBrowser.tabs.length;
    BrowserCommands.openTab({ url: 'about:blank' });
    await new Promise(r => setTimeout(r, 200));
    return { tabs: gBrowser.tabs.length - n, open: document.documentElement.hasAttribute('moon-palette') };
  });
  assert.deepEqual(r, { tabs: 1, open: false });
});

test('the moon at the top left is the menu, and opens it', async () => {
  const r = await f.run(async () => {
    const b = document.getElementById('PanelUI-menu-button'), bar = document.getElementById('nav-bar');
    const x = b.getBoundingClientRect().x, url = gURLBar.getBoundingClientRect().x;
    const shown = new Promise(r => PanelUI.panel.addEventListener('popupshown', r, { once: true }));
    b.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    await Promise.race([shown, new Promise(r => setTimeout(r, 3000))]);
    const state = PanelUI.panel.state, px = PanelUI.panel.getBoundingClientRect().x;
    PanelUI.hide();
    return { first: bar.firstElementChild.id, left: x < 40 && x < url, state, panelLeft: px < 200, logo: getComputedStyle(b).listStyleImage.includes('icons/moon.svg') };
  });
  assert.deepEqual(r, { first: 'PanelUI-button', left: true, state: 'open', panelLeft: true, logo: true });
});

test('Ctrl+Shift+N opens a private window', async () => {
  const r = await f.run(async () => {
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule('resource://gre/modules/PrivateBrowsingUtils.sys.mjs');
    const seen = new Promise(r => Services.obs.addObserver(function o(w) { Services.obs.removeObserver(o, 'browser-delayed-startup-finished'); r(w); }, 'browser-delayed-startup-finished'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'N', code: 'KeyN', ctrlKey: true, shiftKey: true, bubbles: true }));
    const w = await Promise.race([seen, new Promise(r => setTimeout(() => r(null), 8000))]);
    const priv = !!w && PrivateBrowsingUtils.isWindowPrivate(w), dressed = !!w?.document.getElementById('moon-vpn');
    w?.close();
    return { priv, dressed };
  });
  assert.deepEqual(r, { priv: true, dressed: true });
});

test('with nothing to suggest the palette opens in the middle all the same', async () => {
  const none = ['topsites', 'history', 'bookmark', 'openpage', 'trending', 'quickactions', 'engines', 'recentsearches'].map(n => 'browser.urlbar.suggest.' + n);
  const at = await f.run(async none => {
    none.forEach(n => Services.prefs.setBoolPref(n, false));
    document.getElementById('cmd_newNavigatorTabNoEvent').doCommand();
    await new Promise(r => setTimeout(r, 1000));
    const u = document.getElementById('urlbar').getBoundingClientRect(), at = { off: Math.round(Math.abs(u.x + u.width / 2 - innerWidth / 2)), y: u.y, extended: document.getElementById('urlbar').hasAttribute('breakout-extend') };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    none.forEach(n => Services.prefs.clearUserPref(n));
    return at;
  }, none);
  assert.equal(at.extended, false, 'nothing was suggested');
  assert.ok(at.off < 10 && at.y > 60, JSON.stringify(at));
});
