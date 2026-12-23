import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './setup.mjs';

test('bookmarks and history come over from a browser of the family, once, and it is left as it was', async () => {
  const f = await open();
  try {
    const r = await f.run(async () => {
      const { PlacesUtils: P } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs'), M = ChromeUtils.importESModule('resource://moon/bring.sys.mjs');
      const count = async () => ({ marks: (await Promise.all(['https://one.test/', 'https://two.test/', 'https://three.test/'].map(async u => { const l = []; await P.bookmarks.fetch({ url: u }, b => l.push(b.title)); return l; }))), one: (await P.history.fetch('https://one.test/', { includeVisits: true }))?.visits.length ?? 0 });
      // the other browser: what this one has now, laid where Zen keeps its own
      await P.bookmarks.insertTree({ guid: P.bookmarks.toolbarGuid, children: [{ url: 'https://one.test/', title: 'One' }, { type: P.bookmarks.TYPE_FOLDER, title: 'Work', children: [{ url: 'https://two.test/', title: 'Two' }] }] });
      await P.history.insertMany([{ url: 'https://one.test/', title: 'One', visits: [{ date: new Date(Date.now() - 9e6) }, { date: new Date(Date.now() - 5e6) }] }, { url: 'https://two.test/', visits: [{ date: new Date(Date.now() - 8e6) }] }]);
      const root = PathUtils.join(PathUtils.profileDir, 'elsewhere'), zen = PathUtils.join(root, 'zen', 'Profiles', 'x.Default');
      await IOUtils.makeDirectory(zen);
      const { Sqlite } = ChromeUtils.importESModule('resource://gre/modules/Sqlite.sys.mjs');
      const db = await Sqlite.openConnection({ path: PathUtils.join(PathUtils.profileDir, 'places.sqlite') });
      await db.backup(PathUtils.join(zen, 'places.sqlite'));
      await db.close();
      await IOUtils.writeUTF8(PathUtils.join(root, 'zen', 'profiles.ini'), '[Profile1]\r\nName=Old\r\nIsRelative=1\r\nPath=Profiles/gone\r\nDefault=1\r\n\r\n[Profile0]\r\nName=Default\r\nIsRelative=1\r\nPath=Profiles/x.Default\r\n\r\n[Install1]\r\nDefault=Profiles/x.Default\r\n');
      // here: empty again but for a folder of the same name
      await P.bookmarks.eraseEverything();
      await P.history.clear();
      await P.bookmarks.insertTree({ guid: P.bookmarks.toolbarGuid, children: [{ type: P.bookmarks.TYPE_FOLDER, title: 'Work', children: [{ url: 'https://three.test/', title: 'Three' }] }] });
      const found = await M.family(root), size = (await IOUtils.stat(PathUtils.join(zen, 'places.sqlite'))).size;
      const first = await M.bring(found[0].path), had = await count(), again = await M.bring(found[0].path), tree = await P.promiseBookmarksTree(P.bookmarks.toolbarGuid);
      return { names: found.map(x => x.name), first, had, again, same: size === (await IOUtils.stat(PathUtils.join(zen, 'places.sqlite'))).size, bar: tree.children.map(c => [c.title, (c.children ?? []).map(k => k.title)]) };
    });
    assert.deepEqual(r, { names: ['Zen'], first: { marks: 2, pages: 2 }, had: { marks: [['One'], ['Two'], ['Three']], one: 2 }, again: { marks: 0, pages: 0 }, same: true, bar: [['Work', ['Three', 'Two']], ['One', []]] });
  } finally { await f.close(); }
});

test('a new browser offers it on the start page, until it is answered', async () => {
  const f = await open();
  try {
    await f.run(() => { openTrustedLinkIn('chrome://moon/content/start.html', 'current'); });
    await f.until(() => gBrowser.contentDocument?.querySelector('#bring:not([hidden]) button'));
    await f.run(() => gBrowser.contentDocument.querySelector('#bring button').click());
    await f.until(() => gBrowser.contentDocument?.location.href.endsWith('settings.html#bring') && gBrowser.contentDocument.querySelector('#bring button.do'));
    assert.equal(await f.run(() => Services.prefs.getBoolPref('moon.start.bring')), false);
  } finally { await f.close(); }
});
