// What the window costs to draw. With software drawing, an element drawn see-through (0 < opacity < 1) costs a picture of its own the
// size of the window: two pale buttons once held 16 MB. At rest nothing of the window is drawn that way; what is pale is pale in its ink.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { open, nap } from './setup.mjs';

let f;
before(async () => {
  f = await open({ prefs: { 'moon.places.seeded': false } }); // the quick places: sleeping pinned tabs and panel stones
  await nap(1500);
  await f.chrome();
  await f.run(() => gBrowser.addTab('about:robots', { createLazyBrowser: true, triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }));
  await nap(300);
});
after(async () => { await f?.close(); });

test('at rest, nothing of the window is drawn see-through', async () => {
  const seen = await f.run(() => {
    const out = [];
    const walk = n => {
      for (const e of n.children ?? []) {
        const c = getComputedStyle(e);
        if (c.display === 'none') continue;
        const o = +c.opacity, r = e.getBoundingClientRect();
        if (o > 0 && o < 1 && c.visibility !== 'hidden' && r.width * r.height > 64) out.push(`${e.localName}${e.id ? '#' + e.id : ''} ${c.opacity}`);
        walk(e);
        if (e.shadowRoot) walk(e.shadowRoot);
      }
    };
    walk(document.documentElement);
    return out;
  });
  assert.deepEqual(seen, []);
});
