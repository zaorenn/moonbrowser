import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

let net, f;
const M = n => `resource://moon/${n}.sys.mjs`;
before(async () => { net = await web({ 'a.com': (_u, q, r) => { r.setHeader('set-cookie', 'kim=' + (q.headers.cookie ? 'tanidik' : 'yeni')); return `<title>A</title>${q.headers.cookie ?? 'cerezsiz'}`; }, 'b.com': '<title>B sayfası</title><p>b' }); f = await open({ prefs: net.prefs }); });
after(async () => { await f?.close(); net?.close(); });

test('the window wears the look, and follows the one all FoolMoon apps share', async () => {
  assert.equal(await f.run(() => document.documentElement.getAttribute('moon-material')), 'moonstone');
  const light = await f.run(async p => {
    await IOUtils.writeUTF8(PathUtils.join(p, 'theme.json'), JSON.stringify({ choice: { base: 'blood', material: 'ceramic' } }));
    ChromeUtils.importESModule('resource://moon/look.sys.mjs').reread();
    const c = getComputedStyle(document.documentElement);
    return [document.documentElement.getAttribute('moon-material'), document.documentElement.hasAttribute('moon-light'), c.colorScheme, c.getPropertyValue('--moon-canvas') === c.getPropertyValue('--toolbox-background-color')];
  }, f.shared);
  assert.deepEqual(light, ['ceramic', true, 'light', true]);
});
test('the name is MoonBrowser wherever the engine says its own', async () => {
  const got = await f.run(async () => [Services.strings.createBundle('chrome://branding/locale/brand.properties').GetStringFromName('brandShortName'), await new Localization(['branding/brand.ftl']).formatValue('-brand-full-name').catch(() => ''), (await document.l10n.formatValue('menu-about')) ?? '', document.title]);
  assert.equal(got[0], 'MoonBrowser');
  assert.ok(!/Firefox|Mozilla/.test(got.join()), got.join(' | '));
});
test('spaces: tabs stay with theirs, the last one closed leaves an empty page, a removed space gives its tabs back', async () => {
  const got = await f.run(async M => {
    const s = ChromeUtils.importESModule(M), g = gBrowser, p = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }, shown = () => g.visibleTabs.length, out = [];
    g.addTab('about:blank', p);
    out.push(shown());
    const work = s.add('İş');
    s.go(window, work.id);
    out.push(shown(), window.moon.space === work.id);
    g.addTab('about:blank', p);
    out.push(shown());
    for (const t of [...g.visibleTabs]) g.removeTab(t);
    await new Promise(r => setTimeout(r, 100));
    out.push(shown(), window.moon.space === work.id);
    s.go(window, s.spaces().list[0].id);
    out.push(shown());
    s.remove(work.id);
    out.push(shown(), s.spaces().list.length);
    return out;
  }, M('spaces'));
  assert.deepEqual(got, [2, 1, true, 2, 1, true, 2, 3, 1]);
});
test('spaces are written for the other apps, and a change of theirs is taken', async () => {
  await f.run(async M => { const s = ChromeUtils.importESModule(M); s.add('Okul'); await new Promise(r => setTimeout(r, 300)); }, M('spaces'));
  const v = JSON.parse(readFileSync(join(f.shared, 'spaces.json'), 'utf8'));
  // the first space is named in the engine's language
  assert.ok(['Ev', 'Home'].includes(v.list[0].name), v.list[0].name);
  assert.deepEqual(v.list.slice(1).map(s => s.name), ['Okul']);
  assert.equal(v.active, v.list[0].id);
});
test('a space with cookies of its own is signed in apart', async () => {
  const seen = await f.run(async M => {
    const s = ChromeUtils.importESModule(M), g = gBrowser, look = async () => { const t = g.selectedTab; BrowserTestWait: for (let i = 0; i < 60; i++) { if (t.linkedBrowser.currentURI.spec.startsWith('http://a.com') && !t.hasAttribute('busy')) break BrowserTestWait; await new Promise(r => setTimeout(r, 50)); } return SpecialRead(t.linkedBrowser); };
    async function SpecialRead(b) { return b.browsingContext.currentWindowGlobal.getActor('MarionetteCommands') && (await b.getTabBrowser) ? '' : ''; }
    const p = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
    const own = s.spaces().list[1];
    s.change(own.id, { own: true });
    g.selectedTab = g.addTab('http://a.com/', p); await look();
    const home = g.selectedTab.getAttribute('usercontextid');
    s.go(window, own.id);
    g.selectedTab = g.addTab('http://a.com/', p); await look();
    const away = g.selectedTab.getAttribute('usercontextid');
    const at = j => Services.cookies.getCookiesFromHost('a.com', { userContextId: j }).length;
    return [home, +away > 0, at(0), at(+away)];
  }, M('spaces'));
  assert.deepEqual(seen, [null, true, 1, 1]);
});
test('a tab that rests gives its process back, keeps its place and wakes', async () => {
  const got = await f.run(async (R, S) => {
    const s = ChromeUtils.importESModule(S), r = ChromeUtils.importESModule(R), g = gBrowser;
    s.go(window, s.spaces().list[0].id);
    const t = g.addTab('http://b.com/', { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    for (let i = 0; i < 60 && (t.label !== 'B sayfası' || t.hasAttribute('busy')); i++) await new Promise(x => setTimeout(x, 50));
    const before = t.hasAttribute('pending');
    await r.restAll();
    const during = [t.hasAttribute('pending'), t.label, !!t.linkedPanel];
    g.selectedTab = t;
    for (let i = 0; i < 60 && t.hasAttribute('pending'); i++) await new Promise(x => setTimeout(x, 50));
    return [before, ...during, t.hasAttribute('pending')];
  }, M('rest'), M('spaces'));
  assert.deepEqual(got, [false, true, 'B sayfası', false, false]);
});
test('a wave goes out over the shared folder and cleans up after itself', async () => {
  const n = await f.run(async M => { const m = ChromeUtils.importESModule(M); /* build machines have animations off, and then there is rightly no wave */ Services.prefs.setIntPref('ui.prefersReducedMotion', 0); while (matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(r => setTimeout(r, 20)); await m.tide(100, 100); const during = document.querySelectorAll('.moon-tide').length; await new Promise(r => setTimeout(r, 1800)); return [during, document.querySelectorAll('.moon-tide').length]; }, M('motion'));
  assert.deepEqual(n, [1, 0]);
  assert.ok(JSON.parse(readFileSync(join(f.shared, 'tide.json'), 'utf8')).at > 0);
});
test('nothing of MoonBrowser’s complains', async () => {
  await nap(300);
  const bad = await f.run(() => Services.console.getMessageArray().filter(m => m instanceof Ci.nsIScriptError && /moon/.test(m.sourceName ?? '') && !(m.flags & 1)).map(m => m.errorMessage + ' @' + m.sourceName + ':' + m.lineNumber));
  assert.deepEqual(bad, []);
  assert.ok(!/moon: /.test(f.out), f.out.split('\n').filter(l => /moon: /.test(l)).join('\n'));
});
