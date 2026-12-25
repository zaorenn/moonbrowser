/** The browser's place among the FoolMoon apps: what it hears from them, what it answers, what it tells them. */
import { reread, sharedDir } from "resource://moon/look.sys.mjs";

/** (asked for when it is needed: the spaces hear from here themselves) */
const secret = tab => {
  const { hushed, jarOf } = ChromeUtils.importESModule("resource://moon/spaces.sys.mjs");
  return hushed(jarOf(tab));
};

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  ctypes: "resource://gre/modules/ctypes.sys.mjs",
});

const NAME = "moonbrowser";
let worker = null, wake = null;
const heard = new Map();
/** What to do when a word is heard, or a shared file may have changed ("shared"). */
export const on = (word, f) => heard.set(word, [...(heard.get(word) ?? []), f]);

export function win() {
  return lazy.BrowserWindowTracker.getTopWindow({ allowPopups: false }) ?? Services.wm.getMostRecentWindow("navigator:browser");
}
function front() {
  const w = win();
  if (!w) return null;
  if (w.windowState === w.STATE_MINIMIZED) w.restore();
  w.focus();
  return w;
}

/** Lets YouTube play audio/video without an extra click when opened from Alt+Space: said once for a profile, what the user chooses then stays. */
export function allowYoutubeAutoplay() {
  try {
    if (Services.prefs.getBoolPref("moon.youtube.asked", false)) return;
    Services.prefs.setBoolPref("moon.youtube.asked", true);
    const prin = Services.scriptSecurityManager.createContentPrincipalFromOrigin("https://www.youtube.com");
    if (Services.perms.testExactPermissionFromPrincipal(prin, "autoplay-media") === Services.perms.UNKNOWN_ACTION) {
      Services.perms.addFromPrincipal(prin, "autoplay-media", Services.perms.ALLOW_ACTION, Services.perms.EXPIRE_NEVER);
    }
  } catch (e) {
    console.error("moon: yt autoplay", e);
  }
}

const norm = s => (s ?? "").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
/** Open tabs that hold every word, the likelier first; none of a private window, nor of a space that goes out another way or forgets. */
export function tabs(q, limit = 8) {
  const words = norm(q).split(/\s+/).filter(Boolean), out = [];
  for (const w of Services.wm.getEnumerator("navigator:browser")) {
    if (w.closed || w.document.documentElement.hasAttribute("privatebrowsingmode")) continue;
    for (const t of w.gBrowser.tabs) {
      if (secret(t)) continue;
      const url = t.linkedBrowser.currentURI.spec, title = t.label, hay = norm(title + " " + url);
      if (!words.every(x => hay.includes(x))) continue;
      const n = norm(title);
      out.push({ id: t.linkedPanel || t.permanentKey?.id || "", tab: t, title, url, resting: t.hasAttribute("pending"), seen: t.lastAccessed === Infinity ? Date.now() : t.lastAccessed, at: words.length && n.startsWith(words[0]) ? 0 : words.length && n.includes(words[0]) ? 1 : 2 });
    }
  }
  return out.sort((a, b) => a.at - b.at || b.seen - a.seen).slice(0, limit);
}
const ids = new WeakMap();
let last = 0;
const idOf = t => ids.get(t) ?? (ids.set(t, ++last), last);
function byId(id) {
  for (const w of Services.wm.getEnumerator("navigator:browser")) for (const t of w.gBrowser?.tabs ?? []) if (ids.get(t) === id) return t;
  return null;
}

/** Answers for the pipe: `word\targument…`. Others (spaces, rest, shield) add theirs. */
export const answers = {
  tabs(limit, q) {
    return tabs(q ?? "", Math.min(40, +limit || 8)).map(t => ({ id: idOf(t.tab), title: t.title, url: t.url, resting: t.resting, space: t.tab.getAttribute("moon-space") ?? "" }));
  },
  go(id) {
    const t = byId(+id);
    if (!t) return false;
    t.documentGlobal.gBrowser.selectedTab = t;
    t.documentGlobal.focus();
    return true;
  },
  close(id) {
    const t = byId(+id);
    t?.documentGlobal.gBrowser.removeTab(t, { animate: true });
    return !!t;
  },
  open(url) {
    const target = typeof url === "string" ? url.trim() : "";
    if (!/^https?:\/\//i.test(target)) return false;
    allowYoutubeAutoplay();
    const w = front();
    if (!w) return false;
    try {
      const sel = w.gBrowser.selectedTab;
      const cur = sel?.linkedBrowser?.currentURI?.spec ?? "";
      const isBlank = !cur || cur === "about:blank" || cur === "about:newtab" || cur.startsWith("chrome://moon/content/start.html");
      if (Services.prefs.getBoolPref("moon.glance.external", true) && sel && !sel.closing && !isBlank) {
        ChromeUtils.importESModule("resource://moon/glance.sys.mjs").glance(w, target, sel);
      } else {
        w.gBrowser.selectedTab = w.gBrowser.addTrustedTab(target);
      }
      return true;
    } catch (e) {
      console.error("moon: pipe open", e);
      return false;
    }
  },
  /** The page in front, for whoever notes where something came from. A private window is nobody's business. */
  now() {
    const w = win();
    if (!w || w.document.documentElement.hasAttribute("privatebrowsingmode") || secret(w.gBrowser.selectedTab)) return null;
    const b = w.gBrowser.selectedBrowser;
    return /^https?$/.test(b.currentURI.scheme) ? { title: b.contentTitle, url: b.currentURI.specIgnoringRef } : null;
  },
  async visited(limit, q) {
    if (!q?.trim()) return [];
    const db = await lazy.PlacesUtils.promiseDBConnection(), words = q.trim().split(/\s+/).slice(0, 4);
    const like = words.map((_w, i) => `(title LIKE :w${i} ESCAPE '/' OR url LIKE :w${i} ESCAPE '/')`).join(" AND ");
    const rows = await db.executeCached(`SELECT title, url FROM moz_places WHERE hidden = 0 AND last_visit_date NOT NULL AND ${like} ORDER BY frecency DESC LIMIT ${Math.min(20, +limit || 6)}`, Object.fromEntries(words.map((w, i) => ["w" + i, `%${w.replace(/[%_/]/g, "/$&")}%`])));
    return rows.map(r => ({ title: r.getResultByName("title") ?? "", url: r.getResultByName("url") }));
  },
};

async function answer({ ask, id }) {
  const [word, ...a] = ask.split("\t");
  let say = null;
  try {
    if (Object.hasOwn(answers, word)) say = await answers[word](...a);
  } catch (e) {
    console.error("moon: pipe", e);
  }
  worker?.postMessage({ id, say: say ?? null });
}

export function start() {
  const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  dir.initWithPath(sharedDir());
  if (!dir.exists()) dir.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
  allowYoutubeAutoplay();
  on("shared", reread);
  on("show", front);
  on("quit", () => Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit));
  // (a copy opened for a test keeps to itself)
  if (Services.env.get("MOONBROWSER_ALONE")) return;
  const name = `Local\\FoolMoon.${NAME}.${Services.appinfo.processID}`;
  worker = new ChromeWorker("resource://moon/bridge.worker.js");
  worker.onmessage = ({ data }) => {
    if (data.ask !== undefined) answer(data);
    else for (const f of heard.get(data.heard) ?? []) Promise.try(f).catch(e => console.error(`moon: ${data.heard}`, e));
  };
  worker.onerror = e => console.error("moon: bridge", e.message, e.lineno);
  worker.postMessage({ start: { shared: sharedDir(), name: NAME, words: ["show", "quit", "rest"], wake: name } });
  const { ctypes } = lazy, k = ctypes.open("kernel32.dll"), H = ctypes.uintptr_t;
  wake = () => {
    const open = k.declare("OpenEventW", ctypes.winapi_abi, H, ctypes.uint32_t, ctypes.int, ctypes.char16_t.ptr);
    const h = open(2, 0, name);
    k.declare("SetEvent", ctypes.winapi_abi, ctypes.int, H)(h);
    k.declare("CloseHandle", ctypes.winapi_abi, ctypes.int, H)(h);
  };
  Services.obs.addObserver(() => {
    const w = worker;
    worker = null;
    w.terminate();
    wake();
  }, "quit-application-granted");
}
