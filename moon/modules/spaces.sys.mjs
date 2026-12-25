/**
 * Spaces: sets of tabs of which one is out at a time. They are the same in every FoolMoon app (shared spaces.json), so going to "Work"
 * here takes the files and the launcher along. A space may keep its own cookies, go out to the net its own way, and forget everything
 * when it is closed for the night.
 */
import { onOpening, onWindow, windows } from "resource://moon/window.sys.mjs";
import { answers, on } from "resource://moon/bridge.sys.mjs";
import { sharedDir, look, dress } from "resource://moon/look.sys.mjs";
import { el, line } from "resource://moon/dom.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";
import { parts } from "resource://moon/parts.sys.mjs";

const lazy = parts(["ContextualIdentityService", "SessionStore"]);
const SYS = () => Services.scriptSecurityManager.getSystemPrincipal();

const KEY = "moonSpace";
/** Under the tabs: what was, what was kept, and the browser's own settings. */
const TOOLS = [
  ["history", "M3.5 10a6.5 6.5 0 1 0 1.9-4.6L3.5 7.3|M3.5 3.8v3.5H7|M10 6.5V10l2.5 1.6"],
  ["bookmarks", "M5.5 3.5h9v13L10 13l-4.5 3.5Z"],
  ["downloads", "M10 3.5v8.5|M6.5 8.5L10 12l3.5-3.5|M4 15.5h12"],
  ["settings", "M3.5 6h8|M15 6h1.5|M3.5 14H5|M8.5 14h8|M13.2 4.2v3.6|M6.8 12.2v3.6"],
];
function tool(w, k) {
  if (k === "settings") return ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(w);
  if (k === "downloads") {
    if (Services.prefs.getBoolPref("moon.get.handoff", true)) {
      ChromeUtils.importESModule("resource://moon/get.sys.mjs").moonget().then(exe => {
        if (exe) {
          const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
          Subprocess.call({ command: exe, arguments: [] }).catch(() => w.openTrustedLinkIn("about:downloads", "tab"));
        } else {
          w.openTrustedLinkIn("about:downloads", "tab");
        }
      }).catch(() => w.openTrustedLinkIn("about:downloads", "tab"));
      return;
    }
    return w.openTrustedLinkIn("about:downloads", "tab");
  }
  return w.SidebarController.toggle(k === "history" ? "viewHistorySidebar" : "viewBookmarksSidebar");
}
let state = null;
const changed = new Set();
export const onSpaces = f => changed.add(f);

const file = () => PathUtils.join(sharedDir(), "spaces.json");
const clean = s => ({
  id: String(s.id).slice(0, 40), name: String(s.name ?? "").slice(0, 60), stone: /^#[0-9a-f]{6}$/i.test(s.stone ?? "") ? s.stone : "",
  own: !!s.own, way: ["tunnel", "tor"].includes(s.way) ? s.way : "", night: !!s.night, folder: typeof s.folder === "string" ? s.folder.slice(0, 1000) : "",
});
function parse(text) {
  const v = JSON.parse(text), seen = new Set();
  const list = (Array.isArray(v.list) ? v.list : []).filter(s => s && s.id && !seen.has(s.id) && seen.add(s.id)).map(clean).slice(0, 24);
  if (!list.length) list.push(clean({ id: "home", name: t("home") }));
  return { list, active: list.some(s => s.id === v.active) ? v.active : list[0].id };
}
function readNow() {
  try {
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(file());
    // (gone for a moment while another app writes it is not empty: the spaces, and with them what is open in them, stay)
    if (state && !(f.exists() && f.fileSize)) return state;
    return parse(f.exists() && f.fileSize < 262144 ? Cu.readUTF8File(f) : "{}");
  } catch {
    return state ?? parse("{}");
  }
}
export const spaces = () => (state ??= readNow());
export const spaceOf = id => spaces().list.find(s => s.id === id) ?? spaces().list[0];
async function save() {
  let old = {};
  try {
    old = JSON.parse(await IOUtils.readUTF8(file()));
  } catch {}
  await IOUtils.writeUTF8(file(), JSON.stringify({ ...old, schema: 1, list: state.list, active: state.active, updatedAt: Date.now() }, null, 2), { tmpPath: file() + ".moon" });
}
function tell() {
  for (const w of windows()) {
    if (!spaces().list.some(s => s.id === w.moon.space)) go(w, spaces().list[0].id, { quiet: true });
    draw(w);
  }
  for (const f of changed) f(state);
}

/* ── cookies of one's own ── */
export function jar(s) {
  if (!s?.own && !s?.way && !s?.night) return 0;
  const pref = `moon.jar.${s.id}`, C = lazy.ContextualIdentityService;
  let id = Services.prefs.getIntPref(pref, 0);
  if (!id || !C.getPublicIdentityFromId(id)) {
    id = C.create(s.name, "circle", "toolbar").userContextId;
    Services.prefs.setIntPref(pref, id);
  }
  return id;
}
const num = name => Services.prefs.getIntPref(name, 0);
/** The jar of the tabs of space `s` that go out through the VPN on their own; 0 when there has been none yet and none is to be made. */
export function vpnJar(s, make = true) {
  const pref = `moon.jar.vpn.${s.id}`, C = lazy.ContextualIdentityService;
  let id = num(pref);
  if (make && (!id || !C.getPublicIdentityFromId(id))) {
    id = C.create("VPN", "circle", "toolbar").userContextId;
    Services.prefs.setIntPref(pref, id);
  }
  return id;
}
/** The space whose cookies a tab, or a connection, uses. */
export const ofJar = id => (id ? spaces().list.find(s => num(`moon.jar.${s.id}`) === id || num(`moon.jar.vpn.${s.id}`) === id) : undefined);
export const jarOf = tab => +(tab?.getAttribute?.("usercontextid") ?? 0);
/** Whether a jar is that of tabs with the VPN on. */
export const isVpn = id => !!id && spaces().list.some(s => num(`moon.jar.vpn.${s.id}`) === id);
/** Whether a jar was one of ours or anybody's and is no more: what still asks from it belongs to a space that was removed. */
export const isGone = id => id > 5 && id < 0x7fffffff && !lazy.ContextualIdentityService.getPublicIdentityFromId(id);
/**
 * Whether nothing of what is done in a jar is to be written down: not in the history, not for the other apps, not for MoonGet. So it is
 * for what goes out another way (the address of a page opened through Tor is not left lying about, nor asked for directly later on), and
 * for a space that forgets.
 */
export function hushed(id) {
  const s = ofJar(id);
  return !!s && (!!s.way || s.night || isVpn(id));
}

/* ── going from one to the other ── */
/** Whether the jar of a tab is one that belongs in space `s`. */
const fits = (s, j) => j === jar(s) || (!!j && j === vpnJar(s, false));
const routed = s => !!s?.way;
/** What a tab is, told to it: the VPN's sign, and that the engine writes nothing of it into the history. */
function mark(tab) {
  const j = jarOf(tab), b = tab.linkedBrowser;
  tab.toggleAttribute("moon-vpn", isVpn(j));
  if (!b || !hushed(j)) return;
  b.setAttribute("disableglobalhistory", "true");
  try {
    if (b.browsingContext) b.browsingContext.useGlobalHistory = false;
  } catch (e) {
    console.error("moon: history", e);
  }
}
/** Opens a tab again in the jar it belongs in; nothing of it goes out before that (see the tunnel's filter). */
function rehome(w, tab, id) {
  Services.tm.dispatchToMainThread(() => {
    const g = w.gBrowser, s = spaceOf(id), j = jarOf(tab);
    if (w.closed || tab.closing || !tab.isConnected || tab.pinned || s?.id !== id || fits(s, j)) return;
    // (one of a space that is gone is not opened another way than it was)
    if (!isGone(j)) {
      const b = tab.linkedBrowser, now = b.currentURI?.spec ?? "", url = /^(about:blank)?$/.test(now) ? b.userTypedValue || undefined : now, sel = tab.selected;
      const to = openIn(w, id, url, { inBackground: true, tabIndex: tab._tPos + 1, triggeringPrincipal: SYS() });
      if (sel) g.selectedTab = to;
    }
    g.removeTab(tab, { animate: false, skipPermitUnload: true });
  });
}
const mine = (w, id) => w.gBrowser.tabs.filter(x => !x.pinned && x.getAttribute("moon-space") === id && !x.closing);
function assign(w, tab, id) {
  tab.setAttribute("moon-space", id);
  lazy.SessionStore.setCustomTabValue(tab, KEY, id);
}
function adopt(w, tab) {
  const kept = lazy.SessionStore.getCustomTabValue(tab, KEY), j = jarOf(tab);
  const id = ofJar(j)?.id ?? (spaces().list.some(s => s.id === kept) ? kept : (tab.owner ?? tab.openerTab)?.getAttribute?.("moon-space") || w.moon.space);
  assign(w, tab, id);
  mark(tab);
  // (a jar an add-on made is its own business)
  if (!fits(spaceOf(id), j) && (!j || isGone(j))) rehome(w, tab, id);
  if (id === w.moon.space || tab.pinned) w.gBrowser.showTab(tab);
  else if (!tab.selected) w.gBrowser.hideTab(tab, "moon");
}
export function openIn(w, id, url, more = {}) {
  const tab = w.gBrowser.addTab(url ?? w.BROWSER_NEW_TAB_URL, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(), userContextId: jar(spaceOf(id)) || undefined, ...more });
  assign(w, tab, id);
  return tab;
}
export function go(w, id, { quiet = false } = {}) {
  const g = w.gBrowser, from = w.moon.space;
  if (from === id || !spaces().list.some(s => s.id === id)) return;
  if (!g.selectedTab.pinned) w.moon.last.set(from, g.selectedTab);
  w.moon.space = id;
  const tabs = mine(w, id);
  for (const x of tabs) g.showTab(x);
  const last = w.moon.last.get(id);
  const next = last && !last.closing && last.isConnected && tabs.includes(last) ? last : tabs.at(-1) ?? openIn(w, id);
  g.selectedTab = next;
  for (const x of g.tabs) if (!x.pinned && x.getAttribute("moon-space") !== id) g.hideTab(x, "moon");
  if (state.active !== id) {
    state.active = id;
    if (!quiet) save().catch(console.error);
  }
  wear(w);
  draw(w);
  const order = spaces().list.map(s => s.id);
  if (!quiet) w.moon.motion?.strata(order.indexOf(id) > order.indexOf(from) ? 1 : -1);
  for (const f of changed) f(state);
}
export function step(w, by) {
  const l = spaces().list, i = l.findIndex(s => s.id === w.moon.space);
  if (l[i + by]) go(w, l[i + by].id);
}

/** The space's own stone is its accent: the window wears it. */
function wear(w) {
  const s = spaceOf(w.moon.space);
  dress(w.document, s.stone);
}

/* ── making and changing ── */
export function add(name, more = {}) {
  const s = clean({ own: true, ...more, id: Services.uuid.generateUUID().toString().slice(1, 9), name: name || `${t("space")} ${spaces().list.length + 1}` });
  state.list.push(s);
  save().catch(console.error);
  tell();
  return s;
}
/** The jar of a space goes, with all that is in it. */
function empty(pref) {
  const j = num(pref);
  Services.prefs.clearUserPref(pref);
  if (j) lazy.ContextualIdentityService.remove(j);
}
/** The pages of a space that went out another way, or forgets, are closed when it no longer does: they are not asked for directly. */
function shut(id) {
  const jars = [num(`moon.jar.${id}`), num(`moon.jar.vpn.${id}`)].filter(Boolean);
  for (const w of windows()) {
    const all = new Set([...mine(w, id), ...w.gBrowser.tabs.filter(x => !x.closing && jars.includes(jarOf(x)))]);
    for (const x of all) w.gBrowser.removeTab(x, { animate: false, skipPermitUnload: true });
  }
}
/** How many pages would be closed if space `id` went out directly from now on. */
export const wouldShut = id => (routed(spaceOf(id)) ? windows().flatMap(w => mine(w, id)).filter(x => /^https?$/.test(x.linkedBrowser.currentURI?.scheme)).length : 0);
/** After the spaces changed, here or in another app: the pages follow. */
function follow(was) {
  for (const s of was.list) {
    const n = state.list.find(x => x.id === s.id);
    if (routed(s) && n && !routed(n)) {
      shut(s.id);
      empty(`moon.jar.${s.id}`);
    }
    if (n) continue;
    leave(s, state.list[0]);
    for (const k of ["", "vpn."]) empty(`moon.jar.${k}${s.id}`);
  }
  // a space that now keeps to itself (its own cookies, another way out) takes its open pages into its jar: none stays behind going out directly
  for (const s of state.list) {
    if (!s.own && !s.way && !s.night) continue;
    for (const w of windows())
      for (const x of mine(w, s.id))
        if (!fits(s, jarOf(x)) && (!jarOf(x) || routed(s))) {
          const sel = x.selected, to = openIn(w, s.id, x.linkedBrowser.currentURI.spec, { inBackground: true, triggeringPrincipal: SYS() });
          if (sel) w.gBrowser.selectedTab = to;
          w.gBrowser.removeTab(x);
        }
  }
}
/** The tabs of a space that goes: what went out another way (or forgets) is closed, others open again in the space they go to, with its cookies. */
function leave(s, to) {
  for (const w of windows()) if (w.moon.space === s.id) go(w, to.id, { quiet: true });
  if (routed(s) || s.night) shut(s.id);
  else for (const w of windows()) move(w, mine(w, s.id), to.id);
}
export function change(id, to) {
  const i = state.list.findIndex(s => s.id === id);
  if (i < 0) return;
  const was = { list: [...state.list] };
  state.list[i] = clean({ ...state.list[i], ...to, id });
  const j = Services.prefs.getIntPref(`moon.jar.${id}`, 0);
  if (j && to.name) lazy.ContextualIdentityService.update(j, state.list[i].name, "circle", "toolbar");
  follow(was);
  save().catch(console.error);
  windows().forEach(w => w.moon.space === id && wear(w));
  tell();
}
export function remove(id) {
  const l = state.list;
  if (l.length < 2) return;
  const i = l.findIndex(s => s.id === id), to = l[i ? i - 1 : 1], s = l[i];
  if (!s) return;
  leave(s, to);
  l.splice(i, 1);
  if (state.active === id) state.active = to.id;
  for (const k of ["", "vpn."]) empty(`moon.jar.${k}${id}`);
  save().catch(console.error);
  for (const w of windows()) for (const x of mine(w, w.moon.space)) w.gBrowser.showTab(x);
  tell();
}
export function move(w, tabs, id) {
  const g = w.gBrowser, s = spaceOf(id);
  for (const x of tabs) {
    if (x.getAttribute("moon-space") === id) continue;
    // (a tab with the VPN on keeps it)
    const to = isVpn(jarOf(x)) && !routed(s) ? vpnJar(s) : jar(s);
    if (jarOf(x) !== to) {
      openIn(w, id, x.linkedBrowser.currentURI.spec, { inBackground: true, userContextId: to || 0, triggeringPrincipal: x.linkedBrowser.contentPrincipal });
      g.removeTab(x);
      continue;
    }
    if (x.selected) {
      const others = mine(w, w.moon.space).filter(y => !tabs.includes(y));
      g.selectedTab = others.at(-1) ?? openIn(w, w.moon.space);
    }
    assign(w, x, id);
    g.hideTab(x, "moon");
  }
  for (const x of g.tabs) if (!x.pinned && x.getAttribute("moon-space") !== w.moon.space) g.hideTab(x, "moon");
}

/** A night space closes: what it gathered goes. */
async function forget(id) {
  for (const j of [num(`moon.jar.${id}`), num(`moon.jar.vpn.${id}`)]) if (j) await new Promise(r => Services.clearData.deleteDataFromOriginAttributesPattern({ userContextId: j }, { onDataDeleted: r }));
}

/* ── the moons at the foot of the rail ── */
function draw(w) {
  const { document: doc } = w, strip = w.moon.strip;
  if (!strip) return;
  const l = spaces().list, at = l.findIndex(s => s.id === w.moon.space), row = strip.firstElementChild;
  while (row.children.length > l.length) row.lastElementChild.remove();
  while (row.children.length < l.length) {
    row.append(el(doc, "button.moon-disc", {}, el(doc, "i")));
  }
  l.forEach((s, i) => {
    const b = row.children[i], far = Math.min(4, Math.abs(i - at));
    b.dataset.id = s.id;
    // the space you are in is a full moon; the others wane with their distance from it, those before it from one side, those after from the other
    b.style.setProperty("--shade", (i < at ? -1 : 1) * (far ? [0, 62, 44, 30, 20][far] : 130) + "%");
    b.style.setProperty("--stone", s.stone || "var(--moon-ink)");
    b.toggleAttribute("aria-current", i === at);
    b.toggleAttribute("night", s.night);
    b.setAttribute("way", s.way);
    b.title = s.name;
    b.setAttribute("aria-label", s.name);
  });
  strip.querySelector(".moon-name").textContent = l[at]?.name ?? "";
}

/** Another app may have changed the spaces. */
export function reread() {
    const v = readNow();
    if (JSON.stringify(v) === JSON.stringify(state)) return;
    const went = v.active !== state.active, was = state;
    state = v;
    follow(was);
    tell();
    const top = windows().find(w => w === Services.wm.getMostRecentWindow("navigator:browser"));
    if (went && top) go(top, v.active, { quiet: true });
}
export function start() {
  state = readNow();
  on("shared", reread);
  answers.spaces = () => ({ list: spaces().list, active: spaces().active });
  answers.space = id => {
    const w = Services.wm.getMostRecentWindow("navigator:browser");
    if (w?.moon) go(w, id);
    return !!w;
  };
  onWindow(w => {
    if (w.document.documentElement.getAttribute("chromehidden")?.includes("toolbar")) return;
    const g = w.gBrowser, doc = w.document;
    // (a window opened from a page of a space, or for one, is in that space)
    const first = jarOf(g.selectedTab), active = spaceOf(spaces().active);
    const near = !fits(active, first) && !routed(active) ? spaces().list.find(s => !jar(s)) : null;
    w.moon.space = (ofJar(first) ?? near ?? active).id;
    w.moon.last = new Map();
    const strip = el(doc, "div", { id: "moon-spaces", slot: "tabstrip" }, el(doc, "div.moon-row", { role: "group" }), el(doc, "span.moon-name"), el(doc, "button.moon-add", { title: t("newSpace"), "aria-label": t("newSpace") }),
      el(doc, "span.moon-tools", {}, TOOLS.map(([k, d]) => el(doc, "button.moon-tool", { "data-tool": k, title: t(k), "aria-label": t(k) }, line(doc, d, 16)))));
    // the engine's own buttons under the tabs give way to these
    const main = doc.querySelector("sidebar-main");
    const hide = () => {
      const r = main?.shadowRoot;
      if (!r || r.moonDressed) return;
      const s = new w.CSSStyleSheet();
      s.replaceSync(".buttons-wrapper, #sidebar-tools-and-extensions-splitter { display: none !important; } .wrapper { padding-block-end: 0 !important; }");
      r.adoptedStyleSheets = [...r.adoptedStyleSheets, s];
      r.moonDressed = true;
    };
    hide();
    main?.updateComplete?.then(hide);
    doc.getElementById("vertical-tabs")?.after(strip);
    w.moon.strip = strip;
    strip.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.tool) return tool(w, b.dataset.tool);
      if (b.className === "moon-add") {
        const s = add();
        go(w, s.id);
        w.moon.card?.(strip.firstElementChild.lastElementChild, s.id);
      } else if (b.dataset.id === w.moon.space) w.moon.card?.(b, b.dataset.id);
      else go(w, b.dataset.id);
    });
    strip.addEventListener("contextmenu", e => {
      const b = e.target.closest(".moon-disc");
      e.preventDefault();
      e.stopPropagation();
      if (b) w.moon.card?.(b, b.dataset.id);
    });
    let turned = 0;
    strip.addEventListener("wheel", e => {
      if (Date.now() - turned < 220) return;
      turned = Date.now();
      step(w, Math.sign(e.deltaY || e.deltaX));
    }, { passive: true });

    // a new tab keeps to the space it was opened in, cookies and all
    const addTab = g.addTab;
    g.addTab = function (uri, o = {}, ...more) {
      // (what is opened from a tab with the VPN on has it too, but for an empty page)
      const from = o.ownerTab ?? g.selectedTab, blank = !uri || uri === w.BROWSER_NEW_TAB_URL || /^(chrome|resource|moz-extension):|^about:(?!blank)/.test(uri);
      const j = o.userContextId === undefined && !o.openerBrowser && !o.createLazyBrowser ? (!blank && isVpn(jarOf(from)) ? jarOf(from) : jar(spaceOf(w.moon.space))) : 0;
      return addTab.call(this, uri, j ? { ...o, userContextId: j } : o, ...more);
    };
    g.tabContainer.addEventListener("TabOpen", e => adopt(w, e.target));
    g.tabContainer.addEventListener("TabUnpinned", e => {
      const x = e.target, at = ofJar(jarOf(x))?.id ?? w.moon.space;
      assign(w, x, at);
      if (at !== w.moon.space) g.hideTab(x, "moon");
      else if (!fits(spaceOf(at), jarOf(x)) && !jarOf(x)) rehome(w, x, at);
    });
    // (a tab whose page went to sleep, or to another process, gets a new place for its page)
    for (const e of ["TabBrowserInserted", "TabRemotenessChange"]) g.tabContainer.addEventListener(e, x => mark(x.target));
    doc.addEventListener("SSTabRestoring", e => adopt(w, e.target));
    g.tabContainer.addEventListener("TabSelect", e => {
      // (a tab of another space was picked from a list or by another app: the space comes with it)
      const id = e.target.getAttribute("moon-space");
      if (id && !e.target.pinned && id !== w.moon.space) go(w, id);
    });
    // the last tab of a space is closed: the space stays, with an empty page
    const close = g.removeTab;
    g.removeTab = function (tab, ...more) {
      const id = tab.getAttribute("moon-space"), left = g.tabs.some(x => x !== tab && !x.pinned && !x.closing && [id, null].includes(x.getAttribute("moon-space")));
      // (a tab without a space yet is one of last time, on its way back: the empty page of the start gives way to it)
      if (!tab.pinned && !left && id === w.moon.space && g.tabs.length > 1 && !tab.closing) {
        const s = spaceOf(id);
        g.selectedTab = openIn(w, id);
        if (s.night) forget(id);
      }
      return close.call(this, tab, ...more);
    };
    for (const x of g.tabs) adopt(w, x);
    w.moon.onClose.push(() => spaces().list.filter(s => s.night && windows().length <= 1).forEach(s => forget(s.id)));
    wear(w);
    draw(w);
  });
  // after a night, what was left behind by a crash goes too, before anything can be opened there
  for (const s of spaces().list) if (s.night) forget(s.id).catch(console.error);
  onOpening((w, args) => {
    // a new window begins in the space one is in, with its cookies and its way out: the engine opens the first tab in the jar named here
    const j = jar(spaceOf(spaces().active));
    // (a tab torn off into a window of its own brings its jar along)
    if (!j || (args[5] !== undefined && args[5] !== null) || args[0]?.linkedBrowser) return;
    if (args.length < 9) args[8] ??= SYS();
    args[5] = j;
  });
}
export { look };
