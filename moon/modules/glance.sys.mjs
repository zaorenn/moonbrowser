/**
 * A glance: a link held up over the page it came from, without leaving it. The engine's own split view holds the two pages, so a glance
 * costs no more than the tab it is; the stylesheet lifts the second pane off the first as a card. Escape (or a press on the dimmed page)
 * puts it down, ⤢ keeps it as a tab of its own and ◫ sets it beside the page.
 */
import { onWindow } from "resource://moon/window.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";
import { spaceOf } from "resource://moon/spaces.sys.mjs";

const SYS = () => Services.scriptSecurityManager.getSystemPrincipal();
const state = w => (w.moon.glance ??= { tab: null, from: null, onLoc: null });
export const glanced = tab => tab?.hasAttribute("moon-glance") || tab?.hasAttribute("moon-glancing");

function setUrl(w, url) {
  const el = w.document.getElementById("moon-glance-url");
  if (el) {
    el.textContent = url || "";
    el.setAttribute("tooltiptext", url || "");
  }
}

function updateSpace(w) {
  const el = w.document.getElementById("moon-glance-space");
  if (el) {
    const sp = spaceOf(w.moon?.space);
    el.textContent = sp?.name || t("space");
  }
}

function bar(w) {
  const doc = w.document;
  let b = doc.getElementById("moon-glance-bar");
  if (b) {
    updateSpace(w);
    return b;
  }
  b = doc.createXULElement("hbox");
  b.id = "moon-glance-bar";
  b.setAttribute("align", "center");

  const openBtn = doc.createXULElement("button");
  openBtn.className = "moon-glance-open";
  openBtn.setAttribute("label", `${t("glanceOpenSpace")} · Ctrl+O`);
  openBtn.setAttribute("tooltiptext", `${t("glanceKeep")} (Ctrl+O)`);
  openBtn.addEventListener("command", () => keep(w));
  openBtn.addEventListener("click", () => keep(w));

  const spaceBadge = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
  spaceBadge.id = "moon-glance-space";
  spaceBadge.className = "moon-glance-space";

  const urlEl = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
  urlEl.id = "moon-glance-url";
  urlEl.className = "moon-glance-url";

  const copyBtn = doc.createXULElement("toolbarbutton");
  copyBtn.className = "moon-glance-copy";
  copyBtn.setAttribute("tooltiptext", t("glanceCopy"));
  copyBtn.addEventListener("command", () => {
    const u = state(w).tab?.linkedBrowser?.currentURI?.spec || "";
    if (!u) return;
    try {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(u);
      copyBtn.setAttribute("tooltiptext", t("glanceCopied"));
      w.setTimeout(() => copyBtn.setAttribute("tooltiptext", t("glanceCopy")), 1500);
    } catch {}
  });

  const besideBtn = doc.createXULElement("toolbarbutton");
  besideBtn.className = "moon-glance-beside";
  besideBtn.setAttribute("tooltiptext", t("glanceBeside"));
  besideBtn.addEventListener("command", () => beside(w));

  const closeBtn = doc.createXULElement("toolbarbutton");
  closeBtn.className = "moon-glance-close";
  closeBtn.setAttribute("tooltiptext", t("glanceClose"));
  closeBtn.addEventListener("command", () => close(w));

  b.append(openBtn, spaceBadge, urlEl, copyBtn, besideBtn, closeBtn);
  const veil = doc.createXULElement("box");
  veil.id = "moon-glance-veil";
  veil.addEventListener("click", () => close(w));
  // (beside the panels, not among them: the panels' box draws only its panels)
  doc.getElementById("tabbrowser-tabbox").append(veil, b);
  updateSpace(w);
  return b;
}

export function glance(w, url, from) {
  const g = w.gBrowser, s = state(w);
  if (s.tab && !s.tab.closing) {
    // a link glanced from the glance itself takes its place
    s.tab.linkedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: SYS() });
    setUrl(w, url);
    updateSpace(w);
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
  setUrl(w, url);
  g.addTabSplitView([from, tab], {});
  g.selectedTab = tab;
  w.document.documentElement.setAttribute("moon-glance", "");
  const onLoc = {
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
    onLocationChange(_wp, _req, loc) {
      if (state(w).tab === tab) setUrl(w, loc?.spec || "");
    },
  };
  s.onLoc = onLoc;
  try {
    tab.linkedBrowser.addProgressListener(onLoc, Ci.nsIWebProgress.NOTIFY_LOCATION);
  } catch {}
  return tab;
}

function end(w) {
  const s = state(w);
  if (s.tab && s.onLoc) {
    try {
      s.tab.linkedBrowser?.removeProgressListener(s.onLoc);
    } catch {}
  }
  w.document.documentElement.removeAttribute("moon-glance");
  s.from?.removeAttribute("moon-glancing");
  s.tab?.removeAttribute("moon-glance");
  const r = { ...s };
  s.tab = s.from = s.onLoc = null;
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
    safeForUntrustedWebProcess: true, // (newer engines load nothing into the process of a page that does not say so)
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
      if (!state(w).tab) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyO") {
        e.preventDefault();
        e.stopPropagation();
        keep(w);
        return;
      }
      if (e.key === "Escape" && !e.defaultPrevented) close(w);
    }, true);
  });
}
