import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';
import { web } from './web.mjs';

const TWO = { 'spaces.json': JSON.stringify({ schema: 1, active: 'home', list: [{ id: 'home', name: 'Home' }, { id: 'sch', name: 'School', own: true }] }) };
const tabs = f => f.run(() => gBrowser.tabs.map(t => [t.getAttribute('moon-space'), t.linkedBrowser.currentURI.spec, +(t.getAttribute('usercontextid') ?? 0) > 0, t.selected]));

test('a site at home in a space opens there, with its cookies, and the space it was asked from never meets it', async () => {
  const net = await web({ 'school.test': (u, q, r) => { r.setHeader('set-cookie', 'who=pupil'); return '<title>School</title>' + (q.headers.cookie ?? 'none'); }, 'other.test': '<a id=a href="http://lib.school.test/">x</a>', 'lib.school.test': '<title>Library</title>' });
  const f = await open({ shared: TWO, prefs: { ...net.prefs, 'moon.homes': JSON.stringify({ 'school.test': 'sch' }) } });
  try {
    await f.run(() => gBrowser.selectedBrowser.loadURI(Services.io.newURI('http://school.test/'), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }));
    await f.until(() => window.moon.space === 'sch' && gBrowser.selectedBrowser.contentTitle === 'School');
    assert.deepEqual((await tabs(f)).filter(t => t[1].includes('school')), [['sch', 'http://school.test/', true, true]]);
    assert.equal(net.asked.filter(a => a === 'school.test/').length, 1, 'asked for once');
    assert.equal(await f.run(() => Services.cookies.getCookiesFromHost('school.test', {}).length), 0, 'no cookie outside the space');
    // a link in another space, to a name under it
    await f.run(async () => {
      const { go } = ChromeUtils.importESModule('resource://moon/spaces.sys.mjs');
      go(window, 'home');
      gBrowser.selectedBrowser.loadURI(Services.io.newURI('http://other.test/'), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    });
    await f.until(() => gBrowser.selectedBrowser.currentURI.spec === 'http://other.test/' && !gBrowser.selectedTab.hasAttribute('busy'));
    await f.run(() => gBrowser.selectedBrowser.browsingContext.loadURI(Services.io.newURI('http://lib.school.test/'), { triggeringPrincipal: gBrowser.contentPrincipal }));
    await f.until(() => window.moon.space === 'sch' && gBrowser.selectedBrowser.contentTitle === 'Library');
    assert.deepEqual((await tabs(f)).filter(t => t[0] === 'home').map(t => t[1]), ['http://other.test/'], 'the page one came from stays');
  } finally { await f.close(); net.close(); }
});

test('the home of a site: the longest name wins, and it can be let go', async () => {
  const f = await open({ shared: TWO });
  try {
    assert.deepEqual(await f.run(() => {
      const h = ChromeUtils.importESModule('resource://moon/homes.sys.mjs'), l = { 'a.test': 'one', 'b.a.test': 'two' };
      const of = ['a.test', 'www.a.test', 'x.b.a.test', 'nota.test', 'test'].map(x => h.homeOf(x, l) ?? null);
      h.settle('www.uni.test', 'sch');
      const had = h.sitesOf('sch');
      h.settle('mail.uni.test', '');
      return { of, had, left: h.sitesOf('sch') };
    }), { of: ['one', 'one', 'two', null, null], had: ['uni.test'], left: [] });
    await f.run(() => { const h = ChromeUtils.importESModule('resource://moon/homes.sys.mjs'); h.settle('uni.test', 'sch'); ChromeUtils.importESModule('resource://moon/spaces.sys.mjs').remove('sch'); });
    assert.equal(await f.run(() => Services.prefs.getStringPref('moon.homes')), '{}', 'a space that is gone keeps no sites');
  } finally { await f.close(); }
});
