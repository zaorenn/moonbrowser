/**
 * Sites that are at home in one space: a page of theirs opens there, whichever space asked for it (the school's site in "School",
 * with that space's cookies). Kept in this profile only: which sites one uses is no business of the shared folder. A page is sent
 * on before anything of it is asked for, so the space it was opened from never meets it.
 */
import { onWindow } from "resource://moon/window.sys.mjs";
import { go, isVpn, ofJar, onSpaces, openIn, spaces } from "resource://moon/spaces.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

const PREF = "moon.homes";
let homes = null;

const bare = h => String(h ?? "").toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
/** The space `host` is at home in: that of the longest name it is, or is under. Pure. */
export function homeOf(host, list) {
  for (let h = bare(host); h; h = h.includes(".") ? h.slice(h.indexOf(".") + 1) : "") if (Object.hasOwn(list, h)) return list[h];
  return undefined;
}
function read() {
  try {
    const v = JSON.parse(Services.prefs.getStringPref(PREF, "{}"));
    return Object.fromEntries(Object.entries(v).filter(([h, id]) => h && typeof id === "string"));
  } catch {
    return {};
  }
}
const all = () => (homes ??= read());
/** The sites at home in space `id`. */
export const sitesOf = id => Object.keys(all()).filter(h => all()[h] === id).sort();
/** Gives a site a home, or (no `id`) lets it open anywhere again. */
export function settle(host, id) {
  const h = bare(host), l = { ...all() };
  if (!h) return;
  if (id) l[h] = id;
  else for (let x = h; x; x = x.includes(".") ? x.slice(x.indexOf(".") + 1) : "") delete l[x];
  homes = l;
  Services.prefs.setStringPref(PREF, JSON.stringify(l));
}

const hostOf = b => {
  const u = b?.currentURI;
  return u && (u.schemeIs("http") || u.schemeIs("https")) ? bare(u.host) : "";
};
function send(b, uri, id, by) {
  const w = b?.ownerDocument?.defaultView, tab = w?.gBrowser?.getTabForBrowser(b);
  if (!tab || tab.closing) return;
  const seen = tab.selected, empty = !hostOf(b) && !b.canGoBack;
  const to = openIn(w, id, uri.spec, { triggeringPrincipal: by, inBackground: true });
  if (seen) {
    w.moon.last.set(id, to);
    go(w, id);
    w.gBrowser.selectedTab = to;
  }
  if (empty) w.gBrowser.removeTab(tab);
}
const watch = {
  observe(subject) {
    if (!Object.keys(all()).length) return;
    const ch = subject.QueryInterface(Ci.nsIHttpChannel), info = ch.loadInfo;
    if (info?.externalContentPolicyType !== Ci.nsIContentPolicy.TYPE_DOCUMENT || ch.requestMethod !== "GET") return;
    const id = homeOf(ch.URI.host, all());
    if (!id || !spaces().list.some(s => s.id === id)) return;
    const b = info.browsingContext?.top?.embedderElement, w = b?.ownerDocument?.defaultView, tab = w?.gBrowser?.getTabForBrowser?.(b);
    // (a pinned tab belongs to every space, a private window to none)
    if (!tab || !w.moon?.last || tab.pinned || w.PrivateBrowsingUtils.isWindowPrivate(w) || tab.getAttribute("moon-space") === id) return;
    // (a page opened through Tor or the VPN stays there: one of its links must not lead out directly)
    const j = info.originAttributes?.userContextId ?? 0;
    if (isVpn(j) || ofJar(j)?.way) return;
    ch.cancel(Cr.NS_BINDING_ABORTED);
    const uri = ch.URI, by = info.triggeringPrincipal;
    Services.tm.dispatchToMainThread(() => send(b, uri, id, by));
  },
};

/** In a tab's menu: "This site opens in" → anywhere, or one of the spaces. */
function menu(w) {
  const doc = w.document, m = doc.createXULElement("menu"), p = doc.createXULElement("menupopup"), tabs = doc.getElementById("tabContextMenu");
  m.id = "moon-home-of";
  m.append(p);
  p.addEventListener("popupshowing", () => {
    const tab = w.TabContextMenu.contextTab, host = hostOf(tab.linkedBrowser), now = homeOf(host, all());
    p.replaceChildren(...[{ id: "", name: t("anywhere") }, ...spaces().list].map(s => {
      const i = doc.createXULElement("menuitem");
      i.setAttribute("label", s.name);
      i.setAttribute("type", "radio");
      if ((now ?? "") === s.id) i.setAttribute("checked", "true");
      i.addEventListener("command", () => {
        settle(host, s.id);
        if (s.id && !tab.pinned && tab.getAttribute("moon-space") !== s.id) send(tab.linkedBrowser, tab.linkedBrowser.currentURI, s.id, tab.linkedBrowser.contentPrincipal);
      });
      return i;
    }));
  });
  tabs.insertBefore(m, doc.getElementById("moon-move")?.nextSibling ?? null);
  tabs.addEventListener("popupshowing", e => {
    if (e.target !== tabs) return;
    const host = hostOf(w.TabContextMenu.contextTab?.linkedBrowser);
    m.hidden = !host || spaces().list.length < 2 || w.PrivateBrowsingUtils.isWindowPrivate(w);
    m.setAttribute("label", t("homeOf", host));
  });
}

export function start() {
  Services.obs.addObserver(watch, "http-on-opening-request");
  Services.prefs.addObserver(PREF, () => (homes = null));
  // a space that is gone keeps no sites
  onSpaces(s => {
    const gone = Object.entries(all()).filter(([, id]) => !s.list.some(x => x.id === id));
    if (gone.length) {
      for (const [h] of gone) delete homes[h];
      Services.prefs.setStringPref(PREF, JSON.stringify(homes));
    }
  });
  onWindow(w => w.moon.strip && menu(w));
}
