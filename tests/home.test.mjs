// The home page: a live wall of our own or the user's picture, dimmed to taste; the engine it asks; where the browser begins.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open } from './setup.mjs';

let f;
const dir = mkdtempSync(join(tmpdir(), 'moon-wall-')), pic = join(dir, 'duvar.png');
// a 1×1 red picture
writeFileSync(pic, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
before(async () => {
  f = await open();
  await f.chrome();
  await f.run(() => gBrowser.selectedBrowser.fixupAndLoadURIString('chrome://moon/content/start.html', { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }));
  await f.until(() => gBrowser.selectedBrowser.contentDocument?.querySelectorAll('#engines button').length > 0);
});
after(async () => { await f?.close(); });
const page = (fn, ...a) => f.run(fn, ...a);

test('the home opens on a live wall of our own, with the clock', async () => {
  const r = await page(() => { const d = gBrowser.selectedBrowser.contentDocument, c = d.querySelector('#wall canvas'); return { walled: d.documentElement.hasAttribute('walled'), w: c?.width, full: d.documentElement.clientWidth, clock: d.querySelector('#clock time').textContent }; });
  assert.equal(r.walled, true);
  assert.ok(r.w > 0 && r.w <= Math.ceil(r.full / 4) + 1, `drawn small and stretched: ${r.w} of ${r.full}`);
  assert.match(r.clock, /^\d{1,2}[:.]\d{2}/);
});

test('every wall can be picked, dimmed and softened, and a picture of the user\'s own is kept in the profile', async () => {
  const seen = await page(async () => {
    const d = gBrowser.selectedBrowser.contentDocument, out = {}, P = Services.prefs, wait = () => new Promise(r => setTimeout(r, 120));
    d.querySelector('#walls [data-kind="tide"]').click(); await wait();
    out.tide = [P.getStringPref('moon.start.wall'), !!d.querySelector('#wall canvas')];
    d.querySelector('#walls [data-kind="stone"]').click(); await wait();
    out.stone = [d.documentElement.hasAttribute('walled'), d.querySelector('#wall').children.length];
    const dim = d.getElementById('dim'); dim.value = 60; dim.dispatchEvent(new Event('input')); await wait();
    const blur = d.getElementById('blur'); blur.value = 8; blur.dispatchEvent(new Event('input')); await wait();
    out.tuned = [d.getElementById('wall').style.getPropertyValue('--dim'), d.getElementById('wall').hasAttribute('blur')];
    return out;
  });
  assert.deepEqual(seen.tide, ['tide', true]);
  assert.deepEqual(seen.stone, [false, 0]);
  assert.deepEqual(seen.tuned, ['0.6', true]);
  const mine = await page(async pic => {
    const d = gBrowser.selectedBrowser.contentDocument, w = d.defaultView;
    const ok = await w.moonHome.keep(pic, 'image');
    const no = await w.moonHome.keep(pic, 'video');
    await new Promise(r => setTimeout(r, 200));
    const img = d.querySelector('#wall img');
    for (let i = 0; i < 40 && !img?.naturalWidth; i++) await new Promise(r => setTimeout(r, 50));
    const kept = Services.prefs.getStringPref('moon.start.wallFile', '');
    return { ok, no, kept, inProfile: kept.startsWith(PathUtils.profileDir), drawn: img?.naturalWidth };
  }, pic);
  assert.equal(mine.ok, true);
  assert.equal(mine.no, false, 'a picture is not taken for a film');
  assert.ok(mine.inProfile, mine.kept);
  assert.equal(mine.drawn, 1);
});

test('the engine is changed from the groove, and the browser can go on where it was left', async () => {
  const r = await page(async () => {
    const d = gBrowser.selectedBrowser.contentDocument;
    const { SearchService: S } = ChromeUtils.importESModule('moz-src:///toolkit/components/search/SearchService.sys.mjs');
    const was = (await S.getDefault()).name;
    const other = [...d.querySelectorAll('#engines button')].find(b => b.getAttribute('aria-checked') === 'false');
    other.click();
    for (let i = 0; i < 40 && (await S.getDefault()).name === was; i++) await new Promise(r => setTimeout(r, 50));
    const now = (await S.getDefault()).name;
    for (let i = 0; i < 40 && d.getElementById('engine').title !== now; i++) await new Promise(r => setTimeout(r, 50));
    const resume = d.getElementById('resume');
    resume.click();
    const on = Services.prefs.getIntPref('browser.startup.page');
    resume.click();
    return { was, now, picked: other.textContent, shown: d.getElementById('engine').title, on, off: Services.prefs.getIntPref('browser.startup.page') };
  });
  assert.notEqual(r.now, r.was);
  assert.equal(r.now, r.picked);
  assert.equal(r.shown, r.now, 'the groove shows the new engine');
  assert.equal(r.on, 3);
  assert.equal(r.off, 1);
});

test('six layouts and three more live walls: each is picked from the card and held as a pref', async () => {
  const r = await page(async () => {
    const d = gBrowser.selectedBrowser.contentDocument, P = Services.prefs, wait = () => new Promise(r => setTimeout(r, 120)), out = {};
    const buttons = [...d.querySelectorAll('#layouts button')].map(b => b.dataset.layout);
    for (const l of buttons) {
      d.querySelector(`#layouts [data-layout="${l}"]`).click(); await wait();
      const shown = x => { const e = d.querySelector(x); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; };
      out[l] = [P.getStringPref('moon.start.layout'), d.documentElement.getAttribute('layout'), shown('#greet'), shown('#moon'), shown('#clock'), shown('#groove'),
        d.querySelector(`#layouts [data-layout="${l}"]`).getAttribute('aria-checked')];
    }
    d.querySelector('#layouts [data-layout="shelf"]').click(); await wait();
    const W = d.getElementById('widgets'), cal = W.querySelector('.days');
    out.widgets = { shown: !W.hidden && W.querySelectorAll('.widget').length === 3, ticks: W.querySelectorAll('.dial line.tick, .dial line.mark').length,
      days: cal.querySelectorAll('span:not(:empty)').length === new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate(), today: cal.querySelectorAll('.today').length, moon: !!W.querySelector('.orb .lit').getAttribute('d') };
    // the groove stays inside the card's glass
    d.querySelector('#layouts [data-layout="card"]').click(); await wait();
    const m = d.querySelector('main').getBoundingClientRect(), g = d.getElementById('groove').getBoundingClientRect();
    out.inside = g.left >= m.left && g.right <= m.right;
    const walls = {};
    for (const k of ['silk', 'dusk', 'aurora', 'dune', 'ember']) {
      d.querySelector(`#walls [data-kind="${k}"]`).click(); await wait();
      const c = d.querySelector('#wall canvas'), px = c?.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      // drawn, and not one flat colour
      let lo = 255, hi = 0;
      for (let i = 0; px && i < px.length; i += 4) { const v = px[i] + px[i + 1] + px[i + 2]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      walls[k] = !!c && hi - lo > 12;
    }
    out.walls = walls;
    P.clearUserPref('moon.start.layout');
    return { buttons, ...out };
  });
  assert.deepEqual(r.buttons, ['shelf', 'moon', 'clock', 'bare', 'greet', 'board', 'card']);
  assert.deepEqual(r.shelf, ['shelf', 'shelf', false, false, true, true, 'true']);
  assert.deepEqual(r.widgets, { shown: true, ticks: 12, days: true, today: 1, moon: true });
  //               pref      attr      greet  moon   clock  groove checked
  assert.deepEqual(r.moon, ['moon', 'moon', false, true, true, true, 'true']);
  assert.deepEqual(r.clock, ['clock', 'clock', false, false, true, true, 'true']);
  assert.deepEqual(r.bare, ['bare', 'bare', false, false, false, true, 'true']);
  assert.deepEqual(r.greet, ['greet', 'greet', true, false, true, true, 'true']);
  assert.deepEqual(r.board, ['board', 'board', false, true, true, true, 'true']);
  assert.deepEqual(r.card, ['card', 'card', false, false, true, true, 'true']);
  assert.equal(r.inside, true);
  assert.deepEqual(r.walls, { silk: true, dusk: true, aurora: true, dune: true, ember: true });
});
