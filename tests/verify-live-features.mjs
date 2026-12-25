import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { open, nap } from './setup.mjs';
import { web } from './web.mjs';

const ART = process.env.SHOTS ?? tmpdir();
const helper = process.env.MOONTUNNEL ?? 'target/debug/moontunnel.exe';
if (!existsSync(helper)) throw new Error('missing moontunnel.exe: ' + helper);

const how = [];
const site = name => (u, q) => {
  if (u.pathname === '/') how.push(`${u.host} ${q.url.startsWith('/') ? 'tunnel' : 'proxy'}`);
  return `<!doctype html><html><head><title>${name}</title><style>body{font-family:system-ui;background:#16181f;color:#eee;padding:48px}h1{margin:0 0 8px}</style></head><body><h1>${name}</h1><p>Host: ${u.host}</p></body></html>`;
};

const net = await web({ 'a.com': site('Sayfa A'), 'b.com': site('Sayfa B') });
const f = await open({
  size: [1280, 760],
  prefs: net.prefs,
  env: { MOONBROWSER_TUNNEL: helper, MOONTUNNEL_WAY: 'direct', MOONTUNNEL_TO: `127.0.0.1:${net.port}` },
});

try {
  // 1) Verify Downloads button exists in the rail
  const hasDl = await f.run(() => !!document.querySelector('#moon-spaces .moon-tools button[data-tool="downloads"]'));
  assert.equal(hasDl, true, 'Downloads button must exist in #moon-spaces .moon-tools');
  console.log('CHECK PASS: Downloads rail button exists');

  // 2) Open a.com as base tab, then trigger real external link handoff (bridge.answers.open) -> Zen preview
  await f.run(async () => {
    const t = gBrowser.addTrustedTab('http://a.com/');
    gBrowser.selectedTab = t;
    for (let i = 0; i < 120 && (t.hasAttribute('busy') || t.linkedBrowser.currentURI.spec === 'about:blank'); i++) await new Promise(r => setTimeout(r, 50));
  });
  const baseTabs = await f.run(() => gBrowser.tabs.length);
  const opened = await f.run(async () => {
    const B = ChromeUtils.importESModule('resource://moon/bridge.sys.mjs');
    return B.answers.open('http://b.com/');
  });
  assert.equal(opened, true);
  await f.until(() => document.documentElement.hasAttribute('moon-glance'));
  await nap(450);

  const barInfo = await f.run(() => {
    const bar = document.getElementById('moon-glance-bar');
    const btn = bar?.querySelector('.moon-glance-open');
    const space = document.getElementById('moon-glance-space');
    const url = document.getElementById('moon-glance-url');
    return {
      visible: !!bar && bar.getBoundingClientRect().height > 0,
      btnLabel: btn?.getAttribute('label') ?? '',
      space: space?.textContent ?? '',
      url: url?.textContent ?? '',
    };
  });
  console.log('GLANCE BAR:', barInfo);
  assert.equal(barInfo.visible, true);
  assert.match(barInfo.btnLabel, /Ctrl\+O/);
  assert.match(barInfo.url, /b\.com/);
  await f.shot(`${ART}/08-moonbrowser-glance.png`);

  // Press real Ctrl+O event and assert preview promotes into a real Space tab
  await f.run(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', ctrlKey: true, bubbles: true, cancelable: true }));
  });
  await f.until(() => !document.documentElement.hasAttribute('moon-glance'));
  await nap(250);
  const afterInfo = await f.run(() => ({
    tabs: gBrowser.tabs.length,
    selectedUrl: gBrowser.selectedBrowser.currentURI.spec,
  }));
  console.log('AFTER CTRL+O:', { baseTabs, ...afterInfo });
  assert.equal(afterInfo.tabs, baseTabs + 1);
  assert.match(afterInfo.selectedUrl, /b\.com/);

  // 3) Per-tab VPN real network isolation: Tab A = VPN ON (tunnel), Tab B = VPN OFF (proxy/direct)
  await f.run(async () => {
    const tA = gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.includes('a.com'));
    const tB = gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.includes('b.com'));
    gBrowser.selectedTab = tA;
    document.getElementById('moon-vpn').click();
    await new Promise(r => setTimeout(r, 300));
    if (tB) tB.removeAttribute('moon-vpn');
  });
  how.length = 0;
  await f.run(async () => {
    const waitTab = async t => {
      for (let i = 0; i < 120 && t.hasAttribute('busy'); i++) await new Promise(r => setTimeout(r, 50));
    };
    const tA = gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.includes('a.com'));
    const tB = gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.includes('b.com'));
    gBrowser.reloadTab(tA);
    await waitTab(tA);
    gBrowser.reloadTab(tB);
    await waitTab(tB);
  });
  const vpnState = await f.run(() => {
    const tA = gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.includes('a.com'));
    const tB = gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.includes('b.com'));
    gBrowser.selectedTab = tA;
    const btn = document.getElementById('moon-vpn');
    return {
      globalVpn: Services.prefs.getBoolPref('moon.vpn.on'),
      tabAVpn: tA?.hasAttribute('moon-vpn'),
      tabBVpn: tB?.hasAttribute('moon-vpn'),
      btnState: btn?.getAttribute('state'),
      btnTabOnly: btn?.hasAttribute('tab-only'),
    };
  });
  console.log('PER-TAB VPN STATE:', vpnState, 'NETWORK HOW:', how);
  assert.equal(vpnState.globalVpn, false, 'Global VPN must stay off!');
  assert.equal(vpnState.tabAVpn, true, 'Tab A must have moon-vpn');
  assert.equal(vpnState.tabBVpn, false, 'Tab B must NOT have moon-vpn');
  assert.equal(vpnState.btnTabOnly, true, 'URL bar button must indicate tab-only');
  assert.ok(how.includes('a.com tunnel'), 'a.com must route through tunnel: ' + JSON.stringify(how));
  assert.ok(how.includes('b.com proxy'), 'b.com must route directly (proxy): ' + JSON.stringify(how));
  await nap(200);
  await f.shot(`${ART}/09-moonbrowser-tabvpn.png`);
  console.log('ALL MOONBROWSER LIVE CHECKS PASSED');
} finally {
  await f?.close();
  net?.close();
}
