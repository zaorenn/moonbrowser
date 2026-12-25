/**
 * Web panels: sites kept at the side (a chat, a calendar, music), opened over the page as a card of glass from a row of stones above the
 * spaces, in their phone layout. Only one panel lives at a time, and a panel put away is let go after a while: a panel costs nothing
 * while it is not looked at. One that plays goes on until it is quiet. It goes out as the space does it is opened from, with its cookies.
 */
import { onWindow } from "resource://moon/window.sys.mjs";
import { hushed, jar, spaceOf } from "resource://moon/spaces.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";
import { mark } from "resource://moon/places.sys.mjs";

const PREF = "moon.panels", LET_GO = 3 * 60 * 1000;
const PHONE = "Mozilla/5.0 (Android 15; Mobile; rv:153.0) Gecko/153.0 Firefox/153.0";

export const list = () => {
  try {
    const v = JSON.parse(Services.prefs.getStringPref(PREF, "[]"));
    return Array.isArray(v) ? v.filter(u => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, 12) : [];
  } catch {
    return [];
  }
};
const save = l => Services.prefs.setStringPref(PREF, JSON.stringify(l));
export function add(url) {
  if (!/^https?:\/\//.test(url ?? "")) return false;
  const l = list();
  if (!l.includes(url)) save([...l, url]);
  return true;
}
export function remove(url) {
  save(list().filter(u => u !== url));
}

function row(w) {
  const doc = w.document, l = list();
  let r = doc.getElementById("moon-panels");
  if (!r) {
    r = doc.createElement("div");
    r.id = "moon-panels";
    r.slot = "tabstrip";
    r.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.url) toggle(w, b.dataset.url);
      else if (hushed(+(w.gBrowser.selectedTab.getAttribute("usercontextid") ?? 0))) return;
      else if (add(w.gBrowser.currentURI.spec)) toggle(w, w.gBrowser.currentURI.spec);
    });
    r.addEventListener("contextmenu", e => {
      const b = e.target.closest("button[data-url]");
      if (!b) return;
      e.preventDefault();
      if (b.dataset.url === w.moon.panel?.url) close(w, true);
      remove(b.dataset.url);
    });
    w.moon.strip?.before(r);
  }
  r.replaceChildren(
    ...l.map(u => {
      const b = doc.createElement("button");
      b.dataset.url = u;
      b.title = new URL(u).host;
      b.toggleAttribute("open", w.moon.panel?.url === u && w.moon.panel.shown);
      const img = doc.createElement("img");
      img.src = mark(u) ?? "page-icon:" + u;
      img.addEventListener("error", () => img.replaceWith(Object.assign(doc.createElement("i"), { textContent: new URL(u).host.replace(/^www\./, "")[0]?.toUpperCase() ?? "?" })), { once: true });
      b.append(img);
      return b;
    }),
    Object.assign(doc.createElement("button"), { className: "moon-panel-add", title: t("panelAdd") }),
  );
  return r;
}

/** Shows the panel of `url`, or puts it away if it is the one shown. */
export function toggle(w, url) {
  const p = w.moon.panel;
  if (p?.url === url && p.shown) return close(w);
  return open(w, url);
}

export function open(w, url) {
  const doc = w.document;
  let p = w.moon.panel;
  const j = jar(spaceOf(w.moon.space));
  if (p && (p.url !== url || p.jar !== j)) close(w, true);
  p = w.moon.panel;
  if (!p) {
    const card = doc.createXULElement("vbox");
    card.id = "moon-panel";
    const b = doc.createXULElement("browser");
    for (const [k, v] of [["type", "content"], ["remote", "true"], ["maychangeremoteness", "true"], ["disableglobalhistory", "true"], ["messagemanagergroup", "browsers"], ["flex", "1"], ...(j ? [["usercontextid", String(j)]] : [])]) b.setAttribute(k, v);
    card.append(b);
    doc.getElementById("browser").append(card);
    try {
      b.browsingContext.customUserAgent = PHONE;
    } catch {}
    b.fixupAndLoadURIString(url, { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
    p = w.moon.panel = { url, jar: j, card, browser: b, shown: false, timer: 0, plays: false };
    const it = p;
    b.addEventListener("DOMAudioPlaybackStarted", () => (it.plays = true));
    b.addEventListener("DOMAudioPlaybackStopped", () => (it.plays = false));
  }
  w.clearTimeout(p.timer);
  p.shown = true;
  p.card.removeAttribute("hidden");
  doc.documentElement.setAttribute("moon-panel", "");
  row(w);
  return p.browser;
}

/** Puts the panel away; it is let go at once with `now`, or after a while. */
export function close(w, now = false) {
  const p = w.moon.panel;
  if (!p) return;
  p.shown = false;
  p.card.setAttribute("hidden", "true");
  w.document.documentElement.removeAttribute("moon-panel");
  w.clearTimeout(p.timer);
  const go = () => {
    // (music is not cut off for having been put away)
    if (p.plays && !p.shown && w.moon.panel === p && !now) return void (p.timer = w.setTimeout(go, LET_GO));
    p.card.remove();
    if (w.moon.panel === p) w.moon.panel = null;
  };
  if (now) go();
  else p.timer = w.setTimeout(go, LET_GO);
  row(w);
}

export function start() {
  onWindow(w => {
    row(w);
    const watch = () => row(w);
    Services.prefs.addObserver(PREF, watch);
    w.moon.onClose.push(() => Services.prefs.removeObserver(PREF, watch));
    w.addEventListener("keydown", e => {
      if (e.key === "Escape" && w.moon.panel?.shown) close(w);
    });
  });
}
