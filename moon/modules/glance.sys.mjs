/**
 * A glance: a link held up over the page it came from, without leaving it. The engine's own split view holds the two pages, so a glance
 * costs no more than the tab it is; the stylesheet lifts the second pane off the first as a card. Escape (or a press on the dimmed page)
 * puts it down, ⤢ keeps it as a tab of its own and ◫ sets it beside the page.
 */
import { onWindow } from "resource://moon/window.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

const SYS = () => Services.scriptSecurityManager.getSystemPrincipal();
const state = w => (w.moon.glance ??= { tab: null, from: null });
export const glanced = tab => tab?.hasAttribute("moon-glance") || tab?.hasAttribute("moon-glancing");

function bar(w) {
  const doc = w.document;
  let b = doc.getElementById("moon-glance-bar");
  if (b) return b;
  b = doc.createXULElement("hbox");
  b.id = "moon-glance-bar";
  for (const [id, label, f] of [["close", t("glanceClose"), () => close(w)], ["keep", t("glanceKeep"), () => keep(w)], ["beside", t("glanceBeside"), () => beside(w)]]) {
    const x = doc.createXULElement("toolbarbutton");
    x.className = "moon-glance-" + id;
    x.setAttribute("tooltiptext", label);
    x.addEventListener("command", f);
    b.append(x);
  }
  const veil = doc.createXULElement("box");
  veil.id = "moon-glance-veil";
  veil.addEventListener("click", () => close(w));
  // (beside the panels, not among them: the panels' box draws only its panels)
  doc.getElementById("tabbrowser-tabbox").append(veil, b);
  return b;
}

export function glance(w, url, from) {
  const g = w.gBrowser, s = state(w);
  if (s.tab && !s.tab.closing) {
    // a link glanced from the glance itself takes its place
    s.tab.linkedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: SYS() });
    return s.tab;
  }
  const tab = g.addTab(url, {
    triggeringPrincipal: SYS(),
    userContextId: from.userContextId || undefined,
    index: from._tPos + 1,
    ownerTab: from,
    skipAnimation: true,
  });
  tab.setAttribute("moon-glance", "");
  if (from.hasAttribute("moon-space")) tab.setAttribute("moon-space", from.getAttribute("moon-space"));
  from.setAttribute("moon-glancing", "");
  Object.assign(s, { tab, from });
  bar(w);
  g.addTabSplitView([from, tab], {});
  g.selectedTab = tab;
  w.document.documentElement.setAttribute("moon-glance", "");
  return tab;
}

function end(w) {
  const s = state(w);
  w.document.documentElement.removeAttribute("moon-glance");
  s.from?.removeAttribute("moon-glancing");
  s.tab?.removeAttribute("moon-glance");
  const r = { ...s };
  s.tab = s.from = null;
  return r;
}

const unsplit = (_w, tab) => tab.splitview?.unsplitTabs("moon");

/** Puts the glance down: the page it came from is as it was. */
export function close(w) {
  const { tab, from } = end(w);
  if (!tab) return;
  unsplit(w, tab);
  if (from && !from.closing) w.gBrowser.selectedTab = from;
  if (!tab.closing) w.gBrowser.removeTab(tab, { animate: false });
}
/** Keeps the glanced page as a tab of its own. */
export function keep(w) {
  const { tab } = end(w);
  if (!tab) return;
  unsplit(w, tab);
  w.gBrowser.selectedTab = tab;
}
/** Sets the glanced page beside the one it came from. */
export function beside(w) {
  const { tab } = end(w);
  if (tab) w.gBrowser.selectedTab = tab;
}

export function start() {
  ChromeUtils.registerWindowActor("MoonGlance", {
    parent: { esModuleURI: "resource://moon/glance-parent.sys.mjs" },
    child: { esModuleURI: "resource://moon/glance-child.sys.mjs", events: { click: { capture: true, mozSystemGroup: true }, keydown: {} } },
    matches: ["http://*/*", "https://*/*", "file:///*"],
    messageManagerGroups: ["browsers"],
  });
  onWindow(w => {
    const g = w.gBrowser;
    // the glance is put down when either page goes, or when another tab is chosen
    g.tabContainer.addEventListener("TabClose", e => {
      const s = state(w);
      if (s.tab && (e.target === s.tab || e.target === s.from)) {
        const { tab } = end(w);
        if (e.target !== tab && tab && !tab.closing) g.removeTab(tab, { animate: false });
      }
    });
    g.tabContainer.addEventListener("TabSelect", () => {
      const s = state(w);
      if (s.tab && g.selectedTab !== s.tab && g.selectedTab !== s.from) close(w);
    });
    w.addEventListener("keydown", e => {
      if (e.key === "Escape" && state(w).tab && !e.defaultPrevented) close(w);
    });
  });
}
