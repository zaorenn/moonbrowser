import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

const PAGE = '<!doctype html><title>Ödev teslimi</title><form method="post" enctype="multipart/form-data" action="/al"><label>Dosya<input type="file" name="f"></label><button>Gönder</button></form>';
const dir = mkdtempSync(join(tmpdir(), 'moon-sent-')), file = join(dir, 'ödev.txt'), TEXT = 'ilk hali '.repeat(300);
writeFileSync(file, TEXT);
let net, f;
before(async () => { net = await web({ 'www.okul.test': (u, q) => { q.resume(); return PAGE; } }); f = await open({ prefs: net.prefs }); });
after(async () => { await f?.close(); net?.close(); rmSync(dir, { recursive: true, force: true }); });

const kept = () => { try { return JSON.parse(readFileSync(join(f.shared, 'sent.moonbrowser.json'), 'utf8')); } catch { return []; } };
const until = async n => { for (let i = 0; i < 80 && kept().length < n; i++) await nap(50); return kept(); };
/** Chooses a file in the page as a person does: a click on the field, and the window Windows would have opened answers at once. */
async function choose(path) {
  await f.chrome();
  await f.run(path => {
    const id = Components.ID('{7f0d5c1e-3f0a-4d55-9d0c-0c5a4e0b7a11}'), reg = Components.manager.QueryInterface(Ci.nsIComponentRegistrar), { FileUtils } = ChromeUtils.importESModule('resource://gre/modules/FileUtils.sys.mjs');
    const file = new FileUtils.File(path), many = () => { let n = 0; return { QueryInterface: ChromeUtils.generateQI(['nsISimpleEnumerator']), hasMoreElements: () => n < 1, getNext: () => (n++, file) }; };
    const picker = { QueryInterface: ChromeUtils.generateQI(['nsIFilePicker']), init() {}, appendFilters() {}, appendRawFilter() {}, appendFilter() {}, isModeSupported: async () => true, open(cb) { setTimeout(() => cb.done(Ci.nsIFilePicker.returnOK), 10); }, close() {}, file, get files() { return many(); }, fileURL: Services.io.newFileURI(file), filterIndex: 0, displayDirectory: null };
    if (!window.pickerId) { window.pickerId = Cc['@mozilla.org/filepicker;1'].number ?? Components.classes['@mozilla.org/filepicker;1'].number; } else reg.unregisterFactory(id, window.pickerFactory);
    window.pickerFactory = { QueryInterface: ChromeUtils.generateQI(['nsIFactory']), createInstance: iid => picker.QueryInterface(iid) };
    reg.registerFactory(id, 'picker', '@mozilla.org/filepicker;1', window.pickerFactory);
  }, path);
  await f.content();
  const el = Object.values((await f.call('WebDriver:FindElement', { using: 'css selector', value: 'label' })).value)[0];
  await f.call('WebDriver:ElementClick', { id: el });
  for (let i = 0; i < 40 && !(await f.run(() => document.querySelector('input').files.length)); i++) await nap(50);
  assert.equal(await f.run(() => document.querySelector('input').files.length), 1, 'the field has the file');
}

test('a file chosen and not sent leaves no trace', async () => {
  await f.go('http://www.okul.test/');
  await choose(file);
  // (something small is sent meanwhile, as pages do all the time)
  await f.run(() => { fetch('/ping', { method: 'POST', body: 'merhaba' }); });
  await nap(700);
  assert.deepEqual(kept(), []);
});
test('once the page has sent it, it is noted: where it lies, what it was like, who has it', async () => {
  await f.run(() => { document.querySelector('button').click(); });
  const [s, ...more] = await until(1);
  assert.equal(more.length, 0);
  assert.deepEqual({ path: s.path, size: s.size, sum: s.sum, site: s.site, title: s.title, url: s.url }, { path: file, size: Buffer.byteLength(TEXT), sum: createHash('sha256').update(TEXT).digest('hex'), site: 'okul.test', title: 'Ödev teslimi', url: 'http://www.okul.test/' });
});
test('sent by a script (fetch) it is noted too, once for each site', async () => {
  const other = join(dir, 'b.txt');
  writeFileSync(other, 'x'.repeat(5000));
  await f.go('http://www.okul.test/');
  await choose(other);
  await f.run(() => { fetch('/al', { method: 'PUT', body: document.querySelector('input').files[0] }); });
  assert.deepEqual((await until(2)).map(s => s.size), [5000, Buffer.byteLength(TEXT)]);
});
test('the page is not told where the file lies', async () => {
  assert.equal(await f.run(() => document.querySelector('input').files[0].mozFullPath === undefined), true);
});
test('what counts as sent, what is kept, and which paths are looked at at all', async () => {
  await f.chrome();
  assert.deepEqual(await f.run(() => {
    const { gone, withSent, ours } = ChromeUtils.importESModule('resource://moon/sent.sys.mjs'), day = 86400000, x = (path, at, site = 's') => ({ path, site, at });
    return {
      gone: [0, 9, 10, 29, 30].map(n => gone([{ size: 20 }, { size: 10 }], n).length),
      list: withSent([x('C:\\a', 50 * day), x('C:\\b', day), x('C:\\a', 50 * day, 'z')], [x('c:\\A', 51 * day)], 52 * day).map(i => i.path + i.site),
      ours: ['C:\\Belgeler\\ö.docx', '\\\\pc\\a.txt', 'a.txt', 'C:\\x\\..\\y', '/etc/x'].map(ours),
    };
  }), { gone: [0, 0, 1, 1, 2], list: ['c:\\As', 'C:\\az'], ours: [true, false, false, false, false] });
});
test('turned off, nothing is noted and what was kept goes', async () => {
  await f.run(() => Services.prefs.setBoolPref('moon.sent.on', false));
  for (let i = 0; i < 40 && kept().length; i++) await nap(50);
  assert.deepEqual(kept(), []);
});
