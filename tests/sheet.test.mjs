// MoonBrowser's settings in FoolMoon's Settings: put up as they are, changed from there, and never by anything a setting does not take.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nap, open } from './setup.mjs';

const WISH = 'settings.moonbrowser.wish.json';
let f;
const read = n => { try { return JSON.parse(readFileSync(join(f.shared, n), 'utf8')); } catch { return null; } };
const sheet = async (is = () => true) => { for (let i = 0; i < 80; i++) { const v = read('settings.moonbrowser.json'); if (v && is(v)) return v; await nap(100); } throw new Error('no such sheet'); };
const item = (v, key) => v.pages.flatMap(p => p.items).find(x => x.key === key);
const take = () => f.run(async () => { await ChromeUtils.importESModule('resource://moon/sheet.sys.mjs').take(); return true; });

before(async () => { f = await open({ shared: { [WISH]: JSON.stringify({ 'moon.gap': 12 }) } }); });
after(() => f?.close());

test('a wish made while the browser was closed is carried out, and the sheet says so', async () => {
  const v = await sheet(x => item(x, 'moon.gap')?.value === 12);
  assert.equal(v.app, 'moonbrowser');
  assert.equal(item(v, 'moon.gap').default, 8);
  assert.deepEqual(read(WISH), {});
  const keys = v.pages.flatMap(p => p.items.map(x => x.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(v.pages.every(p => p.title && p.items.length));
  assert.ok(v.pages.flatMap(p => p.items).every(x => x.title && x.value !== undefined && x.value !== null));
  // what stands on a page here and may hold a password is not told in a plain file
  assert.ok(!keys.some(k => k.includes('proxy')));
});

test('a change made in the browser reaches the sheet', async () => {
  await f.run(() => Services.prefs.setBoolPref('moon.palette', false));
  await sheet(x => item(x, 'moon.palette').value === false);
});

test('what a setting does not take changes nothing and is struck out', async () => {
  writeFileSync(join(f.shared, WISH), JSON.stringify({ 'moon.gap': 900, 'moon.palette': 'no', 'sidebar.visibility': 'gone', 'signon.autofillForms': true, 'moon.guard.on': null, 'moon.rest.keep': ' mail.example.com ' }));
  await take();
  const now = await f.run(() => ['moon.gap', 'moon.palette', 'signon.autofillForms', 'moon.guard.on'].map(k => (Services.prefs.getPrefType(k) === Services.prefs.PREF_INT ? Services.prefs.getIntPref(k) : Services.prefs.getBoolPref(k))));
  assert.deepEqual(now, [12, false, false, true]);
  assert.equal(await f.run(() => Services.prefs.getStringPref('moon.rest.keep')), 'mail.example.com');
  assert.deepEqual(read(WISH), {});
});

test('null puts a setting back as it came', async () => {
  writeFileSync(join(f.shared, WISH), JSON.stringify({ 'moon.gap': null, 'moon.palette': null }));
  await take();
  const v = await sheet(x => item(x, 'moon.gap').value === 8);
  assert.equal(item(v, 'moon.palette').value, true);
});
