// Nothing of a space that goes out another way, or of a tab with the VPN on, may go out directly, or be written down. The little internet
// tells how each request reached it: by the tunnel's door, or directly (the test's proxy stands for the PC's own way).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

const helper = process.env.MOONTUNNEL ?? 'target/debug/moontunnel.exe', M = n => `resource://moon/${n}.sys.mjs`;
let net, f, tor;
const how = [];
const page = html => (u, q) => { how.push([u.host + u.pathname, q.url.startsWith('/') ? 'tunnel' : 'direct']); return html; };
const ways = part => how.filter(([u]) => u.startsWith(part)).map(([, w]) => w);
const only = (part, way) => { const w = ways(part); assert.ok(w.length, part + ' was asked for'); assert.ok(w.every(x => x === way), part + ': ' + w.join(' ')); };
const come = async part => { for (let i = 0; i < 160 && !ways(part).length; i++) await nap(50); };
const file = (u, q, r) => { how.push([u.host + u.pathname, q.url.startsWith('/') ? 'tunnel' : 'direct']); r.setHeader('content-type', 'application/octet-stream'); r.setHeader('content-disposition', 'attachment; filename="f.bin"'); return 'x'.repeat(5000); };
before(async () => {
  if (!existsSync(helper)) throw new Error(`${helper}: cargo build -p moontunnel (or MOONTUNNEL=<path>)`);
  net = await web({
    'w.test/worker.js': page('setInterval(() => fetch("http://beat.test/" + Date.now()).catch(() => {}), 200)'),
    'w.test': page('<title>W</title><link rel=icon href="http://icon.test/i.png"><script>new Worker("/worker.js")</script><a id=out target=_blank href="http://child.test/">c</a><form action="http://form.test/" ><input name=q id=q></form>'),
    'file.test': file, 'saved.test': file, 'posted.test': file,
    ...Object.fromEntries(['beat', 'child', 'pop', 'again', 'new', 'arg', 'gone', 'shut', 'side', 'night', 'form', 'plain', 'icon', 'vpnnew', 'moved'].map(n => [n + '.test', page('<title>' + n + '</title>')])),
  });
  f = await open({ prefs: { ...net.prefs, 'browser.download.useDownloadDir': true, 'browser.download.always_ask_before_handling_new_types': false, 'browser.download.alwaysOpenPanel': false, 'dom.disable_open_during_load': false }, env: { MOONBROWSER_TUNNEL: helper, MOONTUNNEL_WAY: 'direct', MOONTUNNEL_TO: `127.0.0.1:${net.port}`, MOONBROWSER_FLOW: '1' } });
  await f.run(() => { const l = window.SEEN = []; PlacesObservers.addListener(['page-visited', 'page-title-changed', 'favicon-changed'], v => l.push(...v.map(e => e.type + ' ' + e.url))); });
  tor = await f.run(S => ChromeUtils.importESModule(S).add('Gizli', { way: 'tor' }).id, M('spaces'));
});
after(async () => { await f?.close(); net?.close(); });

const visit = (space, url) => f.run(async (S, space, url) => {
  const s = ChromeUtils.importESModule(S), g = gBrowser;
  s.go(window, space);
  const t = s.openIn(window, space, url);
  g.selectedTab = t;
  for (let i = 0; i < 200 && (t.hasAttribute('busy') || t.linkedBrowser.currentURI.spec === 'about:blank'); i++) await new Promise(r => setTimeout(r, 50));
  return t.label;
}, M('spaces'), space, url);
const home = () => f.run(S => ChromeUtils.importESModule(S).spaces().list[0].id, M('spaces'));
const places = () => f.run(async () => {
  const { PlacesUtils: P } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs'), db = await P.promiseDBConnection();
  const visits = (await db.execute('SELECT url, visit_type, v.source, hidden, visit_count FROM moz_places p LEFT JOIN moz_historyvisits v ON v.place_id = p.id')).map(r => [0, 1, 2, 3, 4].map(i => r.getResultByIndex(i)).join(' '));
  const urls = (await db.execute('SELECT url FROM moz_places')).map(r => r.getResultByIndex(0));
  const { FormHistory: F } = ChromeUtils.importESModule('resource://gre/modules/FormHistory.sys.mjs');
  const icons = [];
  try { icons.push(...(await db.execute('SELECT page_url FROM moz_pages_w_icons')).map(r => r.getResultByIndex(0))); } catch (e) { icons.push('? ' + e); }
  return { visits, told: window.SEEN, urls, icons, typed: (await F.search(['value'], {})).map(x => x.value) };
});

test('a tab with the VPN on: its workers, what it opens and the tab brought back all go through it', async () => {
  const h = await home();
  await visit(h, 'http://plain.test/');
  only('plain.test', 'direct');
  await visit(h, 'http://w.test/');
  await come('beat.test');
  only('w.test', 'direct');
  how.length = 0;
  await f.run(async T => { ChromeUtils.importESModule(T).setTabVpn(window, gBrowser.selectedTab, true); }, M('tunnel'));
  await f.until(() => gBrowser.selectedTab.label === 'W' && gBrowser.selectedTab.hasAttribute('moon-vpn'));
  how.splice(0, how.length, ...how.filter(([u]) => !u.startsWith('beat')));
  await nap(900);
  await come('beat.test');
  only('beat.test', 'tunnel');
  only('w.test', 'tunnel');
  // a link into a new tab, a window.open, and a new window
  await f.content();
  await f.call('WebDriver:SwitchToWindow', { handle: await (async () => { await f.chrome(); return f.run(() => { const { NavigableManager: N } = ChromeUtils.importESModule('chrome://remote/content/shared/NavigableManager.sys.mjs'); return N.getIdForBrowser(gBrowser.selectedBrowser); }); })() });
  await f.content();
  await f.run(() => { document.getElementById('out').click(); });
  await come('child.test');
  only('child.test', 'tunnel');
  await f.run(() => { window.open('http://pop.test/', '', 'width=300,height=300'); });
  await come('pop.test');
  only('pop.test', 'tunnel');
  await f.chrome();
  // closed and brought back
  await f.run(async S => {
    const g = gBrowser, x = g.tabs.find(t => t.label === 'child');
    g.removeTab(x, { animate: false });
    await new Promise(r => setTimeout(r, 800));
  }, 0);
  const n = ways('child.test').length;
  const back = await f.run(async () => {
    const { SessionStore } = window, x = SessionStore.undoCloseTab(window, 0, window);
    gBrowser.selectedTab = x;
    for (let i = 0; i < 100 && x.label !== 'child'; i++) await new Promise(r => setTimeout(r, 50));
    return x.hasAttribute('moon-vpn');
  });
  assert.equal(back, true);
  assert.ok(ways('child.test').length >= n);
  await f.run(() => gBrowser.selectedTab.linkedBrowser.reloadWithFlags(Ci.nsIWebNavigation.LOAD_FLAGS_BYPASS_CACHE));
  await nap(700);
  only('child.test', 'tunnel');
  // off again
  how.length = 0;
  const off = await f.run(T => { const x = gBrowser.selectedTab, was = [x.linkedBrowser.currentURI.spec, x.outerHTML.slice(0, 400)], to = ChromeUtils.importESModule(T).setTabVpn(window, x, false); return [...was, to === x, to.outerHTML.slice(0, 400)]; }, M('tunnel'));
  await come('child.test');
  assert.ok(ways('child.test').length, JSON.stringify([off, how, await f.run(() => gBrowser.tabs.map(t => t.linkedBrowser.currentURI.spec + ' ' + t.label + ' ' + t.getAttribute('usercontextid')))]));
  only('child.test', 'direct');
});

test('a new window in a space that goes through Tor goes through it from its first page on', async () => {
  await f.run((S, id) => ChromeUtils.importESModule(S).go(window, id), M('spaces'), tor);
  const r = await f.run(async url => {
    const w = OpenBrowserWindow({ args: undefined });
    await new Promise(r => w.addEventListener('load', r, { once: true }));
    while (!w.moon?.strip) await new Promise(r => setTimeout(r, 50));
    const t = w.gBrowser.selectedTab, first = +(t.getAttribute('usercontextid') ?? 0);
    w.gBrowser.selectedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    for (let i = 0; i < 100 && w.gBrowser.selectedTab.label !== 'new'; i++) await new Promise(r => setTimeout(r, 50));
    const out = [first, w.moon.space, w.gBrowser.selectedTab.label];
    w.close();
    return out;
  }, 'http://new.test/');
  assert.ok(r[0] > 0);
  assert.deepEqual(r.slice(1), [tor, 'new']);
  only('new.test', 'tunnel');
  // one opened with an address, as another program does
  await f.run(async url => {
    const a = Cc['@mozilla.org/array;1'].createInstance(Ci.nsIMutableArray), s = Cc['@mozilla.org/supports-string;1'].createInstance(Ci.nsISupportsString);
    s.data = url;
    a.appendElement(s);
    const w = Services.ww.openWindow(null, AppConstants.BROWSER_CHROME_URL, '_blank', 'chrome,dialog=no,all', a);
    await new Promise(r => w.addEventListener('load', r, { once: true }));
    for (let i = 0; i < 100 && w.gBrowser?.selectedTab?.label !== 'arg'; i++) await new Promise(r => setTimeout(r, 50));
    w.close();
  }, 'http://arg.test/');
  only('arg.test', 'tunnel');
});

test('a page in such a space but in the wrong jar is stopped, and opened again in the right one', async () => {
  const r = await f.run(async (S, id) => {
    const s = ChromeUtils.importESModule(S);
    s.go(window, id);
    const t = gBrowser.addTab('http://again.test/', { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(), userContextId: 0 });
    for (let i = 0; i < 100 && !gBrowser.tabs.some(x => x.label === 'again'); i++) await new Promise(r => setTimeout(r, 50));
    return [t.isConnected, gBrowser.tabs.some(x => x.label === 'again')];
  }, M('spaces'), tor);
  assert.deepEqual(r, [false, true]);
  only('again.test', 'tunnel');
});

test('downloads of such a space stay with the browser, and go out its way, also started again', async () => {
  await f.run((S, id) => { const s = ChromeUtils.importESModule(S); s.go(window, id); gBrowser.selectedTab = s.openIn(window, id, 'http://file.test/x'); }, M('spaces'), tor);
  const one = await f.run(async () => {
    const { Downloads: D } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs'), list = await D.getList(D.ALL);
    let d;
    for (let i = 0; i < 100 && !d?.succeeded; i++) { d = (await list.getAll()).find(x => x.source.url.includes('file.test')); await new Promise(r => setTimeout(r, 50)); }
    for (let i = 0; i < 60 && !d.source.userContextId; i++) await new Promise(r => setTimeout(r, 50));
    const jar = d.source.userContextId, path = d.target.path;
    await d.start().catch(() => {});
    await IOUtils.remove(path, { ignoreAbsent: true });
    await list.remove(d);
    return jar;
  });
  assert.ok(one > 0);
  only('file.test', 'tunnel');
  const g = await f.run(G => { const g = ChromeUtils.importESModule(G); return [g.handsOver({ url: 'http://a/b' }), g.handsOver({ url: 'http://a/b', posted: true })]; }, M('get'));
  assert.deepEqual(g, [true, false]);
});

test('a side panel opened from such a space goes out its way', async () => {
  await f.run((P, S, id) => { ChromeUtils.importESModule(S).go(window, id); ChromeUtils.importESModule(P).open(window, 'http://side.test/'); }, M('panels'), M('spaces'), tor);
  await come('side.test');
  only('side.test', 'tunnel');
  await f.run(P => ChromeUtils.importESModule(P).close(window, true), M('panels'));
});

test('a torrent link from such a page is not opened, and it is said why', async () => {
  await visit(tor, 'http://w.test/magnet');
  await f.run(async () => {
    const { nsContentDispatchChooser: C } = ChromeUtils.importESModule('resource://gre/modules/ContentDispatchChooser.sys.mjs'), b = gBrowser.selectedBrowser;
    await new C().handleURI({ get launchWithURI() { window.LAUNCHED = true; } }, Services.io.newURI('magnet:?xt=urn:btih:0000000000000000000000000000000000000000'), b.contentPrincipal, b.browsingContext);
  });
  const said = await f.until(() => gBrowser.getNotificationBox(gBrowser.selectedBrowser).getNotificationWithValue('moon-magnet')?.messageText?.textContent || document.querySelector('notification-message[value="moon-magnet"]')?.message);
  assert.match(said, /Tor/);
  assert.equal(await f.run(() => !!window.LAUNCHED), false);
});

test('nothing of it is written down: history, icons, forms, the other apps', async () => {
  await visit(tor, 'http://w.test/seen');
  await nap(600);
  await f.call('WebDriver:SwitchToWindow', { handle: await f.run(() => { const { NavigableManager: N } = ChromeUtils.importESModule('chrome://remote/content/shared/NavigableManager.sys.mjs'); return N.getIdForBrowser(gBrowser.selectedBrowser); }) });
  await f.content();
  await f.run(() => { const q = document.getElementById('q'); q.focus(); q.value = 'geheimwort'; q.form.requestSubmit(); });
  await f.chrome();
  await come('form.test');
  await nap(3500);
  const p = await places(), l = JSON.stringify(p);
  assert.ok(p.urls.some(u => u.includes('plain.test')), 'a page of another space is in the history: ' + l);
  for (const no of ['seen', 'again.test', 'new.test', 'form.test', 'geheimwort', 'pop.test', 'file.test']) assert.ok(!l.includes(no), no + ' ' + l);
  for (const n of ['handoff.moonbrowser.json', 'seen.moonbrowser.json']) if (existsSync(join(f.shared, n))) assert.doesNotMatch(readFileSync(join(f.shared, n), 'utf8'), /seen"|again\.test|new\.test|form\.test|w\.test\/seen/);
  const told = await f.run(B => { const b = ChromeUtils.importESModule(B); return [b.tabs('', 40).map(t => t.url), b.answers.now()]; }, M('bridge'));
  assert.ok(!told[0].some(u => /form\.test|again/.test(u)), told[0].join(' '));
  assert.equal(told[1], null);
  only('icon.test', 'tunnel');
});

test('a space that forgets: neither the history, the closed tabs nor the session know of its pages', async () => {
  const id = await f.run(S => ChromeUtils.importESModule(S).add('Gece', { night: true }).id, M('spaces'));
  await visit(id, 'http://night.test/one');
  await visit(id, 'http://night.test/two');
  only('night.test', 'direct');
  const r = await f.run(async () => {
    const S = window.SessionStore, x = gBrowser.selectedTab;
    const { TabStateFlusher } = ChromeUtils.importESModule('moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs');
    await TabStateFlusher.flushWindow(window);
    gBrowser.removeTab(x, { animate: false });
    await new Promise(r => setTimeout(r, 1200));
    const state = S.getCurrentState(true), { without } = ChromeUtils.importESModule('resource://moon/hush.sys.mjs');
    return { closed: JSON.stringify(S.getClosedTabDataForWindow(window)).includes('night.test'), open: JSON.stringify(state).includes('night.test/one'), kept: JSON.stringify(without(state)).includes('night.test') };
  });
  assert.deepEqual(r, { closed: false, open: true, kept: false });
  assert.ok(!JSON.stringify(await places()).includes('night.test'));
  // and what lies on the disk
  const disk = await f.run(async () => {
    const { SessionSaver } = ChromeUtils.importESModule('moz-src:///browser/components/sessionstore/SessionSaver.sys.mjs');
    await SessionSaver.run();
    const at = PathUtils.join(PathUtils.profileDir, 'sessionstore-backups', 'recovery.jsonlz4');
    const t = await IOUtils.readUTF8(at, { decompress: true });
    return [t.includes('night.test'), t.includes('plain.test')];
  });
  assert.deepEqual(disk, [false, true]);
});

test('a space that is removed, or goes out directly again, takes its pages along', async () => {
  const one = await f.run(S => ChromeUtils.importESModule(S).add('Bir', { way: 'tor' }).id, M('spaces'));
  await visit(one, 'http://gone.test/');
  assert.equal(await f.run((S, id) => ChromeUtils.importESModule(S).wouldShut(id), M('spaces'), one), 1);
  await f.run((S, id) => ChromeUtils.importESModule(S).remove(id), M('spaces'), one);
  const two = await f.run(S => ChromeUtils.importESModule(S).add('Iki', { way: 'tor' }).id, M('spaces'));
  await visit(two, 'http://shut.test/');
  await f.run((S, id) => ChromeUtils.importESModule(S).change(id, { way: '' }), M('spaces'), two);
  await nap(700);
  only('gone.test', 'tunnel');
  only('shut.test', 'tunnel');
  assert.equal(await f.run(() => gBrowser.tabs.filter(t => /gone|shut/.test(t.linkedBrowser.currentURI.spec)).length), 0);
  // taken away by another app, in the shared file: the same
  const three = await f.run(S => ChromeUtils.importESModule(S).add('Uc', { way: 'tor' }).id, M('spaces'));
  await visit(three, 'http://moved.test/');
  await nap(400);
  await f.run(async (S, id) => {
    const s = ChromeUtils.importESModule(S), L = ChromeUtils.importESModule('resource://moon/look.sys.mjs'), p = PathUtils.join(L.sharedDir(), 'spaces.json');
    const v = await IOUtils.readJSON(p);
    await IOUtils.writeJSON(p, { ...v, list: v.list.filter(x => x.id !== id), active: v.list[0].id });
    s.reread();
  }, M('spaces'), three);
  await nap(700);
  only('moved.test', 'tunnel');
  assert.equal(await f.run(() => gBrowser.tabs.filter(t => /moved/.test(t.linkedBrowser.currentURI.spec)).length), 0);
});

test("the proxy's password does not lie in the settings file", async () => {
  const r = await f.run(async T => {
    const t = ChromeUtils.importESModule(T), P = Services.prefs;
    P.setStringPref('moon.tunnel.proxy', 'socks5://ad:cok%20gizli@10.0.0.2:1080');
    const p = t.proxy(), kept = [P.getStringPref('moon.tunnel.proxy'), P.getStringPref('moon.tunnel.word')];
    P.setStringPref('moon.tunnel.proxy', 'socks5://ad@10.9.9.9:1080');
    const other = t.proxy().word;
    P.clearUserPref('moon.tunnel.proxy');
    return { p, kept, other, left: P.getStringPref('moon.tunnel.word', '') };
  }, M('tunnel'));
  assert.equal(r.p.word, 'cok gizli');
  assert.doesNotMatch(r.kept.join(' '), /gizli/);
  assert.equal(r.other, '');
  assert.equal(r.left, '');
});
