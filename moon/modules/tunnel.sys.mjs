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
 */
import { spaces, onSpaces } from "resource://moon/spaces.sys.mjs";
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
export function proxy(text = Services.prefs.getStringPref("moon.tunnel.proxy", "")) {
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
/** off, starting, on or failed: as the button shows it. */
export function vpnState() {
  if (!vpnOn()) return "off";
  if (vpnWay() === "tunnel") return proxy() ? "on" : "failed";
  return state.failed ? "failed" : state.door && state.tor >= 100 ? "on" : "starting";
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
  const st = vpnState(), tor = vpnWay() === "tor";
  b.setAttribute("state", st);
  b.setAttribute("aria-pressed", st !== "off");
  b.setAttribute("title", st === "off" ? t("vpnOff") : st === "on" ? t(tor ? "vpnOnTor" : "vpnOnOwn") : st === "starting" ? t("vpnStarting", Math.max(0, state.tor)) : t("vpnFailed", tor ? state.failed || "Tor" : t("vpnNoProxy")));
}
function vpnButton(w) {
  const doc = w.document, box = doc.querySelector("#urlbar .urlbar-input-container");
  if (!box || doc.getElementById("moon-vpn")) return;
  const b = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
  b.id = "moon-vpn";
  b.textContent = "VPN";
  b.addEventListener("click", () => Services.prefs.setBoolPref(VPN, !vpnOn()));
  b.addEventListener("contextmenu", e => {
    e.preventDefault();
    menu.openPopup(b, "after_start", 0, 4, true, false, e);
  });
  // (the address bar takes a press for itself otherwise)
  b.addEventListener("mousedown", e => e.stopPropagation());
  // right click: which way, and the settings
  const menu = doc.createXULElement("menupopup");
  menu.id = "moon-vpn-menu";
  const item = (label, f, way) => {
    const m = doc.createXULElement("menuitem");
    m.setAttribute("label", label);
    if (way) m.setAttribute("type", "radio"), m.setAttribute("name", "moon-vpn-way"), (m.dataset.way = way);
    m.addEventListener("command", f);
    return m;
  };
  menu.append(item(t("vpnTor"), () => Services.prefs.setStringPref(VIA, "tor"), "tor"), item(t("vpnOwn"), () => Services.prefs.setStringPref(VIA, "tunnel"), "tunnel"), doc.createXULElement("menuseparator"), item(t("cutSettings"), () => ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(w, "tunnel")));
  menu.addEventListener("popupshowing", () => {
    for (const m of menu.querySelectorAll("[data-way]")) m.setAttribute("checked", m.dataset.way === vpnWay());
    menu.querySelector('[data-way="tunnel"]').disabled = !proxy();
  });
  doc.getElementById("mainPopupSet").append(menu);
  box.prepend(b);
  showVpn(w);
}
function vpnChanged() {
  if (vpnOn() && vpnWay() === "tor") warm().catch(() => {});
  // off, and no space goes through Tor: the helper is not kept for nothing
  else if (!spaces().list.some(s => s.way === "tor")) cut();
  tell();
}

/* ── which space a request belongs to ── */
let ways = new Map();
function learn() {
  ways = new Map();
  for (const s of spaces().list) {
    const id = s.way && Services.prefs.getIntPref(`moon.jar.${s.id}`, 0);
    if (id) ways.set(id, s);
  }
}

const filter = {
  QueryInterface: ChromeUtils.generateQI(["nsIProtocolProxyChannelFilter"]),
  applyFilter(channel, given, answer) {
    const oa = channel.loadInfo?.originAttributes, jar = oa?.userContextId ?? 0;
    let s = ways.get(jar);
    // the VPN: a circuit of its own for each jar, and for private windows apart
    if (!s && vpnOn() && !here(channel.URI)) s = { id: `vpn-${oa?.privateBrowsingId ? "p" : ""}${jar}`, way: vpnWay() };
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
  });
  Services.obs.addObserver(() => proc?.kill?.(), "quit-application-granted");
}
