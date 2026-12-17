// The home page shows every often-visited site with its own sign: kept by the browser, else asked once from the site itself.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';
import { web } from './web.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
let f, net;
before(async () => {
  net = await web({
    'signed.test/apple-touch-icon.png': (_u, _q, r) => { r.setHeader('content-type', 'image/png'); return PNG; },
    'signed.test': '<title>S</title>',
    'plain.test': '<title>P</title>',
  });
  f = await open({ prefs: net.prefs });
  await f.chrome();
  await f.run(async () => {
    const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');
    await PlacesUtils.history.insertMany(['http://signed.test/', 'http://plain.test/'].map(url => ({ url, title: url, visits: Array.from({ length: 12 }, (_, k) => ({ date: new Date(Date.now() - (k + 1) * 3600e3), transition: PlacesUtils.history.TRANSITIONS.TYPED })) })));
    await PlacesUtils.withConnectionWrapper('t', db => db.execute('UPDATE moz_places SET frecency = 2000, recalc_frecency = 0'));
    Services.prefs.setStringPref('moon.start.layout', 'board');
    gBrowser.selectedBrowser.fixupAndLoadURIString('chrome://moon/content/start.html', { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  });
});
after(async () => { await f?.close(); net?.close(); });

test('a site with a sign shows it, and it is kept; a site without one gets a monogram of its own colour', async () => {
  const r = await f.until(() => {
    const d = gBrowser.selectedBrowser.contentDocument, a = [...(d?.querySelectorAll('#often a') ?? [])];
    const s = a.find(x => x.href.includes('signed.test')), p = a.find(x => x.href.includes('plain.test'));
    if (!s?.querySelector('i[pictured] img') || !p) return null;
    const i = p.querySelector('i');
    return { pictured: true, plain: !i.hasAttribute('pictured'), letter: i.textContent, hue: i.style.getPropertyValue('--h') !== '', bg: getComputedStyle(i).backgroundImage.startsWith('linear-gradient') };
  });
  assert.deepEqual(r, { pictured: true, plain: true, letter: 'P', hue: true, bg: true });
  const kept = await f.run(async () => {
    const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');
    const x = await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI('http://signed.test/'));
    return x?.uri?.spec ?? null;
  });
  assert.equal(kept, 'http://signed.test/apple-touch-icon.png');
  // each asked once: the touch icon, and for the plain site both before giving up
  assert.deepEqual(net.asked.filter(x => /icon/.test(x)).sort(), ['plain.test/apple-touch-icon.png', 'plain.test/favicon.ico', 'signed.test/apple-touch-icon.png']);
});
