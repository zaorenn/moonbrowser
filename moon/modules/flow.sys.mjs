/**
 * Ay Akışı (handoff): the page in front, told to the family a moment after it settles, so the notch can offer to go on with it.
 * The same file as every FoolMoon app keeps (`handoff.moonbrowser.json` in the shared folder, foolmoon_core::handoff): its title,
 * its address, and what MoonBrowser is started with to open it again. A private window's pages are never told, nor those of a space
 * that goes out another way or forgets, nor what is not a web page (the start page, settings).
 *
 * The same page goes on the family's list of what was done too (`seen.moonbrowser.json`, foolmoon_core::recent): the launcher's
 * search finds it, the notch's day line shows it. Not while the user turned that list off (the shared flag `timeline`).
 */
import { sharedDir } from "resource://moon/look.sys.mjs";
import { hushed, jarOf } from "resource://moon/spaces.sys.mjs";
import { onWindow } from "resource://moon/window.sys.mjs";

const SETTLE = 2500;
let timer = 0, timerWin = null, last = "";

/** What is told of a page, or null for one that is not told. Pure. */
export function itemOf({ url, title, isPrivate }, now = Date.now()) {
  if (isPrivate || !/^https?:\/\//i.test(url ?? "")) return null;
  const clean = url.replace(/#.*$/, "");
  return { title: (title || clean).trim().slice(0, 200), sub: clean, args: [clean], at: now };
}

function tell(w) {
  if (!w || w.closed) return;
  const b = w.gBrowser?.selectedBrowser;
  if (!b) return;
  const item = itemOf({ url: b.currentURI?.spec, title: b.contentTitle, isPrivate: w.document.documentElement.hasAttribute("privatebrowsingmode") || hushed(jarOf(w.gBrowser.selectedTab)) });
  if (!item) return;
  const key = item.title + "\n" + item.sub;
  if (key === last) return;
  last = key;
  IOUtils.writeJSON(PathUtils.join(sharedDir(), "handoff.moonbrowser.json"), item, { tmpPath: PathUtils.join(sharedDir(), "handoff.moonbrowser.json.tmp") }).catch(e => console.warn("moon: flow", e));
  noteSeen(item).catch(e => console.warn("moon: seen", e));
}

const MOST = 300;

/** The list with the page on top, once (foolmoon_core::recent::with). Pure. */
export function withSeen(list, { title, sub, args, at }) {
  const item = { kind: "page", title, sub, args, at };
  return [item, ...(Array.isArray(list) ? list : []).filter(i => !(i.kind === "page" && i.title === title && i.sub === sub))].slice(0, MOST);
}

async function readJSON(file, fallback) {
  try { return JSON.parse((await IOUtils.readUTF8(file)).replace(/^\uFEFF/, "")); } catch { return fallback; }
}

/** Puts the page on the family's list, unless the user turned the list off. */
export async function noteSeen(item) {
  const dir = sharedDir();
  if ((await readJSON(PathUtils.join(dir, "system.json"), {}))?.timeline === false) return;
  const file = PathUtils.join(dir, "seen.moonbrowser.json");
  await IOUtils.writeJSON(file, withSeen(await readJSON(file, []), item), { tmpPath: file + ".tmp" });
}

/** Waits for the page to settle (a burst of redirects, a title that comes late), then tells it. */
function soon(w) {
  // (a system module has no timers of its own: the window's)
  if (timerWin && !timerWin.closed) timerWin.clearTimeout(timer);
  timerWin = w;
  timer = w.setTimeout(() => tell(w), SETTLE);
}

export function start() {
  if (Services.env.get("MOONBROWSER_ALONE") && !Services.env.get("MOONBROWSER_FLOW")) return;
  onWindow(w => {
    const g = w.gBrowser;
    if (!g) return;
    g.tabContainer.addEventListener("TabSelect", () => soon(w));
    g.addProgressListener({
      onLocationChange(_p, _r, _l, flags) {
        if (!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT)) soon(w);
      },
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
    });
    // a title that comes after the address
    w.addEventListener("pagetitlechanged", () => soon(w), true);
    w.addEventListener("activate", () => soon(w));
  });
}
