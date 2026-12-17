// The tunnel in the real engine. moontunnel is a build for testing (MOONTUNNEL_WAY=direct): it does all a real one does on this PC (the
// door, the word, the space's name) and then, in place of Tor, takes every connection to the test's small internet.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { open } from './setup.mjs';
import { web } from './web.mjs';

const helper = process.env.MOONTUNNEL ?? 'D:/foolmoon-eco/target/moonbrowser/debug/moontunnel.exe';
let net, f;
// how each request reached the little internet: a proxy asks with the whole address, the tunnel's door like a browser would itself
const how = [];
const site = name => (u, q) => { if (u.pathname === '/') how.push(`${u.host} ${q.url.startsWith('/') ? 'tunnel' : 'proxy'}`); return `<title>${name}</title>`; };
before(async () => {
  if (!existsSync(helper)) throw new Error(`${helper}: cargo build -p moontunnel (or MOONTUNNEL=<path>)`);
  net = await web({ 'a.com': site('A'), 'b.com': site('B'), 'c.com': site('C'), 'd.com': site('D') });
  f = await open({ prefs: net.prefs, env: { MOONBROWSER_TUNNEL: helper, MOONTUNNEL_WAY: 'direct', MOONTUNNEL_TO: `127.0.0.1:${net.port}` } });
});
after(async () => { await f?.close(); net?.close(); });

const M = n => `resource://moon/${n}.sys.mjs`;
/** Opens an address in a new tab of the space, and says what came of it: the page's title, or the error page's. */
const visit = (space, url) => f.run(async (S, space, url) => {
  const s = ChromeUtils.importESModule(S), g = gBrowser;
  s.go(window, space);
  const t = s.openIn(window, space, url);
  g.selectedTab = t;
  for (let i = 0; i < 200 && (t.hasAttribute('busy') || t.linkedBrowser.currentURI.spec === 'about:blank'); i++) await new Promise(r => setTimeout(r, 50));
  const b = t.linkedBrowser, err = b.documentURI?.spec.startsWith('about:neterror') || b.documentURI?.spec.startsWith('about:certerror');
  return { title: err ? 'error' : t.label, jar: +(t.getAttribute('usercontextid') ?? 0) };
}, M('spaces'), space, url);

test('a space that goes through Tor goes through the door, in its own jar; the others as before', async () => {
  const id = await f.run(S => { const s = ChromeUtils.importESModule(S); return s.add('Gizli', { way: 'tor' }).id; }, M('spaces'));
  const home = await f.run(S => ChromeUtils.importESModule(S).spaces().list[0].id, M('spaces'));
  const away = await visit(id, 'http://a.com/');
  assert.equal(away.title, 'A');
  assert.ok(away.jar > 0);
  const near = await visit(home, 'http://b.com/');
  assert.deepEqual(near, { title: 'B', jar: 0 });
  assert.deepEqual(how, ['a.com tunnel', 'b.com proxy']);
  const st = await f.run(T => ChromeUtils.importESModule(T).state, M('tunnel'));
  assert.match(st.door, /^127\.0\.0\.1:\d+$/);
  assert.equal(await f.run(() => document.documentElement.getAttribute('moon-tor')), 'starting');
});

test('when the way is cut, nothing of that space goes out directly', async () => {
  const id = await f.run(S => ChromeUtils.importESModule(S).spaces().list.find(s => s.way === 'tor').id, M('spaces'));
  // the helper goes, and cannot be started again
  await f.run(async T => {
    Services.env.set('MOONBROWSER_TUNNEL', 'C:\\nowhere\\moontunnel.exe');
    const t = ChromeUtils.importESModule(T);
    const was = t.state.door;
    // (its door closes when it is gone)
    await t.cut();
    for (let i = 0; i < 100 && t.state.door === was; i++) await new Promise(r => setTimeout(r, 50));
  }, M('tunnel'));
  const n = how.length;
  assert.equal((await visit(id, 'http://c.com/')).title, 'error');
  assert.equal(how.length, n, 'c.com was not asked by any way');
  assert.equal(await f.run(() => document.documentElement.getAttribute('moon-tor')), 'failed');
});

test('the page of a space whose way is cut says so in its own words, and leads to the tunnel settings', async () => {
  // (the helper still cannot be started: the way stays cut)
  const ask = (name, data) => f.run(async (name, data) => {
    const b = gBrowser.selectedBrowser;
    for (let i = 0; i < 60; i++) {
      try {
        const a = b.browsingContext.currentWindowGlobal.getActor('MoonCut'), r = await a.sendQuery(name, data);
        if (name !== 'Read' || r.title) return r;
      } catch {}
      await new Promise(r => setTimeout(r, 50));
    }
    return null;
  }, name, data);
  const page = await ask('Read');
  assert.equal(page.title, 'Bu alanın yolu kapalı');
  assert.match(page.text, /doğrudan çıkarmaz/);
  assert.match(page.text, /moontunnel\.exe\) bulunamadı/);
  assert.doesNotMatch(page.text, /Firefox|Mozilla|ağ yöneticin/i);
  assert.deepEqual(page.buttons, ['open', 'settings']);
  assert.deepEqual(page.shown, ['moon-cut']);
  // the settings button opens the tunnel part
  await ask('Press', 'settings');
  assert.equal(await f.until(() => gBrowser.selectedBrowser.currentURI.spec.endsWith('settings.html#tunnel') && gBrowser.selectedBrowser.currentURI.spec), 'chrome://moon/content/settings.html#tunnel');
});

test('the words fit each way and state', async () => {
  const w = await f.run(C => {
    const { words } = ChromeUtils.importESModule(C), s = { name: 'Gizli', way: 'tor' };
    return [words(s, 'a.com', { tor: 40, failed: '' }).buttons.map(b => b.id), words(s, 'a.com', { tor: -1, failed: 'no door' }).text.join(' '), words(s, 'a.com', { tor: 100, failed: '' }).title,
      words({ name: 'K', way: 'tunnel' }, 'a.com', {}, null).title, words({ name: 'K', way: 'tunnel' }, 'a.com', {}, { host: '10.0.0.2', port: 1080 }).text[0]];
  }, M('cut-parent'));
  assert.deepEqual(w[0], ['open', 'settings']);
  assert.match(w[1], /Tor açılamadı: no door/);
  assert.equal(w[2], 'Tor a.com sitesine ulaşamadı');
  assert.equal(w[3], 'Bu alanın yolu girilmedi');
  assert.match(w[4], /10\.0\.0\.2 \(port 1080\)/);
});

test('a space with a way of its own goes through the proxy one gives, and nowhere without one', async () => {
  const id = await f.run(S => ChromeUtils.importESModule(S).add('Kendi', { way: 'tunnel' }).id, M('spaces'));
  const n = how.length;
  assert.equal((await visit(id, 'http://d.com/')).title, 'error');
  assert.equal(how.length, n);
  await f.run(port => Services.prefs.setStringPref('moon.tunnel.proxy', `http://127.0.0.1:${port}`), net.port);
  assert.equal((await visit(id, 'http://d.com/')).title, 'D');
  assert.deepEqual(how.slice(n), ['d.com proxy']);
  const p = await f.run(T => { const t = ChromeUtils.importESModule(T); return [t.proxy('socks5://ad:s%C3%B6z@10.0.0.2:1080'), t.proxy('https://vpn.example:8443'), t.proxy('nonsense'), t.proxy('ftp://x:1')]; }, M('tunnel'));
  assert.deepEqual(p, [{ type: 'socks', host: '10.0.0.2', port: 1080, name: 'ad', word: 'söz' }, { type: 'https', host: 'vpn.example', port: 8443, name: '', word: '' }, null, null]);
});

test('pages already open in a space that turns to the tunnel are taken into its jar', async () => {
  const got = await f.run(async S => {
    const s = ChromeUtils.importESModule(S), sp = s.add('Sonra', { own: false }), g = gBrowser;
    s.go(window, sp.id);
    const t = s.openIn(window, sp.id, 'about:robots');
    for (let i = 0; i < 40 && t.linkedBrowser.currentURI.spec !== 'about:robots'; i++) await new Promise(r => setTimeout(r, 50));
    const before = +(t.getAttribute('usercontextid') ?? 0);
    s.change(sp.id, { way: 'tor' });
    const now = g.tabs.filter(x => x.getAttribute('moon-space') === sp.id && !x.closing);
    return [before, now.length, now.map(x => +(x.getAttribute('usercontextid') ?? 0) > 0), now.map(x => x.linkedBrowser.currentURI.spec)];
  }, M('spaces'));
  assert.equal(got[0], 0);
  assert.ok(got[1] >= 1);
  assert.ok(got[2].every(Boolean), JSON.stringify(got));
});
