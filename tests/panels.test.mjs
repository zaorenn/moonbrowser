// Web panels: sites kept at the side, opened as a card in their phone layout, one alive at a time, let go when put away.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';
import { web } from './web.mjs';

let net, f;
const P = 'resource://moon/panels.sys.mjs';
before(async () => {
  net = await web({ 'chat.com': (u, q) => `<title>Chat</title><p id="ua">${q.headers['user-agent']}</p>`, 'cal.com': '<title>Cal</title>' });
  f = await open({ prefs: net.prefs });
});
after(async () => { await f?.close(); net?.close(); });

test('a site kept at the side opens as a card, in its phone layout, and goes away again', async () => {
  await f.chrome();
  await f.run(P => { const p = ChromeUtils.importESModule(P); p.add('http://chat.com/'); p.add('http://cal.com/'); p.add('javascript:alert(1)'); }, P);
  assert.deepEqual(await f.until(() => [...document.querySelectorAll('#moon-panels > button[data-url]')].map(b => b.dataset.url).join(' ')), 'http://chat.com/ http://cal.com/');
  assert.ok(await f.run(() => document.querySelector('#moon-panels > button[data-url]').getBoundingClientRect().width) >= 24, 'the stones are drawn');
  await f.run(() => document.querySelector('#moon-panels > button[data-url="http://chat.com/"]').click());
  const seen = await f.until(() => { const b = document.querySelector('#moon-panel browser'); return b?.contentTitle === 'Chat' && { open: document.documentElement.hasAttribute('moon-panel'), mark: !!document.querySelector('#moon-panels > button[open]'), w: Math.round(document.getElementById('moon-panel').getBoundingClientRect().width) }; });
  assert.equal(seen.open, true);
  assert.equal(seen.mark, true);
  assert.ok(seen.w > 200 && seen.w <= 422, String(seen.w));
  assert.match(net.asked.join(' '), /chat\.com/);
  // another panel takes its place: one lives at a time
  await f.run(() => document.querySelector('#moon-panels > button[data-url="http://cal.com/"]').click());
  assert.equal(await f.until(() => document.querySelector('#moon-panel browser')?.contentTitle === 'Cal' && document.querySelectorAll('#moon-panel').length), 1);
  // pressed again, it is put away; let go at once when asked
  await f.run(() => document.querySelector('#moon-panels > button[data-url="http://cal.com/"]').click());
  assert.deepEqual(await f.run(() => [document.documentElement.hasAttribute('moon-panel'), document.getElementById('moon-panel')?.hidden]), [false, true]);
  await f.run(P => ChromeUtils.importESModule(P).close(window, true), P);
  assert.equal(await f.run(() => document.getElementById('moon-panel')), null);
  // a right click takes a stone away
  await f.run(() => document.querySelector('#moon-panels > button[data-url="http://chat.com/"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  assert.deepEqual(await f.run(P => ChromeUtils.importESModule(P).list(), P), ['http://cal.com/']);
});

test('a panel asks for the phone layout', async () => {
  await f.run(P => ChromeUtils.importESModule(P).open(window, 'http://chat.com/'), P);
  const ua = await f.until(() => document.querySelector('#moon-panel browser')?.contentTitle === 'Chat' && document.querySelector('#moon-panel browser').browsingContext.customUserAgent);
  assert.match(ua, /Android .*Mobile/);
  await f.run(P => ChromeUtils.importESModule(P).close(window, true), P);
});
