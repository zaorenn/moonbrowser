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

test('a protection is taken away only by the one who sits here', async () => {
  const wish = async (o, yes) => {
    writeFileSync(join(f.shared, WISH), JSON.stringify(o));
    return f.run(async yes => {
      const S = ChromeUtils.importESModule('resource://moon/sheet.sys.mjs'), was = S.ask.may, asked = [];
      S.ask.may = async l => { asked.push(...l.map(x => x.key)); return yes; };
      try { await S.take(); } finally { S.ask.may = was; }
      return asked;
    }, yes);
  };
  const on = k => f.run(k => Services.prefs.getBoolPref(k), k);
  assert.deepEqual(await wish({ 'moon.guard.on': false, 'moon.gap': 10 }, false), ['moon.guard.on']);
  assert.equal(await on('moon.guard.on'), true);
  assert.equal(await f.run(() => Services.prefs.getIntPref('moon.gap')), 10);
  assert.deepEqual(read(WISH), {});
  assert.deepEqual(await wish({ 'moon.guard.on': false }, true), ['moon.guard.on']);
  assert.equal(await on('moon.guard.on'), false);
  // putting one up asks nothing
  assert.deepEqual(await wish({ 'moon.guard.on': true, 'moon.gap': null }, false), []);
  assert.equal(await on('moon.guard.on'), true);
});

test('the question is a window of the browser, and no answer is a no', async () => {
  writeFileSync(join(f.shared, WISH), JSON.stringify({ 'moon.guard.on': false }));
  await f.run(() => { window.took = ChromeUtils.importESModule('resource://moon/sheet.sys.mjs').take(); });
  let text;
  for (let i = 0; i < 60 && !text; i++) { await nap(50); text = await f.call('WebDriver:GetAlertText').then(r => r?.value ?? r, () => ''); }
  assert.match(String(text), /FoolMoon/);
  await f.call('WebDriver:DismissAlert');
  await f.run(async () => { await window.took; });
  assert.equal(await f.run(() => Services.prefs.getBoolPref('moon.guard.on')), true);
});
