import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

const LIST = `! a list
||ads.reklam.com^
||sayac.com^$third-party
@@||ads.reklam.com/gerekli.js$script
||acilir.com^$popup
##.reklam-kutusu
##a[href^="http://ads."]
haber.com##.yan-reklam
haber.com##+js(set, window.reklamVar, false)
haber.com##+js(aopr, kotuKod)
haber.com##+js(json-prune, reklamlar)
haber.com##+js(nostif, duvar)
haber.com##.kart:has-text(Sponsorlu)
haber.com#@#.serbest
##.serbest
` + '! dolgu\n'.repeat(200);
const PAGE = `<!doctype html><title>Haber</title>
<script>window.reklamVar = true; window.sonuc = { sabit: window.reklamVar, json: Object.keys(JSON.parse('{"yazi":1,"reklamlar":[1,2]}')).join() }; setTimeout(function () { /* duvar */ window.duvar = 1; }, 50); setTimeout(function () { window.olur = 1; }, 50);</script>
<script>window.kotuKod; window.kotuBitti = 1;</script>
<script src="http://ads.reklam.com/a.js"></script><script src="http://ads.reklam.com/gerekli.js"></script><script src="http://cdn.iyi.com/b.js"></script><img src="http://sayac.com/p.gif">
<div class="reklam-kutusu">x</div><div class="yan-reklam">x</div><div class="serbest">x</div><p class="kart">Sponsorlu içerik</p><p class="kart">Gerçek haber</p><a href="http://ads.x.com/">x</a>
<a id="ac" href="#" onclick="window.open('http://acilir.com/');return false">aç</a><a id="iyi" href="#" onclick="window.open('http://cdn.iyi.com/pencere');return false">aç</a>`;
let net, f;
before(async () => {
  net = await web({ 'www.haber.com': PAGE, 'ads.reklam.com': 'window.kotu = 1;', 'ads.reklam.com/gerekli.js': 'window.gerekli = 1;', 'cdn.iyi.com/b.js': 'window.iyi = 1;', 'cdn.iyi.com/pencere': '<title>Pencere</title>', 'sayac.com': '', 'acilir.com': '<title>Pop</title>' });
  f = await open({ prefs: { ...net.prefs, 'moon.shield.on': true, 'moon.shield.trackers': false, 'moon.shield.danger': false, 'moon.shield.walls': false }, files: Object.fromEntries(['easylist', 'ubo', 'quick', 'unbreak', 'turkish'].map(n => [`moon-shield/${n}.txt`, n === 'ubo' ? LIST : '! none\n'])) });
  await f.until(() => ChromeUtils.importESModule('resource://moon/shield.sys.mjs').status.rules > 0);
  await nap(500);
  await f.go('http://www.haber.com/');
  await nap(700);
});
after(async () => { await f?.close(); net?.close(); });

test('requests the lists name are stopped inside the engine, others and exceptions pass', async () => {
  await f.content();
  const got = await f.run(() => { const w = window.wrappedJSObject ?? window; return { kotu: w.kotu, gerekli: w.gerekli, iyi: w.iyi }; });
  assert.deepEqual([got.kotu ?? null, got.gerekli, got.iyi], [null, 1, 1]);
  assert.ok(!net.asked.some(a => a.startsWith('ads.reklam.com/a.js') || a.startsWith('sayac.com')), net.asked.join());
});
test('what the lists hide is gone, anywhere, per site and by its words; an exception stays', async () => {
  await f.content();
  const shown = await f.run(() => Object.fromEntries(['.reklam-kutusu', '.yan-reklam', '.serbest', '.kart', '.kart ~ .kart', 'a[href^="http://ads."]'].map(s => [s, getComputedStyle(document.querySelector(s)).display !== 'none'])));
  assert.deepEqual(shown, { '.reklam-kutusu': false, '.yan-reklam': false, '.serbest': true, '.kart': false, '.kart ~ .kart': true, 'a[href^="http://ads."]': false });
});
test('patches run before the page’s own scripts', async () => {
  await f.content();
  const got = await f.run(() => { const w = window.wrappedJSObject ?? window; return [w.sonuc.sabit, w.sonuc.json, w.kotuBitti ?? 0, w.duvar ?? 0, w.olur]; });
  assert.deepEqual(got, [false, 'yazi', 0, 0, 1]);
});
test('a tab that only pops up is closed before it loads, one the user asked for stays', async () => {
  for (const [id, n] of [['ac', 1], ['iyi', 2]]) {
    await f.content();
    const e = (await f.call('WebDriver:FindElement', { using: 'css selector', value: '#' + id })).value;
    await f.call('WebDriver:ElementClick', { id: Object.values(e)[0] });
    await nap(900);
    await f.chrome();
    assert.equal(await f.run(() => gBrowser.tabs.length), n, id);
  }
  assert.ok(!net.asked.some(a => a.startsWith('acilir.com')));
});
test('what was stopped is counted on the page', async () => {
  await f.chrome();
  assert.ok((await f.run(() => ChromeUtils.importESModule('resource://moon/shield.sys.mjs').counted(gBrowser.tabs[0].linkedBrowser))) >= 2);
});

test('the lists are fetched from their makers, and what comes is put to work', async () => {
  const net = await web({ 'lists.test': '! a list\n' + Array.from({ length: 200 }, (_, i) => `||ads${i}.test^`).join('\n') + '\n' });
  const f = await open({ prefs: { ...net.prefs, 'moon.shield.on': false } });
  try {
    const s = await f.run(async () => {
      const m = ChromeUtils.importESModule('resource://moon/shield.sys.mjs');
      for (const l of m.LISTS) l[1] = `http://lists.test/${l[0]}.txt`;
      Services.prefs.setBoolPref('moon.shield.on', true);
      await m.update(true);
      return { ...m.status, busy: null, at: null };
    });
    assert.equal(s.error, '');
    assert.ok(s.rules >= 200, `${s.rules} rules`);
    assert.equal(new Set(net.asked.filter(a => a.startsWith('lists.test/') && a.endsWith('.txt'))).size, 9);
  } finally { await f.close(); net.close(); }
});
