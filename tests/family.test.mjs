// The family: downloads go to MoonGet, the page in front to Ay Akışı, a right click to the shared shelf. MoonGet runs as a copy of
// its own (its own data and downloads folder), driven through its browser host as the browser drives it. MOONGET_EXE names the moonget.exe to copy; FOOLMOON_EXE a launcher built to answer --shelf.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { open, nap } from './setup.mjs';
import { web } from './web.mjs';

const source = process.env.MOONGET_EXE;
const skip = !source || !existsSync(source) ? 'MOONGET_EXE is not set' : false;
const BODY = 'x'.repeat(300_000);
const sites = {};
let f, net, root, exe, dl, clips;
const CLIPS = `\\\\.\\pipe\\fm-test-clips-${process.pid}`, asked = [];

before(async () => {
  if (skip) return;
  root = mkdtempSync(join(tmpdir(), 'moon-get-'));
  const mg = join(root, 'mg');
  dl = join(root, 'dl');
  for (const d of [mg, dl, join(root, 'data'), join(root, 'firefox')]) mkdirSync(d);
  exe = join(mg, 'moonget.exe');
  copyFileSync(source, exe);
  writeFileSync(join(mg, 'host.json'), JSON.stringify({ data: join(root, 'data'), downloads: dl }));
  // (Windows looks a program over that it sees for the first time, which takes seconds: not while a download waits for it)
  try { execFileSync(exe, ['--native-host'], { input: '', timeout: 60000, stdio: ['pipe', 'ignore', 'ignore'] }); } catch {}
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
  // the launcher's clipboard history, as its pipe answers: a line asked, a line back
  clips = createServer(s => { let got = ''; s.on('data', d => { got += d; if (got.includes('\n')) { asked.push(got.trim()); s.end(JSON.stringify([{ text: 'https://rust-lang.org/learn', app: 'Code', time: 2 }, { text: 'www.a.test', app: 'x', time: 1 }, { text: 'not a link', app: 'x', time: 0 }]) + '\n'); } }); });
  await new Promise(r => clips.listen(CLIPS, r));
  f = await open({
    prefs: { ...net.prefs, 'browser.download.useDownloadDir': true, 'browser.download.dir': join(root, 'firefox'), 'browser.download.folderList': 2, 'browser.download.always_ask_before_handling_new_types': false, 'browser.download.alwaysOpenPanel': false },
    shared: { 'apps.json': JSON.stringify({ moonget: { exe, name: 'MoonGet' } }) },
    env: { MOONBROWSER_FLOW: '1', FOOLMOON_CLIPS_PIPE: CLIPS },
  });
});

after(async () => {
  await f?.close();
  clips?.close();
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
  // (a small file is here before MoonGet's word that it took it is back in the browser)
  const left = await f.run(async () => {
    const { Downloads } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
    const list = await Downloads.getList(Downloads.ALL);
    let n;
    for (let i = 0; i < 40 && (n = (await list.getAll()).length); i++) await new Promise(r => setTimeout(r, 50));
    return n;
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
  // and on the family's list of what was done, once however often it is seen
  const seen = join(f.shared, 'seen.moonbrowser.json');
  for (let i = 0; i < 30 && !existsSync(seen); i++) await nap(100);
  const list = JSON.parse(readFileSync(seen, 'utf8'));
  assert.equal(list[0].kind, 'page');
  assert.equal(list[0].title, 'Files');
  const again = await f.run(() => ChromeUtils.importESModule('resource://moon/flow.sys.mjs').withSeen([{ kind: 'page', title: 'A', sub: 'u' }, { kind: 'page', title: 'B', sub: 'v' }], { title: 'B', sub: 'v', args: [], at: 9 }));
  assert.deepEqual(again.map(i => i.title), ['B', 'A']);
});

// What stays with the browser, and a folder chosen for one download. The same small server, asked by a form, from spaces, and with a folder.
test('a form\'s answer, a routed or forgetting space and the VPN keep their downloads; a chosen folder goes along', { skip }, async () => {
  const at = `127.0.0.1:${net.port}`, how = [];
  const give = name => async (_u, q, r) => { how.push(name + ' ' + q.method); r.setHeader('content-type', 'application/octet-stream'); r.setHeader('content-disposition', `attachment; filename="${name}"`); if (name === 'chosen.bin') await nap(2500); return BODY; };
  sites[`${at}/form`] = (_u, _q, r) => { r.setHeader('content-type', 'text/html'); return '<title>Form</title><form method=post action="/posted.bin"><button id=b>x</button></form>'; };
  for (const n of ['posted.bin', 'night.bin', 'chosen.bin']) sites[`${at}/${n}`] = give(n);
  const stays = name => f.until(async (dir, name) => { const p = PathUtils.join(dir, name); return (await IOUtils.exists(p)) && (await IOUtils.stat(p)).size === 300000; }, join(root, 'firefox'), name);
  await f.run(async url => {
    const t = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    gBrowser.selectedTab = t;
    for (let i = 0; i < 100 && t.linkedBrowser.contentTitle !== 'Form'; i++) await new Promise(r => setTimeout(r, 50));
  }, `http://${at}/form`);
  await f.call('WebDriver:SwitchToWindow', { handle: await f.run(() => ChromeUtils.importESModule('chrome://remote/content/shared/NavigableManager.sys.mjs').NavigableManager.getIdForBrowser(gBrowser.selectedBrowser)) });
  await f.content();
  await f.run(() => document.getElementById('b').click());
  await f.chrome();
  await stays('posted.bin');
  await f.run(async url => {
    const s = ChromeUtils.importESModule('resource://moon/spaces.sys.mjs'), n = s.add('Gece', { night: true });
    s.go(window, n.id);
    gBrowser.selectedTab = s.openIn(window, n.id, url);
  }, `http://${at}/night.bin`);
  await stays('night.bin');
  await nap(1500);
  assert.deepEqual(how, ['posted.bin POST', 'night.bin GET'], 'neither was asked for a second time');
  assert.ok(!existsSync(join(dl, 'posted.bin')) && !existsSync(join(dl, 'night.bin')));
  // "save as", into a folder of one's own
  const own = join(root, 'own');
  mkdirSync(own);
  await f.run(async (url, path) => {
    const s = ChromeUtils.importESModule('resource://moon/spaces.sys.mjs'), { Downloads: D } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
    s.go(window, s.spaces().list[0].id);
    const d = await D.createDownload({ source: { url }, target: path });
    d.start().catch(() => {});
    await (await D.getList(D.PUBLIC)).add(d);
  }, `http://${at}/chosen.bin`, join(own, 'chosen.bin'));
  for (let i = 0; i < 100 && !(existsSync(join(own, 'chosen.bin')) && readFileSync(join(own, 'chosen.bin')).length === BODY.length); i++) await nap(100);
  await nap(1200);
  assert.equal(readFileSync(join(own, 'chosen.bin')).length, BODY.length);
  assert.ok(!existsSync(join(dl, 'chosen.bin')) && !existsSync(join(root, 'firefox', 'chosen.bin')));
  assert.equal(how.filter(h => h.startsWith('chosen')).length > 1, true, 'MoonGet asked for it itself: ' + how);
  assert.equal(await f.run(async () => { const { Downloads: D } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs'); return (await (await D.getList(D.ALL)).getAll()).filter(d => d.source.url.includes('chosen')).length; }), 0);
});

// Evrensel Raf: what a right click puts on the family's shelf, through the launcher's command line.
test('a link, the selection or the page goes on the shelf; nothing from a private window', { skip }, async () => {
  const r = await f.run(() => {
    const R = ChromeUtils.importESModule('resource://moon/shelf.sys.mjs');
    return [
      R.whatOf({ link: 'https://a.test/x', selection: 'hi', page: 'https://b.test/' }),
      R.whatOf({ link: 'javascript:void(0)', selection: '  some words ', page: '' }),
      R.whatOf({ page: 'https://b.test/p#top' }),
      R.whatOf({ page: 'about:home' }),
      R.whatOf({ link: 'https://a.test/x', isPrivate: true }),
    ];
  });
  assert.deepEqual(r, [{ kind: 'link', value: 'https://a.test/x' }, { kind: 'text', value: 'some words' }, { kind: 'link', value: 'https://b.test/p' }, null, null]);
});

test('the launcher writes it to the shared shelf', { skip: skip || !process.env.FOOLMOON_EXE }, async () => {
  const apps = JSON.parse(readFileSync(join(f.shared, 'apps.json'), 'utf8'));
  writeFileSync(join(f.shared, 'apps.json'), JSON.stringify({ ...apps, launcher: { exe: resolve(process.env.FOOLMOON_EXE), name: 'FoolMoon' } }));
  const ok = await f.run(() => ChromeUtils.importESModule('resource://moon/shelf.sys.mjs').put({ kind: 'text', value: 'cargo build --release' }));
  assert.equal(ok, true);
  const shelf = JSON.parse(readFileSync(join(f.shared, 'shelf.json'), 'utf8'));
  assert.deepEqual(shelf.items.map(i => [i.kind, i.value, i.from]), [['text', 'cargo build --release', 'moonbrowser']]);
});

// Tek pano geçmişi: the palette opened empty offers the links copied lately anywhere, asked of the launcher's pipe.
test('the palette offers the links copied lately', { skip }, async () => {
  const r = await f.run(() => ChromeUtils.importESModule('resource://moon/palette.sys.mjs').linksOf('[{"text":"https://a.test"},{"text":"www.b.test"},{"text":"two words"},{"text":"ftp://c"}]'));
  assert.deepEqual(r, ['https://a.test', 'https://www.b.test']);
  await f.run(() => ChromeUtils.importESModule('resource://moon/palette.sys.mjs').open(window));
  const chips = await f.until(() => { const s = document.getElementById('moon-clips'); return s && !s.hidden && [...s.querySelectorAll('.moon-clip')].map(b => b.textContent); });
  assert.deepEqual(chips, ['rust-lang.org/learn', 'a.test']);
  assert.deepEqual(asked, ['recent link 4']);
  // typing hides them; the address bar's own results take their place
  const hidden = await f.run(() => { gURLBar.inputField.value = 'r'; gURLBar.inputField.dispatchEvent(new Event('input')); return document.getElementById('moon-clips').hidden; });
  assert.equal(hidden, true);
  await f.run(() => ChromeUtils.importESModule('resource://moon/palette.sys.mjs').close(window));
});

// Akıllı Odak: while a working session runs, a distracting site waits, with a way to open it anyway.
test('while working, a distracting site waits and can be opened anyway', { skip }, async () => {
  const r = await f.run(() => {
    const F = ChromeUtils.importESModule('resource://moon/focus.sys.mjs');
    return [F.waits('www.youtube.com', ['youtube.com']), F.waits('m.youtube.com', ['youtube.com']), F.waits('box.com', ['x.com']), F.waits('youtube.com', ['youtube.com'], Date.now() + 1000)];
  });
  assert.deepEqual(r, [true, true, false, false]);
  const at = `127.0.0.1:${net.port}`;
  writeFileSync(join(f.shared, 'system.json'), JSON.stringify({ focus: true, focusMode: 'work', focusBlock: ['127.0.0.1'] }));
  try {
    assert.deepEqual(await f.run(() => ChromeUtils.importESModule('resource://moon/focus.sys.mjs').readFocus()), ['127.0.0.1']);
    await f.run(url => { gBrowser.selectedTab = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); }, `http://${at}/`);
    const said = await f.until(() => { const n = gBrowser.getNotificationBox(gBrowser.selectedBrowser).getNotificationWithValue('moon-focus'); return n && (n.messageText?.textContent || n.label || n.getAttribute('label') || 'shown'); }).catch(async e => { throw new Error(e.message + ' / ' + JSON.stringify(await f.run(() => [gBrowser.selectedBrowser.currentURI.spec, gBrowser.selectedBrowser.contentTitle, gBrowser.getNotificationBox(gBrowser.selectedBrowser).allNotifications.length]))); });
    assert.match(said, /127\.0\.0\.1 (waits until your focus session ends|odak bitene kadar bekliyor)/);
    assert.notEqual(await f.run(() => gBrowser.selectedBrowser.contentTitle), 'Files', 'the page was not loaded');
    // anyway: it loads
    await f.run(() => gBrowser.getNotificationBox(gBrowser.selectedBrowser).getNotificationWithValue('moon-focus').buttonContainer.querySelector('.notification-button').click());
    assert.equal(await f.until(() => gBrowser.selectedBrowser.contentTitle === 'Files'), true);
  } finally {
    writeFileSync(join(f.shared, 'system.json'), JSON.stringify({ focus: false }));
    await f.run(() => ChromeUtils.importESModule('resource://moon/focus.sys.mjs').readFocus());
  }
});

// Not her yerde: the selection, a link or the page goes to MoonNotes with the page it came from (the launcher's --note).
test('what is sent to MoonNotes, with where it came from; nothing private', { skip }, async () => {
  const r = await f.run(() => {
    const R = ChromeUtils.importESModule('resource://moon/shelf.sys.mjs');
    return [
      R.noteOf({ selection: ' a quote ', page: 'https://a.test/p#x', title: 'A' }),
      R.noteOf({ link: 'https://b.test/', page: 'https://a.test/p' }),
      R.noteOf({ page: 'https://a.test/p', title: 'A [draft]' }),
      R.noteOf({ selection: 'x', page: 'https://a.test/', isPrivate: true }),
      R.noteOf({ page: 'about:home' }),
      !!document.getElementById('moon-note'),
    ];
  });
  assert.deepEqual(r, [
    { text: 'a quote', at: 'https://a.test/p' },
    { text: 'https://b.test/', at: 'https://a.test/p' },
    { text: '[A draft](https://a.test/p)', at: '' },
    null,
    null,
    true,
  ]);
});
