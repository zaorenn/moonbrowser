// Tabs that rest: one nobody looks at is put to sleep, one something was typed into is not, until its page is another.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

let net, f;
before(async () => {
  net = await web({ 'a.test': '<title>A</title><p>a', 'b.test': '<title>B</title><input id=q>', 'c.test': '<title>C</title>' });
  f = await open({ prefs: net.prefs });
});
after(async () => { await f?.close(); net?.close(); });

const opened = (url, title) => f.run(async (url, title) => {
  const t = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  gBrowser.selectedTab = t;
  for (let i = 0; i < 100 && (t.label !== title || t.hasAttribute('busy')); i++) await new Promise(r => setTimeout(r, 50));
}, url, title);
const asleep = () => f.run(async () => {
  await ChromeUtils.importESModule('resource://moon/bridge.sys.mjs').answers.rest();
  return Object.fromEntries(gBrowser.tabs.filter(t => /^[ABC]$/.test(t.label)).map(t => [t.label, t.hasAttribute('pending')]));
});

test('a tab something was typed into does not sleep', async () => {
  await opened('http://a.test/', 'A');
  await opened('http://b.test/', 'B');
  await f.call('WebDriver:SwitchToWindow', { handle: await f.run(() => ChromeUtils.importESModule('chrome://remote/content/shared/NavigableManager.sys.mjs').NavigableManager.getIdForBrowser(gBrowser.selectedBrowser)) });
  await f.content();
  const el = await f.call('WebDriver:FindElement', { using: 'css selector', value: '#q' });
  await f.call('WebDriver:ElementSendKeys', { id: Object.values(el.value ?? el)[0], text: 'half a letter' });
  await f.chrome();
  await opened('http://c.test/', 'C');
  await nap(300);
  assert.deepEqual(await asleep(), { A: true, B: false, C: false });
  // the page goes on to another: nothing typed is there any more
  await f.run(async () => {
    const t = gBrowser.tabs.find(t => t.label === 'B');
    t.linkedBrowser.fixupAndLoadURIString('http://b.test/?2', { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    for (let i = 0; i < 100 && !(t.linkedBrowser.currentURI.spec.endsWith('?2') && !t.hasAttribute('busy')); i++) await new Promise(r => setTimeout(r, 50));
  });
  assert.equal((await asleep()).B, true);
});
