/**
 * The tunnel: a space may go out to the net another way than the PC does.
 *
 *  - "tor": through the Tor network. moontunnel.exe (beside moonbrowser.exe) is started the first time such a space asks for anything,
 *    opens a door on this PC that only this browser has the word for, and goes out through Tor with circuits of each space's own.
 *  - "tunnel": through a proxy one brings oneself (most VPN providers offer one: socks5://name:word@host:port, or https://host:port).
 *
 * Either way names are resolved at the far end, never on this PC, and nothing falls back to going out directly: when the way is not
 * there (not yet started, gone, not set), the page does not load. Everything else (the other spaces, the engine's own updates) goes
 * out as before.
 *
 * The VPN is the same way for the whole browser at one click: every space, every window, private ones too, each with a circuit of its own.
 * Only this browser goes through it, never the rest of the PC, and pages on this PC (localhost) are not sent away. A space that has a
 * way of its own keeps it.
 *
 * One tab can have it too. Such a tab has a jar of its own (cookies, workers, everything the engine keeps apart), and the way hangs on the
 * jar, not on the tab: what a page starts in the background, what it opens, and the tab brought back after it was closed all go out the same way.
 */
import { spaces, onSpaces, isGone, isVpn, jar, jarOf, ofJar, openIn, spaceOf, vpnJar } from "resource://moon/spaces.sys.mjs";
import { answers } from "resource://moon/bridge.sys.mjs";
import { windows, onWindow } from "resource://moon/window.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
});
const PPS = () => Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService);
const FOREVER = 0xffffffff, REMOTE = Ci.nsIProxyInfo.TRANSPARENT_PROXY_RESOLVES_HOST;
// a door nobody keeps: what is sent there goes nowhere (port 9 is "discard", and nothing listens on it here)
const NOWHERE = () => PPS().newProxyInfo("socks", "127.0.0.1", 9, "", "", REMOTE, FOREVER, null);

/** How the tunnel is doing, for the window and the settings page. */
export const state = { tor: -1, door: "", failed: "", proxy: "" };
const told = new Set();
export const onTunnel = f => told.add(f);
const tell = () => {
  for (const f of told) f(state);
  for (const w of windows()) {
    w.document.documentElement.setAttribute("moon-tor", state.failed ? "failed" : state.tor < 0 ? "" : state.tor < 100 ? "starting" : "ready");
    showVpn(w);
  }
};

/* ── the Tor door ── */
let door = null, proc = null;
const word = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
export function helper() {
  const said = Services.env.get("MOONBROWSER_TUNNEL");
  // (the engine starts programs only by their path as Windows writes it)
  if (said) return said.replaceAll("/", "\\");
  // installed: <home>\moonbrowser.exe, <home>\moontunnel.exe, <home>\engine\<version>\firefox.exe
  const f = Services.dirsvc.get("GreD", Ci.nsIFile).parent.parent;
  f.append("moontunnel.exe");
  return f.path;
}
function openDoor() {
  return (door ??= (async () => {
    state.tor = 0;
    state.failed = "";
    tell();
    const dir = PathUtils.join(PathUtils.localProfileDir, "tor");
    await IOUtils.makeDirectory(dir, { ignoreExisting: true });
    proc = await lazy.Subprocess.call({ command: helper(), arguments: ["tor", dir], stdin: "pipe", stdout: "pipe", stderr: "stdout" });
    proc.stdin.write(word + "\n");
    let rest = "", at = "";
    const lines = async function* () {
      for (;;) {
        const s = await proc.stdout.readString();
        if (!s) return;
        rest += s;
        let i;
        while ((i = rest.indexOf("\n")) >= 0) {
          yield rest.slice(0, i).trim();
          rest = rest.slice(i + 1);
        }
      }
    }();
    // (read by hand: leaving a for-await loop would end the lines for good)
    for (let l = await lines.next(); !l.done; l = await lines.next())
      if (l.value.startsWith("door ")) {
        at = l.value.slice(5);
        break;
      }
    if (!at) throw new Error("no door");
    state.door = at;
    tell();
    // how far Tor has come, until the helper goes
    (async () => {
      for await (const l of lines) {
        if (l.startsWith("tor failed")) state.failed = l.slice(11);
        else if (l.startsWith("tor ")) state.tor = Number(l.slice(4)) || 0;
        tell();
      }
    })().finally(() => {
      door = proc = null;
      state.door = "";
      state.tor = -1;
      tell();
    });
    const [host, port] = [at.slice(0, at.lastIndexOf(":")), Number(at.slice(at.lastIndexOf(":") + 1))];
    return { host, port };
  })().catch(e => {
    door = null;
    const why = String(e.message ?? e);
    // (what the engine says when the helper is not there is said plainly)
    state.failed = /does not exist|not executable/.test(why) ? t("tunnelMissing") : why;
    tell();
    throw e;
  }));
}

/** Opens the way before a page asks for it. */
export const warm = () => openDoor();
/** Ends the helper; its door closes with it (and opens again at the next page of such a space). */
export async function cut() {
  const p = proc;
  if (p) {
    p.kill();
    await p.wait();
  }
}

/* ── one's own proxy ── */
const PROXY = "moon.tunnel.proxy", WORD = "moon.tunnel.word";
const SDR = () => Cc["@mozilla.org/login-manager/crypto/SDR;1"].getService(Ci.nsILoginManagerCrypto);
let kept = null;
/** The password of the proxy is not left lying in the settings file: it is kept as the browser keeps saved passwords, apart from the address. */
function putAway() {
  const text = Services.prefs.getStringPref(PROXY, "").trim();
  kept = null;
  if (!text) return Services.prefs.clearUserPref(WORD);
  const p = parsed(text);
  if (!p?.word) return undefined;
  const bare = new URL(text);
  bare.password = "";
  Services.prefs.setStringPref(WORD, SDR().encrypt(JSON.stringify({ of: of(p), word: p.word })));
  kept = null;
  return Services.prefs.setStringPref(PROXY, bare.href.replace(/\/$/, ""));
}
const of = p => [p.type, p.name, p.host, p.port].join(" ");
/** The password that belongs to this address and name; one kept for another is not sent there. */
function wordOf(p) {
  if (kept === null) {
    kept = {};
    try {
      const c = Services.prefs.getStringPref(WORD, "");
      if (c) kept = JSON.parse(SDR().decrypt(c));
    } catch (e) {
      console.error("moon: proxy", e);
    }
  }
  return kept.of === of(p) ? kept.word : "";
}
export function proxy(text) {
  const p = parsed(text ?? Services.prefs.getStringPref(PROXY, ""));
  if (p && text === undefined && p.name && !p.word) p.word = wordOf(p);
  return p;
}
function parsed(text) {
  try {
    const u = new URL(text.trim());
    const type = { "socks5:": "socks", "socks:": "socks", "socks4:": "socks4", "http:": "http", "https:": "https" }[u.protocol];
    const port = Number(u.port) || { http: 80, https: 443 }[type];
    if (!type || !u.hostname || !port) return null;
    return { type, host: u.hostname.replace(/^\[|\]$/g, ""), port, name: decodeURIComponent(u.username), word: decodeURIComponent(u.password) };
  } catch {
    return null;
  }
}

/* ── the VPN ── */
const VPN = "moon.vpn.on", VIA = "moon.vpn.way";
export const vpnOn = () => Services.prefs.getBoolPref(VPN, false);
export const vpnWay = () => (Services.prefs.getStringPref(VIA, "tor") === "tunnel" ? "tunnel" : "tor");
export const tabVpn = tab => isVpn(jarOf(tab));
function anyTabVpn() {
  for (const w of windows()) {
    for (const tab of w.gBrowser?.tabs ?? []) {
      if (tabVpn(tab)) return true;
    }
  }
  return false;
}
function routeState(active, way = vpnWay()) {
  if (!active) return "off";
  if (way === "tunnel") return proxy() ? "on" : "failed";
  return state.failed ? "failed" : state.door && state.tor >= 100 ? "on" : "starting";
}
/** off, starting, on or failed: as the global VPN reports it. */
export function vpnState() {
  return routeState(vpnOn());
}
/** The VPN for one tab, on or off: its page is opened again in the jar that goes out so (the site sees somebody new). Gives the new tab. */
export function setTabVpn(w, tab, on) {
  const g = w.gBrowser, s = spaceOf(tab?.getAttribute?.("moon-space") ?? w.moon.space);
  if (!tab || tab.closing || s.way || on === tabVpn(tab)) return tab;
  if (on && vpnWay() === "tor") warm().catch(() => {});
  const spec = tab.linkedBrowser?.currentURI?.spec ?? "", sel = tab.selected, pinned = tab.pinned;
  const to = openIn(w, s.id, /^https?:/i.test(spec) ? spec : undefined, { userContextId: on ? vpnJar(s) : jar(s), inBackground: true, tabIndex: tab._tPos + 1, skipAnimation: true });
  if (pinned) g.pinTab(to);
  if (sel) g.selectedTab = to;
  g.removeTab(tab, { animate: false, skipPermitUnload: true });
  spare();
  showVpn(w);
  return to;
}
/** The helper is not kept when nothing goes out through it. */
function spare() {
  if (!vpnOn() && !anyTabVpn() && !spaces().list.some(s => s.way === "tor")) cut();
}
/** A page on this PC is not sent away. */
function here(uri) {
  let h = "";
  try {
    h = uri?.host ?? "";
  } catch {}
  return h === "localhost" || h.endsWith(".localhost") || h === "::1" || /^127\.\d+\.\d+\.\d+$/.test(h);
}
function showVpn(w) {
  const b = w.document.getElementById("moon-vpn");
  if (!b) return;
  const own = spaceOf(w.moon?.space)?.way, tabOn = tabVpn(w.gBrowser?.selectedTab) || !!own;
  const allOn = vpnOn();
  const st = routeState(tabOn || allOn, own || vpnWay()), tor = (own || vpnWay()) === "tor";
  b.setAttribute("state", st);
  b.setAttribute("aria-pressed", st !== "off");
  b.toggleAttribute("tab-only", tabOn && !allOn);
  const title =
    st === "off" ? t("vpnOff")
      : st === "starting" ? t("vpnStarting", Math.max(0, state.tor))
        : st === "failed" ? t("vpnFailed", tor ? state.failed || "Tor" : t("vpnNoProxy"))
          : own ? t(tor ? "vpnSpaceTor" : "vpnSpaceOwn")
          : tabOn && !allOn ? t(tor ? "vpnTabOnTor" : "vpnTabOnOwn")
            : t(tor ? "vpnOnTor" : "vpnOnOwn");
  b.setAttribute("title", title);
}
function vpnButton(w) {
  const doc = w.document, box = doc.querySelector("#urlbar .urlbar-input-container");
  if (!box || doc.getElementById("moon-vpn")) return;
  const b = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
  b.id = "moon-vpn";
  b.textContent = "VPN";
  b.addEventListener("click", () => {
    const tab = w.gBrowser?.selectedTab;
    // (a space with a way out of its own has it for all its tabs)
    if (spaceOf(w.moon?.space)?.way) ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(w, "tunnel");
    else if (tab) setTabVpn(w, tab, !tabVpn(tab));
  });
  b.addEventListener("contextmenu", e => {
    e.preventDefault();
    menu.openPopup(b, "after_start", 0, 4, true, false, e);
  });
  // (the address bar takes a press for itself otherwise)
  b.addEventListener("mousedown", e => e.stopPropagation());
  // right click: which way, global toggle, and the settings
  const menu = doc.createXULElement("menupopup");
  menu.id = "moon-vpn-menu";
  const item = (label, f, way, kind = "radio") => {
    const m = doc.createXULElement("menuitem");
    m.setAttribute("label", label);
    if (way) m.setAttribute("type", kind), m.setAttribute("name", "moon-vpn-way"), (m.dataset.way = way);
    else if (kind === "checkbox") m.setAttribute("type", "checkbox");
    m.addEventListener("command", f);
    return m;
  };
  const allItem = item(t("vpnAllMenu"), () => Services.prefs.setBoolPref(VPN, !vpnOn()), "", "checkbox");
  menu.append(
    item(t("vpnTor"), () => Services.prefs.setStringPref(VIA, "tor"), "tor"),
    item(t("vpnOwn"), () => Services.prefs.setStringPref(VIA, "tunnel"), "tunnel"),
    doc.createXULElement("menuseparator"),
    allItem,
    doc.createXULElement("menuseparator"),
    item(t("cutSettings"), () => ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(w, "tunnel"), "", "normal"),
  );
  menu.addEventListener("popupshowing", () => {
    for (const m of menu.querySelectorAll("[data-way]")) m.setAttribute("checked", m.dataset.way === vpnWay());
    menu.querySelector('[data-way="tunnel"]').disabled = !proxy();
    allItem.setAttribute("checked", String(vpnOn()));
  });
  doc.getElementById("mainPopupSet").append(menu);
  box.prepend(b);
  // Tab context menu entry: toggle VPN for the right-clicked tab only
  const tmenu = doc.getElementById("tabContextMenu");
  if (tmenu && !doc.getElementById("moon-tab-vpn-item")) {
    const ti = doc.createXULElement("menuitem");
    ti.id = "moon-tab-vpn-item";
    ti.setAttribute("type", "checkbox");
    ti.setAttribute("label", t("vpnTabMenu"));
    ti.addEventListener("command", () => {
      const target = w.TabContextMenu?.contextTab || w.gBrowser?.selectedTab;
      if (target) setTabVpn(w, target, !tabVpn(target));
    });
    tmenu.addEventListener("popupshowing", () => {
      const target = w.TabContextMenu?.contextTab || w.gBrowser?.selectedTab;
      ti.setAttribute("checked", String(tabVpn(target)));
      ti.disabled = !!spaceOf(target?.getAttribute("moon-space"))?.way;
    });
    tmenu.insertBefore(ti, doc.getElementById("context_pinTab") ?? null);
  }
  w.gBrowser?.tabContainer?.addEventListener("TabSelect", () => showVpn(w));
  w.gBrowser?.tabContainer?.addEventListener("TabClose", () => {
    w.setTimeout(spare, 50);
  });
  showVpn(w);
}
function vpnChanged() {
  if ((vpnOn() || anyTabVpn()) && vpnWay() === "tor") warm().catch(() => {});
  // off, and no space or tab goes through Tor: the helper is not kept for nothing
  else spare();
  tell();
}

/* ── which space a request belongs to ── */
let ways = new Map();
function learn() {
  ways = new Map();
  for (const s of spaces().list) {
    const id = s.way && Services.prefs.getIntPref(`moon.jar.${s.id}`, 0), own = vpnJar(s, false);
    if (id) ways.set(id, s);
    if (own) ways.set(own, { id: `tab-${own}`, vpn: true });
  }
}
/** The way out of a jar: { id, way, name } (`vpn` when it is the VPN's), or null when it goes out as the PC does. */
export function wayOf(j, priv = false) {
  const s = ways.get(j);
  if (s) return s.vpn ? { ...s, way: vpnWay() } : s;
  // the VPN: a circuit of its own for each jar, and for private windows apart
  return vpnOn() ? { id: `vpn-${priv ? "p" : ""}${j}`, vpn: true, way: vpnWay() } : null;
}
/**
 * Whether a request goes out from a page that is not where it belongs: in a space with a way of its own, but not in its jar (it is about
 * to be opened again there), or in a jar that is no more. It is stopped: a request that cannot be told is never let out directly.
 */
function astray(li, j) {
  if (j) return isGone(j) && !ofJar(j);
  if (!ways.size) return false;
  const b = (li?.browsingContext ?? li?.targetBrowsingContext)?.top?.embedderElement, tab = b?.documentGlobal?.gBrowser?.getTabForBrowser?.(b) ?? b?.ownerGlobal?.gBrowser?.getTabForBrowser?.(b);
  return !!tab && !tab.pinned && tab.hasAttribute("moon-space") && !!spaceOf(tab.getAttribute("moon-space"))?.way;
}

const filter = {
  QueryInterface: ChromeUtils.generateQI(["nsIProtocolProxyChannelFilter"]),
  applyFilter(channel, given, answer) {
    const li = channel.loadInfo, oa = li?.originAttributes, j = oa?.userContextId ?? 0, near = here(channel.URI);
    const way = wayOf(j, !!oa?.privateBrowsingId), s = way?.vpn && near ? null : way;
    if (!s && !near && astray(li, j)) return answer.onProxyFilterResult(NOWHERE());
    if (!s) return answer.onProxyFilterResult(given);
    if (s.way === "tunnel") {
      const p = proxy();
      if (!p) return answer.onProxyFilterResult(NOWHERE());
      return answer.onProxyFilterResult(p.name || p.word
        ? PPS().newProxyInfoWithAuth(p.type, p.host, p.port, p.name, p.word, "", s.id, REMOTE, FOREVER, null)
        : PPS().newProxyInfo(p.type, p.host, p.port, "", s.id, REMOTE, FOREVER, null));
    }
    // Tor: the space's name is its user name, so it never shares a circuit with another space
    openDoor().then(
      d => answer.onProxyFilterResult(PPS().newProxyInfoWithAuth("socks", d.host, d.port, s.id, word, "", s.id, REMOTE, FOREVER, null)),
      () => answer.onProxyFilterResult(NOWHERE()),
    );
  },
};

export function start() {
  try {
    putAway();
  } catch (e) {
    console.error("moon: proxy", e);
  }
  Services.prefs.addObserver(PROXY, () => {
    try {
      putAway();
    } catch (e) {
      console.error("moon: proxy", e);
    }
  });
  learn();
  onSpaces(learn);
  // a space only gets cookies of its own once it is first used; going another way needs them from the start
  Services.prefs.addObserver("moon.jar.", learn);
  // filters are asked in the order of their places; the last place has the last word, so nothing else (an add-on) can send such a space out directly
  PPS().registerChannelFilter(filter, 4e9);
  answers.tunnel = () => ({ ...state, own: !!proxy(), vpn: vpnState() });
  onWindow(vpnButton);
  for (const p of [VPN, VIA, "moon.tunnel.proxy"]) Services.prefs.addObserver(p, vpnChanged);
  if (vpnOn() && vpnWay() === "tor") warm().catch(() => {});
  // a page that could not be had, in such a space, says why in its own words
  ChromeUtils.registerWindowActor("MoonCut", {
    parent: { esModuleURI: "resource://moon/cut-parent.sys.mjs" },
    child: { esModuleURI: "resource://moon/cut-child.sys.mjs", events: { DOMContentLoaded: {} } },
    matches: ["about:neterror?*", "about:httpsonlyerror?*"],
    messageManagerGroups: ["browsers"],
    safeForUntrustedWebProcess: true, // (newer engines load nothing into the process of a page that does not say so)
  });
  Services.obs.addObserver(() => proc?.kill?.(), "quit-application-granted");
}
