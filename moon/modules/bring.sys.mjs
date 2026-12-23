/**
 * Moving in from another browser. Chrome, Edge, Brave, Opera and Vivaldi are read by the engine's own helper (bookmarks, history,
 * passwords, cards). Browsers of Firefox's family (Zen, Firefox, LibreWolf, Floorp, Waterfox) it does not know: their bookmarks and
 * history are read here, from a copy, so the other browser may stay open and is left as it was.
 */
import { parts } from "resource://moon/parts.sys.mjs";

const lazy = parts(["MigrationUtils"]);
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
});

const FAMILY = [["Zen", "zen"], ["Firefox", "Mozilla\\Firefox"], ["LibreWolf", "librewolf"], ["Floorp", "Floorp"], ["Waterfox", "Waterfox"]];
/** How much of the history comes: the pages last seen, each with its latest visits. */
const PAGES = 20000, VISITS = 10;

/** The profiles a profiles.ini names, the one in use first: [{ name, path }]. Pure. */
export function profilesOf(ini, home) {
  const parts = ini.split(/\r?\n(?=\[)/).map(p => Object.fromEntries([["at", p.match(/^\s*\[(.+?)\]/)?.[1] ?? ""], ...[...p.matchAll(/^(\w+)=(.*?)\r?$/gm)].map(m => [m[1], m[2]])]));
  const used = parts.filter(p => p.at.startsWith("Install")).map(p => p.Default);
  return parts.filter(p => p.at.startsWith("Profile") && p.Path)
    .map(p => ({ name: p.Name ?? "", path: p.IsRelative === "0" ? p.Path : home + "\\" + p.Path.replaceAll("/", "\\"), first: used.includes(p.Path) ? 2 : p.Default === "1" ? 1 : 0 }))
    .sort((a, b) => b.first - a.first).map(({ name, path }) => ({ name, path }));
}

/** Browsers of the family that have something to bring: [{ name, path }]. */
export async function family(root = Services.dirsvc.get("AppData", Ci.nsIFile).path) {
  const found = [];
  for (const [name, dir] of FAMILY) {
    try {
      const home = PathUtils.join(root, ...dir.split("\\"));
      const have = [];
      for (const p of profilesOf(await IOUtils.readUTF8(PathUtils.join(home, "profiles.ini")), home)) {
        const size = await IOUtils.stat(PathUtils.join(p.path, "places.sqlite")).then(s => s.size, () => 0);
        if (size && p.path !== PathUtils.profileDir) have.push(p);
      }
      for (const p of have) found.push({ name: have.length > 1 ? `${name} (${p.name})` : name, path: p.path });
    } catch {}
  }
  return found;
}

/** Brings bookmarks and history of one such profile; says how many came. What is here already is not brought twice. */
export async function bring(path) {
  const { bookmarks: B, history: H } = lazy.PlacesUtils, dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir, "moon-bring");
  let db;
  try {
    for (const f of ["places.sqlite", "places.sqlite-wal"]) await IOUtils.copy(PathUtils.join(path, f), PathUtils.join(dir, f)).catch(e => { if (f === "places.sqlite") throw e; });
    db = await lazy.Sqlite.openConnection({ path: PathUtils.join(dir, "places.sqlite") });
    const web = u => /^(https?|ftp|file|data|javascript|about):/i.test(u ?? "");

    const kids = new Map();
    for (const r of await db.execute("SELECT b.id, b.parent, b.type, b.title, b.dateAdded, b.guid, p.url FROM moz_bookmarks b LEFT JOIN moz_places p ON p.id = b.fk ORDER BY b.parent, b.position")) {
      const x = Object.fromEntries(["id", "parent", "type", "title", "dateAdded", "guid", "url"].map(k => [k, r.getResultByName(k)]));
      kids.set(x.parent, [...(kids.get(x.parent) ?? []), x]);
    }
    let marks = 0;
    const all = [...kids.values()].flat(), when = x => new Date(Math.min(Date.now(), (x.dateAdded || 0) / 1000 || Date.now()));
    // folders of the same name are joined, an address that is in the folder already is left out
    const put = async (from, to) => {
      const here = new Map(), have = new Set();
      const tree = await lazy.PlacesUtils.promiseBookmarksTree(to);
      for (const c of tree.children ?? []) c.uri ? have.add(c.uri) : c.type === lazy.PlacesUtils.TYPE_X_MOZ_PLACE_CONTAINER && here.set(c.title ?? "", c.guid);
      const leaves = [];
      for (const x of kids.get(from) ?? []) {
        if (x.type === 1 && web(x.url) && URL.canParse(x.url) && !have.has(new URL(x.url).href)) {
          have.add(new URL(x.url).href);
          leaves.push({ url: x.url, title: x.title ?? "", dateAdded: when(x) });
        } else if (x.type === 2 && kids.has(x.id)) {
          const guid = here.get(x.title ?? "") ?? (await B.insert({ parentGuid: to, type: B.TYPE_FOLDER, title: x.title ?? "", dateAdded: when(x) })).guid;
          here.set(x.title ?? "", guid);
          await put(x.id, guid);
        }
      }
      if (leaves.length) marks += (await B.insertTree({ guid: to, children: leaves })).length;
    };
    for (const [guid, to] of [["toolbar_____", B.toolbarGuid], ["menu________", B.menuGuid], ["unfiled_____", B.unfiledGuid], ["mobile______", B.unfiledGuid]]) {
      const root = all.find(x => x.guid === guid);
      if (root) await put(root.id, to);
    }

    const pages = new Map();
    for (const r of await db.execute(`SELECT p.id, p.url, p.title, v.visit_date AS at FROM (SELECT id, url, title FROM moz_places WHERE last_visit_date IS NOT NULL AND hidden = 0 ORDER BY last_visit_date DESC LIMIT ${PAGES}) p
      JOIN moz_historyvisits v ON v.place_id = p.id ORDER BY v.visit_date DESC`)) {
      const id = r.getResultByName("id"), url = r.getResultByName("url");
      if (!/^https?:/i.test(url) || !URL.canParse(url)) continue;
      const p = pages.get(id) ?? { url, title: r.getResultByName("title") ?? "", visits: [] };
      if (p.visits.length < VISITS) p.visits.push({ date: new Date(Math.min(Date.now(), r.getResultByName("at") / 1000)) });
      pages.set(id, p);
    }
    const list = [...pages.values()];
    let seen = 0;
    // (in handfuls, so that the window stays quick meanwhile)
    for (let i = 0; i < list.length; i += 500) {
      const few = [];
      for (const p of list.slice(i, i + 500)) if (!(await H.hasVisits(p.url).catch(() => true))) few.push(p);
      if (few.length) await H.insertMany(few);
      seen += few.length;
    }
    return { marks, pages: seen };
  } finally {
    await db?.close();
    await IOUtils.remove(dir, { recursive: true, ignoreAbsent: true }).catch(() => {});
  }
}

/** The engine's helper for the others, in its own window. */
export const others = w => lazy.MigrationUtils.showMigrationWizard(w, { entrypoint: lazy.MigrationUtils.MIGRATION_ENTRYPOINTS.NEWTAB, isStartupMigration: false });
