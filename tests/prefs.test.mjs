import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fox } from './fox.mjs';
import { DEFAULTS, ONCE } from '../moon/modules/prefs.sys.mjs';
import { open } from './setup.mjs';

// read by the engine though it gives them no value of its own
const QUIET = ['network.trr.bootstrapAddr', 'toolkit.telemetry.updatePing.enabled', 'datareporting.policy.firstRunURL', 'browser.startup.homepage_override.mstone', 'browser.contentblocking.category', 'sidebar.verticalTabs.dragToPinPromo.dismissed', 'sidebar.new-sidebar.has-used'];
// the same in one of the two engines a PC may have (the ESR of before, until the new one is there), but not in the other
const OLDER = ['sidebar.revamp', 'browser.nova.enabled'];

test('every setting MoonBrowser gives is one the engine knows, of the same kind, and not what it had anyway', async () => {
  const f = await Fox.open({ engine: process.env.MOONBROWSER_ENGINE, arg0: [], env: { MOONBROWSER_OFF: '1' }, prefs: { 'remote.prefs.recommended': false, 'termsofuse.bypassNotification': true } });
  try {
    await f.chrome();
    // (the engine's own start page writes its settings a moment after the window is there: on a slow PC that takes seconds)
    await f.run(async () => { gBrowser.selectedTab = gBrowser.addTrustedTab('about:home'); for (let i = 0; i < 300 && !Services.prefs.getDefaultBranch('').getPrefType('browser.newtabpage.activity-stream.feeds.section.topstories'); i++) await new Promise(r => setTimeout(r, 50)); });
    const all = { ...DEFAULTS, ...ONCE };
    const got = await f.run(l => Object.fromEntries(l.map(k => { const b = Services.prefs.getDefaultBranch(''), t = b.getPrefType(k); try { return [k, t === 0 ? null : t === 128 ? b.getBoolPref(k) : t === 64 ? b.getIntPref(k) : b.getStringPref(k)]; } catch { return [k, null]; } })), Object.keys(all));
    const unknown = Object.keys(all).filter(k => got[k] === null && !k.startsWith('moon.') && !QUIET.includes(k));
    const odd = Object.entries(all).filter(([k, v]) => got[k] !== null && typeof got[k] !== typeof v).map(([k]) => k);
    const same = Object.entries(all).filter(([k, v]) => got[k] === v && !OLDER.includes(k)).map(([k]) => k);
    assert.deepEqual({ unknown, odd, same }, { unknown: [], odd: [], same: [] });
  } finally { await f.close(); }
});
test('they are in force, and what the user changes wins', async () => {
  const f = await open({ prefs: { 'browser.newtab.preload': true } });
  try {
    assert.deepEqual(await f.run(() => ['network.trr.mode', 'dom.popup_maximum'].map(k => Services.prefs.getIntPref(k)).concat(Services.prefs.getBoolPref('browser.newtab.preload'), Services.prefs.getStringPref('browser.contentblocking.category'))), [2, 4, true, 'strict']);
  } finally { await f.close(); }
});
test('the first start greets with no card of Mozilla\'s, and nothing is sent', async () => {
  const f = await open();
  try {
    assert.deepEqual(await f.run(async () => {
      await new Promise(r => setTimeout(r, 4000));
      return { card: !!window.gDialogBox?.isOpen, bars: document.querySelectorAll('notification-message').length, upload: Services.prefs.getBoolPref('datareporting.healthreport.uploadEnabled', false) };
    }), { card: false, bars: 0, upload: false });
  } finally { await f.close(); }
});
