/**
 * Rest: tabs nobody looks at give their memory back. How long ago a tab was used shows on its stone (motion.css), and a tab that rests
 * keeps its place and its scroll; it wakes when it is opened. Never the page in front, one that plays, records, shares, asks before it is
 * left, or that something was typed into (what a page keeps of that only in its own memory would be gone).
 */
import { onWindow, windows } from "resource://moon/window.sys.mjs";
import { answers, on } from "resource://moon/bridge.sys.mjs";
import { mark } from "resource://moon/places.sys.mjs";

const MIN = 60000, pref = Services.prefs;
let timer = null;

const host = t => {
  try {
    return t.linkedBrowser.currentURI.host;
  } catch {
    return "";
  }
};
/** Pages something was typed into: the window global one typed in, while it is there. */
const typed = new WeakMap();
export class MoonTypedParent extends JSWindowActorParent {
  receiveMessage() {
    const top = this.browsingContext?.top;
    if (top?.embedderElement) typed.set(top.embedderElement, top.currentWindowGlobal?.innerWindowId);
  }
}
const wrote = b => typed.has(b) && typed.get(b) === b.browsingContext?.currentWindowGlobal?.innerWindowId;
const awake = t => !t.hasAttribute("pending") && !!t.linkedPanel;
const age = t => (t.selected ? 0 : Date.now() - t.lastAccessed);
export function busy(t) {
  const b = t.linkedBrowser, kept = pref.getStringPref("moon.rest.keep", "").split(/[\s,]+/).filter(Boolean), h = host(t);
  return t.selected || t.closing || t.hasAttribute("soundplaying") || t.hasAttribute("pictureinpicture") || t.hasAttribute("busy") || b._sharingState?.webRTC?.sharing || t.splitview?.hasActiveTab
    || b.currentURI.schemeIs("about") || kept.some(k => h === k || h.endsWith("." + k)) || b.browsingContext?.currentWindowGlobal?.hasActivePeerConnections?.() || wrote(b);
}
async function rest(w, t) {
  if (busy(t) || !awake(t)) return false;
  await w.gBrowser.prepareDiscardBrowser(t);
  return !busy(t) && awake(t) && w.gBrowser.discardBrowser(t);
}
async function all(filter = () => true) {
  let n = 0;
  for (const w of windows()) for (const t of [...w.gBrowser.tabs]) if (filter(t) && (await rest(w, t))) n++;
  return n;
}
export async function memory() {
  const p = await ChromeUtils.requestProcInfo(), kids = p.children.reduce((a, c) => a + c.memory, 0);
  return { total: p.memory + kids, processes: p.children.length + 1, pages: p.children.filter(c => c.type.startsWith("web")).length };
}

/** Once a minute while there is something to rest; the engine's own timer wakes nothing else. */
async function look() {
  const minutes = Math.max(1, pref.getIntPref("moon.rest.minutes", 20)), on = pref.getBoolPref("moon.rest.on", true);
  const open = [];
  for (const w of windows())
    for (const t of w.gBrowser.tabs) {
      const a = age(t), d = a > 60 * MIN ? "2" : a > 15 * MIN ? "1" : "0";
      if (t.getAttribute("moon-depth") !== d) t.setAttribute("moon-depth", d);
      if (awake(t) && !t.selected) open.push([a, w, t]);
    }
  if (!on) return;
  // (a pinned tab is one that is wanted often: it stays three times as long)
  for (const [a, w, t] of open) if (a > minutes * MIN * (t.pinned ? 3 : 1)) await rest(w, t);
  const most = pref.getIntPref("moon.rest.budget", 1500) * 1048576;
  if (!most || open.length < 2) return;
  let { total } = await memory();
  for (const [a, w, t] of open.sort((x, y) => y[0] - x[0])) {
    if (total <= most || a < 2 * MIN) break;
    if (await rest(w, t)) ({ total } = await memory());
  }
}

const asleep = w => (w.closed ? [] : w.gBrowser.tabs.filter(t => t.pinned && !t.selected && t.hasAttribute("pending")));
/** Whether the site of a tab was allowed to send notifications. */
function calls(t) {
  try {
    const at = Services.scriptSecurityManager.createContentPrincipal(t.linkedBrowser.currentURI, { userContextId: +(t.getAttribute("usercontextid") ?? 0) });
    return Services.perms.testExactPermissionFromPrincipal(at, "desktop-notification") === Services.perms.ALLOW_ACTION;
  } catch {
    return false;
  }
}
/** The engine gives each pinned tab a process of its own at the start, also those that sleep: it is given back, and the tab keeps a mark. */
function settle(w) {
  const by = Services.scriptSecurityManager.getSystemPrincipal();
  for (const t of asleep(w)) {
    const m = mark(t.linkedBrowser.currentURI.spec);
    if (t.linkedPanel && !calls(t)) w.gBrowser.discardBrowser(t);
    if (m && !t.getAttribute("image")) w.gBrowser.setIcon(t, m, by);
  }
}
/** After a start pinned tabs sleep like the others. One whose site was allowed to send notifications is wanted for them: it wakes. */
function wake(w) {
  for (const t of asleep(w)) if (calls(t)) w.gBrowser.reloadTab(t);
}

export function start() {
  ChromeUtils.registerWindowActor("MoonTyped", {
    parent: { esModuleURI: "resource://moon/rest.sys.mjs" },
    child: { esModuleURI: "resource://moon/typed-child.sys.mjs", events: { input: { capture: true, mozSystemGroup: true } } },
    matches: ["http://*/*", "https://*/*", "file:///*"],
    allFrames: true,
    messageManagerGroups: ["browsers"],
    safeForUntrustedWebProcess: true, // (newer engines load nothing into the process of a page that does not say so)
  });
  on("rest", () => all());
  answers.rest = async () => {
    const before = (await memory()).total, tabs = await all();
    Services.obs.notifyObservers(null, "memory-pressure", "heap-minimize");
    return { tabs, freed: Math.max(0, before - (await memory()).total) };
  };
  answers.memory = memory;
  onWindow(w => {
    // (the first window may have its tabs back before this is heard, a later one only after)
    const back = () => {
      w.setTimeout(() => settle(w), 300);
      w.setTimeout(() => w.requestIdleCallback(() => (settle(w), wake(w)), { timeout: 5000 }), 1500);
    };
    w.SessionStore.promiseAllWindowsRestored.then(back);
    w.addEventListener("SSWindowRestored", back, { once: true });
    timer ??= Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    timer.initWithCallback(() => look().catch(console.error), MIN, Ci.nsITimer.TYPE_REPEATING_SLACK_LOW_PRIORITY);
    // a window put away for a while gives back what it only kept to be quick
    let away = 0;
    w.addEventListener("sizemodechange", () => {
      w.clearTimeout(away);
      if (w.windowState === w.STATE_MINIMIZED) away = w.setTimeout(() => Services.obs.notifyObservers(null, "memory-pressure", "heap-minimize"), 5 * MIN);
    });
  });
}
export { all as restAll, look };
