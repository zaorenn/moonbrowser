import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fox } from './fox.mjs';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

test('the next start loads no pinned site by itself, but one that may send notifications, and comes back to the page it was left on', async () => {
  // (not kept in the cache, so that every load is seen here)
  const page = name => (_u, _q, r) => { r.setHeader('cache-control', 'no-store'); return `<title>${name}</title>`; };
  const net = await web({ 'quiet.test': page('Quiet'), 'mail.test': page('Mail'), 'far.test': page('Far') }), root = mkdtempSync(join(tmpdir(), 'moonbrowser-'));
  const prefs = { ...net.prefs, 'browser.startup.page': 3, 'moon.shield.on': false, 'moon.places.seeded': true }, env = { FOOLMOON_SHARED: root, MOONBROWSER_ALONE: '1' };
  try {
    let f = await open({ profile: undefined }); // (lays MoonBrowser over the engine)
    await f.close();
    f = await Fox.open({ engine: process.env.MOONBROWSER_ENGINE, profile: join(root, 'p'), prefs, env });
    await f.chrome();
    await f.run(async () => {
      const by = Services.scriptSecurityManager.getSystemPrincipal();
      for (const u of ['http://quiet.test/', 'http://mail.test/']) gBrowser.pinTab(gBrowser.addTab(u, { triggeringPrincipal: by }));
      const first = gBrowser.selectedTab;
      gBrowser.selectedTab = gBrowser.addTab('http://far.test/', { triggeringPrincipal: by });
      gBrowser.removeTab(first);
      Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipalFromOrigin('http://mail.test'), 'desktop-notification', Services.perms.ALLOW_ACTION);
      const { TabStateFlusher } = ChromeUtils.importESModule('resource:///modules/sessionstore/TabStateFlusher.sys.mjs');
      while (gBrowser.tabs.some(t => t.hasAttribute('busy'))) await new Promise(r => setTimeout(r, 50));
      await TabStateFlusher.flushWindow(window);
    });
    await f.run(() => { setTimeout(() => Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit), 50); });
    for (let i = 0; i < 100 && f.child.exitCode === null; i++) await nap(100);
    net.asked.length = 0;
    f = await Fox.open({ engine: process.env.MOONBROWSER_ENGINE, profile: join(root, 'p'), prefs, env });
    try {
      await f.chrome();
      for (let i = 0; i < 60 && !net.asked.includes('mail.test/'); i++) await nap(150);
      await nap(1000);
      assert.deepEqual(net.asked.filter(a => a.endsWith('.test/')).sort(), ['far.test/', 'mail.test/']);
      assert.deepEqual(await f.run(() => gBrowser.tabs.map(t => [t.label, t.hasAttribute('pending'), t.selected])), [['Quiet', true, false], ['Mail', false, false], ['Far', false, true]]);
    } finally { await f.close(); }
  } finally { net.close(); for (let i = 0; i < 20; i++) try { rmSync(root, { recursive: true, force: true }); break; } catch { await nap(150); } }
});
