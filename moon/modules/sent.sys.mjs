/**
 * "That was the old one": a file given to a site is remembered (`sent.moonbrowser.json` in the family's shared folder: where it lies, what
 * it was like, which page took it), so that FoolMoon can say so when it is changed afterwards and the site still has it as it was.
 *
 * Choosing a file is not sending it. A file counts as sent only once the tab has sent off at least as many bytes as it is long; one that was
 * chosen and thought better of leaves no trace. Nothing of a private window is noted, nothing leaves this PC, and of the file only its size,
 * its time and a sum of its content are kept. Off with `moon.sent.on`, and with the family's own list of what was done (`timeline`).
 */
import { sharedDir } from "resource://moon/look.sys.mjs";

const NAME = "sent.moonbrowser.json", MOST = 200, DAYS = 30, WAIT = 30 * 60000, SUM_UP_TO = 256 * 2 ** 20;
/** Tabs with files chosen and not sent yet: browserId → { files, bytes, at }. */
const open = new Map();
let watching = false;

/** The files of `files` that `bytes` sent are enough for, the smaller first. Pure. */
export function gone(files, bytes) {
  const out = [];
  let need = 0;
  for (const f of [...files].sort((a, b) => a.size - b.size)) {
    need += f.size;
    if (need > bytes) break;
    out.push(f);
  }
  return out;
}

/** The list with these on top: a file is kept once for each site, as it was sent last. Pure. */
export function withSent(list, items, now = Date.now()) {
  const same = (a, b) => a.path.toLowerCase() === b.path.toLowerCase() && a.site === b.site;
  return [...items, ...(Array.isArray(list) ? list : []).filter(o => !items.some(i => same(i, o)))].filter(i => now - i.at < DAYS * 86400000).slice(0, MOST);
}

/** Only a file of this PC, by its whole name: a page's process must not make the browser knock at another computer's door. Pure. */
export const ours = p => /^[a-z]:\\[^:*?"<>|]+$/i.test(p) && !/(^|\\)\.\.(\\|$)/.test(p);

export function chosen(top, files) {
  if (!Services.prefs.getBoolPref("moon.sent.on", true)) return;
  const uri = top.currentWindowGlobal?.documentURI;
  if (!uri || !/^https?$/.test(uri.scheme)) return;
  const l = files.filter(f => typeof f.path === "string" && ours(f.path) && f.size > 0).slice(0, 20);
  if (!l.length) return;
  const was = open.get(top.browserId), fresh = was && Date.now() - was.at < WAIT ? was.files.filter(o => !l.some(f => f.path === o.path)) : [];
  open.set(top.browserId, { files: [...fresh, ...l], bytes: 0, at: Date.now(), url: uri.specIgnoringRef, site: uri.host.replace(/^www\./, ""), title: top.embedderElement.contentTitle || uri.host });
  watch(true);
}

/** Requests are looked at only while a chosen file waits. */
function watch(on) {
  if (on === watching) return;
  watching = on;
  Services.obs[on ? "addObserver" : "removeObserver"](seen, "http-on-modify-request");
}
function seen(channel) {
  try {
    channel.QueryInterface(Ci.nsIHttpChannel);
    if (channel.requestMethod !== "POST" && channel.requestMethod !== "PUT" && channel.requestMethod !== "PATCH") return;
    const i = channel.loadInfo, tab = open.get((i.browsingContext ?? i.workerAssociatedBrowsingContext ?? i.frameBrowsingContext)?.top.browserId);
    if (!tab) return;
    let n = 0;
    try {
      n = +channel.getRequestHeader("Content-Length");
    } catch {}
    if (!n) n = channel.QueryInterface(Ci.nsIUploadChannel).uploadStream?.available() ?? 0;
    tab.bytes += n;
    const l = gone(tab.files, tab.bytes);
    if (!l.length) return;
    tab.bytes -= l.reduce((s, f) => s + f.size, 0);
    tab.files = tab.files.filter(f => !l.includes(f));
    keep(l, tab).catch(e => console.warn("moon: sent", e));
  } catch (e) {
    console.warn("moon: sent", e);
  } finally {
    for (const [id, t] of open) if (!t.files.length || Date.now() - t.at > WAIT) open.delete(id);
    if (!open.size) watch(false);
  }
}

let turn = Promise.resolve();
async function keep(files, { url, site, title }) {
  const at = Date.now();
  const items = await Promise.all(files.map(async ({ path, size, mtime }) => {
    // (changed between the choice and now: the sum would be of the new one, so it goes without, by size and time alone)
    let sum = "";
    const as = await IOUtils.stat(path), was = Math.abs(as.lastModified - mtime) < 2 && as.size === size;
    if (was && size <= SUM_UP_TO) sum = await IOUtils.computeHexDigest(path, "sha256");
    return { path, size, mtime, sum, site, title: title.slice(0, 200), url, at };
  }));
  // one after another, so that none is lost
  turn = turn.catch(() => {}).then(async () => {
    const dir = sharedDir(), file = PathUtils.join(dir, NAME), read = p => IOUtils.readJSON(p).catch(() => null);
    if ((await read(PathUtils.join(dir, "system.json")))?.timeline === false) return;
    await IOUtils.writeJSON(file, withSent(await read(file), items), { tmpPath: file + ".tmp" });
  });
  return turn;
}

export function start() {
  ChromeUtils.registerWindowActor("MoonSent", {
    parent: { esModuleURI: "resource://moon/sent-parent.sys.mjs" },
    child: { esModuleURI: "resource://moon/sent-child.sys.mjs", events: { change: { capture: true, mozSystemGroup: true }, drop: { mozSystemGroup: true }, paste: { mozSystemGroup: true } } },
    matches: ["http://*/*", "https://*/*"],
    allFrames: true,
    messageManagerGroups: ["browsers"],
    safeForUntrustedWebProcess: true,
  });
  // turned off: what was kept goes too
  Services.prefs.addObserver("moon.sent.on", () => {
    if (!Services.prefs.getBoolPref("moon.sent.on", true)) IOUtils.remove(PathUtils.join(sharedDir(), NAME), { ignoreAbsent: true });
  });
}
