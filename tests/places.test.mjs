// Quick places and passwords of one's own.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';
import { web } from './web.mjs';

let f, net;
before(async () => { net = await web({ 'site.test': '<title>Site</title><form><input name=u><input type=password name=p></form>' }); f = await open({ prefs: { 'moon.places.seeded': false, ...net.prefs } }); });
after(async () => { await f?.close(); net?.close(); });

test('the first start lays WhatsApp and Instagram at the top, unloaded, and the AI chats at the side', async () => {
  await f.chrome();
  const seen = await f.until(() => { const p = gBrowser.tabs.filter(t => t.pinned); return p.length === 2 && p.map(t => [t.label, t.linkedPanel ? 'loaded' : 'lazy', t.linkedBrowser.currentURI.spec]); });
  assert.deepEqual(seen.map(s => s[0]), ['WhatsApp', 'Instagram']);
  assert.deepEqual(seen.map(s => s[1]), ['lazy', 'lazy']);
  assert.ok(await f.run(() => gBrowser.tabs.filter(t => t.pinned).every(t => /^data:image\/svg/.test(t.getAttribute('image')))), 'each has our mark');
  assert.ok(await f.run(() => [...document.querySelectorAll('#moon-panels img')].every(i => i.src.startsWith('data:image/svg'))), 'the AI chats have marks');
  assert.deepEqual(await f.run(() => ChromeUtils.importESModule('resource://moon/panels.sys.mjs').list()), ['https://chatgpt.com/', 'https://claude.ai/', 'https://gemini.google.com/']);
  // only once: a second call lays nothing
  assert.equal(await f.run(() => ChromeUtils.importESModule('resource://moon/places.sys.mjs').seed(window)), false);
  assert.equal(await f.run(() => gBrowser.tabs.filter(t => t.pinned).length), 2);
});

test('a saved password is filled only in the space it was saved in', async () => {
  const r = await f.run(async () => {
    const V = ChromeUtils.importESModule('resource://moon/vault.sys.mjs');
    const S = ChromeUtils.importESModule('resource://moon/spaces.sys.mjs');
    const work = S.add('İş'), jar = S.jar(work), third = S.jar(S.add('Okul'));
    const mk = (u, p) => { const l = Cc['@mozilla.org/login-manager/loginInfo;1'].createInstance(Ci.nsILoginInfo); l.init('http://site.test', 'http://site.test', null, u, p, '', ''); return l; };
    V.savingFrom(jar);
    const a = await Services.logins.addLoginAsync(mk('work@x', 'w-secret'));
    V.savingFrom(0);
    const b = await Services.logins.addLoginAsync(mk('home@x', 'h-secret'));
    const ask = async j => {
      const tab = gBrowser.addTab('http://site.test/', { userContextId: j, triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(), inBackground: true });
      for (let i = 0; i < 100 && tab.linkedBrowser.contentTitle !== 'Site'; i++) await new Promise(r => setTimeout(r, 50));
      const actor = tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor('LoginManager');
      const found = await actor.sendLoginDataToChild('http://site.test', 'http://site.test', {}).catch(e => ({ err: String(e) }));
      gBrowser.removeTab(tab);
      return found.err ?? found.logins.map(l => l.username);
    };
    return { work: await ask(jar), home: await ask(0), other: await ask(third), marks: [V.jarOf(a.guid) === jar, V.jarOf(b.guid)], newOwn: work.own };
  });
  assert.equal(r.newOwn, true, 'a new space has cookies of its own');
  assert.deepEqual(r.marks, [true, 0]);
  assert.deepEqual(r.work, ['work@x']);
  assert.deepEqual(r.home, ['home@x']);
  assert.deepEqual(r.other, []);
});
