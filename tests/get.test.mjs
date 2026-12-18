// Downloads go to MoonGet: a copy of MoonGet of its own (its data, its downloads and the family's shared folder in a temporary
// folder), driven through its browser host as the browser drives it. MOONGET_EXE names the moonget.exe to copy.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { open, nap } from './setup.mjs';
import { web } from './web.mjs';

const source = process.env.MOONGET_EXE;
const skip = !source || !existsSync(source) ? 'MOONGET_EXE is not set' : false;
const BODY = 'x'.repeat(300_000);
const sites = {};
let f, net, root, exe, dl;

before(async () => {
  if (skip) return;
  root = mkdtempSync(join(tmpdir(), 'moon-get-'));
  const mg = join(root, 'mg');
  dl = join(root, 'dl');
  for (const d of [mg, dl, join(root, 'data'), join(root, 'firefox')]) mkdirSync(d);
  exe = join(mg, 'moonget.exe');
  copyFileSync(source, exe);
  writeFileSync(join(mg, 'host.json'), JSON.stringify({ data: join(root, 'data'), downloads: dl }));
  net = await web(sites);
  const at = `127.0.0.1:${net.port}`;
  // the file is given only with the page's cookie: that MoonGet gets it shows the cookies went along
  sites[`${at}/`] = (_u, _q, r) => { r.setHeader('set-cookie', 'key=open-sesame; Path=/'); return '<title>Files</title><a id=go href="/file.bin">file</a>'; };
  sites[`${at}/file.bin`] = (_u, q, r) => {
    if (!(q.headers.cookie ?? '').includes('key=open-sesame')) { r.statusCode = 403; return 'no'; }
    r.setHeader('content-type', 'application/octet-stream');
    r.setHeader('content-disposition', 'attachment; filename="file.bin"');
    return BODY;
  };
  f = await open({
    prefs: { ...net.prefs, 'browser.download.useDownloadDir': true, 'browser.download.dir': join(root, 'firefox'), 'browser.download.folderList': 2, 'browser.download.always_ask_before_handling_new_types': false, 'browser.download.alwaysOpenPanel': false },
    shared: { 'apps.json': JSON.stringify({ moonget: { exe, name: 'MoonGet' } }) },
    env: { MOONBROWSER_FLOW: '1' },
  });
});

after(async () => {
  await f?.close();
  net?.close();
  // only the copy this test started (found by where it runs from), never a MoonGet of the user's
  if (exe) try { execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='moonget.exe'" | Where-Object { $_.ExecutablePath -eq '${exe}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'ignore' }); } catch {}
  if (root) for (let i = 0; i < 20; i++) try { rmSync(root, { recursive: true, force: true }); break; } catch { await nap(200); }
});

test('which downloads are handed over', { skip }, async () => {
  const r = await f.run(() => {
    const G = ChromeUtils.importESModule('resource://moon/get.sys.mjs');
    return [G.handsOver({ url: 'https://x.test/a.zip' }), G.handsOver({ url: 'https://x.test/a.zip', isPrivate: true }), G.handsOver({ url: 'blob:https://x.test/1' }), G.handsOver({ url: 'https://x.test/a.torrent' }), G.handsOver({ url: 'https://x.test/get?id=1', name: 'b.torrent' })];
  });
  assert.deepEqual(r, [true, false, false, false, false]);
});

test('a download goes to MoonGet with the site cookies, and the browser keeps nothing of it', { skip }, async () => {
  const at = `127.0.0.1:${net.port}`;
  await f.run(async url => {
    const tab = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    gBrowser.selectedTab = tab;
    for (let i = 0; i < 100 && tab.linkedBrowser.contentTitle !== 'Files'; i++) await new Promise(r => setTimeout(r, 50));
    // the page's link, followed as a click on it would be: the site's own principal, its cookie set
    const b = tab.linkedBrowser;
    b.loadURI(Services.io.newURI(url + 'file.bin'), { triggeringPrincipal: b.contentPrincipal });
  }, `http://${at}/`);
  let got = '';
  for (let i = 0; i < 200; i++) {
    const p = join(dl, 'file.bin');
    if (existsSync(p) && readFileSync(p).length === BODY.length) { got = readFileSync(p, 'utf8'); break; }
    await nap(100);
  }
  assert.equal(got.length, BODY.length, 'MoonGet saved the whole file');
  const left = await f.run(async () => {
    const { Downloads } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
    return (await (await Downloads.getList(Downloads.ALL)).getAll()).length;
  });
  assert.equal(left, 0, "the browser's own list holds nothing of it");
});

// Ay Akışı: the page in front goes to the family's handoff file once it settles; a private page never does.
test('the page in front is told to the family, a private one is not', { skip }, async () => {
  const r = await f.run(() => {
    const F = ChromeUtils.importESModule('resource://moon/flow.sys.mjs');
    return [F.itemOf({ url: 'https://rust-lang.org/learn#x', title: 'Learn Rust' }, 5), F.itemOf({ url: 'https://a.test/', title: 'A', isPrivate: true }), F.itemOf({ url: 'about:settings', title: 'S' })];
  });
  assert.deepEqual(r[0], { title: 'Learn Rust', sub: 'https://rust-lang.org/learn', args: ['https://rust-lang.org/learn'], at: 5 });
  assert.equal(r[1], null);
  assert.equal(r[2], null);
  // the page the download test opened, written once it settled
  const file = join(f.shared, 'handoff.moonbrowser.json');
  for (let i = 0; i < 80 && !existsSync(file); i++) await nap(100);
  const told = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(told.title, 'Files');
  assert.match(told.args[0], /^http:\/\/127\.0\.0\.1:\d+\/$/);
});
