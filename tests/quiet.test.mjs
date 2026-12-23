// What the browser does when nobody asks anything of it: nothing.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nap, open } from './setup.mjs';

const dir = mkdtempSync(join(tmpdir(), 'moon-quiet-')), profile = join(dir, 'p');
let f;
before(async () => {
  // the first start lays the quick places; the second finds them as any start does
  f = await open({ prefs: { 'moon.places.seeded': false }, profile });
  await f.until(() => gBrowser.tabs.filter(t => t.pinned).length === 2);
  await f.close();
  f = await open({ prefs: { 'browser.startup.page': 1 }, profile });
});
after(async () => { await f?.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

test('a pinned tab nobody opened has no process, and keeps its mark', async () => {
  await f.until(() => { const p = gBrowser.tabs.filter(t => t.pinned); return p.length === 2 && p.every(t => !t.linkedPanel && t.hasAttribute('pending') && t.getAttribute('image')); });
  await f.until(async () => !(await ChromeUtils.requestProcInfo()).children.some(c => /whatsapp|instagram/.test(c.origin ?? '')));
  // and it opens as ever
  assert.equal(await f.run(() => gBrowser.tabs.find(t => t.pinned).linkedBrowser.currentURI.spec), 'https://web.whatsapp.com/');
});
test('the wall comes to rest when no one touches the page, and wakes at a touch', async () => {
  const drawn = () => f.run(() => { const c = gBrowser.selectedBrowser.contentDocument.querySelector('#wall canvas'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((a, v) => (a * 31 + v) % 1000003, 7); });
  await f.until(() => gBrowser.selectedBrowser.contentDocument?.querySelector('#wall canvas'));
  // (motion is on, also where Windows has it turned off, as GitHub's machines do)
  await f.run(() => Services.prefs.setIntPref('ui.prefersReducedMotion', 0));
  await f.run(() => gBrowser.selectedBrowser.contentWindow.moonHome.wall());
  await nap(17500);
  const one = await drawn();
  await nap(1500);
  assert.equal(await drawn(), one, 'it stands still');
  await f.run(() => { const w = gBrowser.selectedBrowser.contentWindow; w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Shift' })); });
  await nap(1500);
  assert.notEqual(await drawn(), one, 'it moves again');
});
test('nothing of the page or the window moves on without end', async () => {
  // (a transition that is started anew before it ends once had the window drawn at the screen's full rate, for a clock's hand)
  const seen = await f.run(async () => {
    const out = new Set();
    for (let i = 0; i < 25; i++) { for (const d of [document, gBrowser.selectedBrowser.contentDocument]) for (const a of d.getAnimations({ subtree: true })) if (a.playState === 'running') out.add((a.animationName ?? a.transitionProperty) + ' ' + a.effect?.target?.localName); await new Promise(r => setTimeout(r, 100)); }
    return [...out];
  });
  assert.deepEqual(seen, []);
});
