/**
 * The shield: ads, trackers, malware sites, pop-ups and cookie walls, without an add-on. The engine has a matcher for filter lists of its
 * own, waiting for lists from Mozilla; it is given the well-known public ones instead, so a request is judged inside the engine and costs
 * no process and no script. What to hide and what to patch goes to the pages through memory all processes share.
 *
 * The lists come to this PC from their makers, straight, once a day; MoonBrowser brings none along. Sites the user trusts are the
 * engine's own exceptions (the shield in the address bar), here as there.
 */
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { onWindow, windows } from "resource://moon/window.sys.mjs";
import { answers } from "resource://moon/bridge.sys.mjs";

const lazy = {};
XPCOMUtils.defineLazyServiceGetter(lazy, "DB", "@mozilla.org/tracking-db-service;1", Ci.nsITrackingDBService);

const U = "https://ublockorigin.github.io/uAssets/", P = Services.prefs, HOUR = 3600000;
/** key, address, whether its patches may do more (its makers look after them), part of the shield it belongs to. */
export const LISTS = [
  ["easylist", "https://easylist.to/easylist/easylist.txt", false, "ads"],
  ["ubo", U + "filters/filters.min.txt", true, "ads"],
  ["quick", U + "filters/quick-fixes.min.txt", true, "ads"],
  ["unbreak", U + "filters/unbreak.min.txt", true, "ads"],
  ["turkish", "https://filters.adtidy.org/extension/ublock/filters/13.txt", false, "ads"],
  ["easyprivacy", "https://easylist.to/easylist/easyprivacy.txt", false, "trackers"],
  ["ubo-privacy", U + "filters/privacy.min.txt", true, "trackers"],
  ["badware", U + "filters/badware.min.txt", true, "danger"],
  ["cookies", U + "thirdparties/easylist-cookies.txt", false, "walls"],
];
const ENGINE = "privacy.trackingprotection.content.protection.", NAMES = ["disconnect-tracker-base"];

let worker = null, service = null, net = "", any = new Map(), pops = new Set(), asked = 0;
const calls = new Map(), counts = new WeakMap(), heard = new Set();
export const status = { sites: 0, rules: 0, at: 0, busy: false, error: "" };
export const onStatus = f => {
  heard.add(f);
  return () => heard.delete(f);
};
const say = () => heard.forEach(f => f(status));

const dir = () => PathUtils.join(PathUtils.profileDir, "moon-shield");
const on = part => P.getBoolPref("moon.shield." + part, true);
const wanted = () => (P.getBoolPref("moon.shield.on", true) ? LISTS.filter(l => on(l[3])) : []);

function read(lists) {
  worker ??= Object.assign(new ChromeWorker("resource://moon/shield.worker.js"), {
    onmessage: ({ data }) => {
      const c = calls.get(data.id);
      calls.delete(data.id);
      data.error ? c.no(new Error(data.error)) : c.ok(data.out);
      // (it is needed once a day: until then its memory is free)
      if (!calls.size) {
        worker.terminate();
        worker = null;
      }
    },
  });
  return new Promise((ok, no) => {
    calls.set(++asked, { ok, no });
    worker.postMessage({ id: asked, lists });
  });
}

/** The engine's client for lists, answering from here. */
function feed() {
  const { ContentClassifierRemoteSettingsClient: C } = ChromeUtils.importESModule("resource://gre/modules/ContentClassifierRemoteSettingsClient.sys.mjs");
  C.prototype.init = async function (s) {
    service = s;
    if (net) s.onListsChanged(NAMES, []);
  };
  C.prototype.shutdown = function () {
    service = null;
  };
  C.prototype.getListBytes = async () => new TextEncoder().encode(net);
}

function give(o) {
  const sd = Services.ppmm.sharedData;
  // (the engine's matcher takes a first line for the list's title)
  net = "! MoonBrowser\n" + o.net + "\n";
  any = new Map(o.any);
  pops = new Set(o.pops);
  o.boxes.forEach((b, i) => (b ? sd.set("moon:" + i, b) : sd.delete("moon:" + i)));
  sd.set("moon:css", o.css);
  sd.set("moon:on", true);
  sd.flush();
  status.rules = o.net ? o.net.split("\n").length : 0;
  status.sites = o.sites;
  if (service) service.onListsChanged(NAMES, []);
  P.getDefaultBranch("").setStringPref(ENGINE + "engines", "trackers");
  P.getDefaultBranch("").setBoolPref(ENGINE + "enabled", true);
  say();
}
function off() {
  P.getDefaultBranch("").setBoolPref(ENGINE + "enabled", false);
  Services.ppmm.sharedData.set("moon:on", false);
  Services.ppmm.sharedData.flush();
  net = "";
  any.clear();
  pops.clear();
  status.rules = status.sites = 0;
  say();
}

async function kept(key) {
  try {
    return await IOUtils.readUTF8(PathUtils.join(dir(), key + ".txt"));
  } catch {
    return "";
  }
}
let turn = Promise.resolve();
/** Reads what is on the disk and puts it to work. */
export function load() {
  return (turn = turn.catch(() => {}).then(async () => {
    const l = wanted();
    if (!l.length) return off();
    const lists = (await Promise.all(l.map(async ([key, , trusted]) => ({ text: await kept(key), trusted })))).filter(x => x.text);
    // the user's own rules, one a line, in the same language
    const own = P.getStringPref("moon.shield.rules", "");
    if (own) lists.push({ text: own, trusted: true });
    if (!lists.length) return undefined;
    give(await read(lists));
    return undefined;
  }));
}

/** Fetches lists older than a day; one that does not come keeps its old copy. */
export async function update(force = false) {
  if (status.busy || !P.getBoolPref("moon.shield.on", true)) return;
  status.busy = true;
  say();
  let news = 0, last = Date.now();
  try {
    await IOUtils.makeDirectory(dir(), { ignoreExisting: true });
    for (const [key, url] of wanted()) {
      const to = PathUtils.join(dir(), key + ".txt"), was = await IOUtils.stat(to).catch(() => null);
      if (was && !force && Date.now() - was.lastModified < 22 * HOUR) {
        last = Math.min(last, was.lastModified);
        continue;
      }
      try {
        const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache", signal: AbortSignal.timeout(60000) });
        const text = r.ok ? await r.text() : "";
        // (an error page is not a list)
        if (text.length < 1000 || /^\s*</.test(text)) throw new Error(`${key}: ${r.status}`);
        await IOUtils.writeUTF8(to, text, { tmpPath: to + ".new" });
        news++;
        status.error = "";
      } catch (e) {
        status.error = String(e.message ?? e);
        if (was) last = Math.min(last, was.lastModified);
      }
    }
  } finally {
    status.busy = false;
    status.at = last;
    say();
  }
  if (news) await load();
}

/* ── sites the user trusts ── */
const PERM = "trackingprotection";
function trusted() {
  const l = new Set();
  for (const p of Services.perms.getAllByTypes([PERM])) if (p.capability === Services.perms.ALLOW_ACTION) l.add(p.principal.host);
  Services.ppmm.sharedData.set("moon:trusted", l);
}

/* ── pop-ups ── */
const popHost = h => {
  for (; h.includes("."); h = h.slice(h.indexOf(".") + 1)) if (pops.has(h)) return true;
  return false;
};
/** Windows pages ask for pass here, with their address, before they exist: one that only pops up is never made. */
function windowsAsked() {
  const { BrowserDOMWindow: B } = ChromeUtils.importESModule("resource:///modules/BrowserDOMWindow.sys.mjs");
  for (const k of ["createContentWindow", "createContentWindowInFrame", "openURIInFrame"]) {
    const real = B.prototype[k];
    B.prototype[k] = function (uri, ...more) {
      let no = false;
      try {
        const from = this.win.gBrowser.selectedBrowser;
        no = on("popups") && !!uri && popHost(uri.host) && !Services.ppmm.sharedData.get("moon:trusted")?.has(from.currentURI.host);
        if (no) popped(from);
      } catch {}
      // (a plain "nothing" would make the engine open a window of its own instead)
      if (no) throw Components.Exception("a pop-up", Cr.NS_ERROR_ABORT);
      return real.call(this, uri, ...more);
    };
  }
}

/* ── how much it did: the engine keeps the book, pop-ups are added to it ── */
function popped(browser) {
  if (browser) counts.set(browser, (counts.get(browser) ?? 0) + 1);
  P.setIntPref("moon.shield.pops", P.getIntPref("moon.shield.pops", 0) + 1);
}
/** What was stopped on the page in a tab. */
export function counted(browser) {
  const L = Ci.nsIWebProgressListener, bits = L.STATE_BLOCKED_TRACKING_CONTENT | L.STATE_BLOCKED_FINGERPRINTING_CONTENT | L.STATE_BLOCKED_CRYPTOMINING_CONTENT | L.STATE_BLOCKED_SOCIALTRACKING_CONTENT | L.STATE_BLOCKED_EMAILTRACKING_CONTENT;
  let n = counts.get(browser) ?? 0;
  try {
    for (const l of Object.values(JSON.parse(browser.getContentBlockingLog()))) for (const [state, yes, times] of l) if (yes && state & bits) n += times;
  } catch {}
  return n;
}
export async function total() {
  const t = await lazy.DB.sumAllEvents().catch(() => 0);
  return t + P.getIntPref("moon.shield.pops", 0);
}

export function hidden(tokens) {
  const out = [];
  for (const t of tokens.slice(0, 20000)) {
    const l = any.get(t);
    if (l) out.push(...l);
  }
  return out;
}

export function start() {
  feed();
  windowsAsked();
  trusted();
  Services.obs.addObserver((_s, _t, what) => what && trusted(), "perm-changed");
  ChromeUtils.registerWindowActor("MoonShield", {
    parent: { esModuleURI: "resource://moon/shield-parent.sys.mjs" },
    child: { esModuleURI: "resource://moon/shield-child.sys.mjs", events: { DOMWindowCreated: {}, DOMContentLoaded: {} } },
    matches: ["http://*/*", "https://*/*"],
    allFrames: true,
    messageManagerGroups: ["browsers", "webext-browsers"],
  });
  load().catch(console.error);
  let due = 0;
  const again = () => load().catch(console.error).then(() => update());
  P.addObserver("moon.shield.", (_s, _t, name) => {
    if (/\.(pops|popups)$/.test(name)) return;
    windows()[0]?.clearTimeout(due);
    due = windows()[0]?.setTimeout(again, 400);
  });
  let first = true;
  onWindow(w => {
    if (!first) return;
    first = false;
    const t = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    w.setTimeout(() => update().catch(console.error), 4000);
    t.initWithCallback(() => update().catch(console.error), HOUR, Ci.nsITimer.TYPE_REPEATING_SLACK_LOW_PRIORITY);
    Services.obs.addObserver(() => t.cancel(), "quit-application");
  });
  answers.shield = async () => ({ total: await total(), rules: status.rules, at: status.at });
}
