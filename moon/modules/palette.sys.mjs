/**
 * The palette: a new tab is asked for, not opened. Ctrl+T, the new-tab buttons and a double click on the tab strip bring the address bar
 * into the middle of the window, over the page softened behind glass. What is typed searches the open tabs, history, bookmarks and
 * the engine at once (the address bar's own results, so nothing is searched twice); an open tab is switched to, anything else opens in
 * a new tab, and Escape or a click beside it leaves everything as it was: no empty tab is left behind.
 *
 * Also here, the window's corners: the moon at the top left is the menu (the engine's own menu button, moved and dressed, so its
 * badges and keys still work), and Ctrl+Shift+N opens a private window, as in other browsers.
 */
import { onWindow } from "resource://moon/window.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";
import { el } from "resource://moon/dom.sys.mjs";
import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const ON = "moon.palette";

/* ── Tek pano geçmişi: the links copied lately anywhere (the launcher's clipboard history), offered when the palette opens empty ── */
let asker = null, asked = 0;
const waiting = new Map();
/** One line asked of another FoolMoon app over its pipe, off the main thread; null when nobody answered in time. */
export function askFamily(pipe, line, patience = 800) {
  if (!asker) {
    asker = new ChromeWorker("resource://moon/ask.worker.js");
    asker.onmessage = ({ data }) => { waiting.get(data.id)?.(data.answer); waiting.delete(data.id); };
  }
  const id = ++asked;
  return new Promise(done => {
    const late = setTimeout(() => { waiting.delete(id); done(null); }, patience);
    waiting.set(id, a => { clearTimeout(late); done(a); });
    asker.postMessage({ id, pipe, line });
  });
}
const CLIPS = () => Services.env.get("FOOLMOON_CLIPS_PIPE") || "\\\\.\\pipe\\FoolMoon.Launcher.Clips";
/** The links in an answer from the clipboard history, as addresses to open. Pure. */
export function linksOf(answer) {
  let list = [];
  try { list = JSON.parse(answer ?? "[]"); } catch {}
  return (Array.isArray(list) ? list : []).map(c => String(c?.text ?? "").trim()).filter(s => s && !/\s/.test(s))
    .map(s => (/^www\./i.test(s) ? "https://" + s : s)).filter(s => /^https?:\/\//i.test(s)).slice(0, 4);
}
export async function copiedLinks() {
  return linksOf(await askFamily(CLIPS(), "recent link 4"));
}

function clipsOf(w) {
  const doc = w.document, view = w.gURLBar?.view?.panel;
  if (!view) return null;
  let s = doc.getElementById("moon-clips");
  if (!s) {
    s = el(doc, "div", { id: "moon-clips", hidden: true });
    view.prepend(s);
  }
  return s;
}

async function offerCopied(w) {
  const s = clipsOf(w);
  if (!s) return;
  s.hidden = true;
  const links = await copiedLinks();
  if (!isOpen(w) || w.gURLBar.value || !links.length) return;
  const doc = w.document;
  s.replaceChildren(el(doc, "span", { class: "moon-clips-say" }, t("copiedLinks")), ...links.map(url => {
    const b = el(doc, "button", { class: "moon-clip", title: url }, url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""));
    b.addEventListener("mousedown", e => e.preventDefault());
    b.addEventListener("click", () => {
      close(w);
      w.openTrustedLinkIn(url, w.gBrowser.selectedTab.isEmpty ? "current" : "tab");
    });
    return b;
  }));
  s.hidden = false;
}
const on = () => Services.prefs.getBoolPref(ON, true);

/** Opens the palette in window `w`, with `text` already typed. */
export function open(w, text = "") {
  const u = w.gURLBar, root = w.document.documentElement;
  if (!u || w.document.documentElement.hasAttribute("customizing")) return;
  root.setAttribute("moon-palette", "");
  u.setAttribute("placeholder", t("paletteAsk"));
  // (in newer engines the address bar stays in its toolbar, under the page: it is lifted over it for as long as the palette is open)
  if (!u.hasAttribute("popover")) {
    u.setAttribute("popover", "manual");
    u.setAttribute("moon-lifted", "");
    u.showPopover();
  }
  u.focus();
  u.value = text;
  u.select();
  u.startQuery({ allowAutofill: !!text, searchString: text, event: new w.CustomEvent("moon-palette") });
  if (!text) offerCopied(w);
}

/** Puts the palette away; the address bar shows the page's address again. */
export function close(w, revert = true) {
  const u = w.gURLBar, root = w.document.documentElement;
  if (!root.hasAttribute("moon-palette")) return;
  root.removeAttribute("moon-palette");
  u.removeAttribute("placeholder");
  if (u.hasAttribute("moon-lifted")) {
    u.view.close();
    u.hidePopover();
    u.removeAttribute("popover");
    u.removeAttribute("moon-lifted");
  }
  const s = w.document.getElementById("moon-clips");
  if (s) s.hidden = true;
  if (revert) {
    u.view.close();
    u.handleRevert();
    if (w.document.activeElement === u.inputField) w.gBrowser.selectedBrowser.focus();
  }
}
export const isOpen = w => w.document.documentElement.hasAttribute("moon-palette");

function dress(w) {
  const doc = w.document, u = w.gURLBar;

  /* every way of asking for a new tab comes here, unless it brings an address of its own */
  const openTab = w.BrowserCommands.openTab;
  w.BrowserCommands.openTab = function (o = {}) {
    if (!on() || o.url || o.event?.button === 1) return openTab.call(this, o);
    return open(w);
  };

  /* what is picked from the palette opens in a new tab (the address bar would otherwise replace this page) */
  // (asked of the address bar itself, or in newer engines of its controller)
  const [asked, name] = u._whereToOpen ? [u, "_whereToOpen"] : [u.controller, "whereToOpen"], where = asked[name];
  asked[name] = function (e) {
    const to = where.call(this, e);
    return isOpen(w) && to === "current" && !w.gBrowser.selectedTab.isEmpty ? "tab" : to;
  };

  /* away: Escape, a click beside it, or once something is picked */
  // (after the turn: a result picked with the mouse is opened first)
  u.inputField.addEventListener("blur", () => w.setTimeout(() => w.document.activeElement !== u.inputField && close(w), 0));
  w.addEventListener("keydown", e => {
    if (e.key === "Escape" && isOpen(w)) {
      e.preventDefault();
      e.stopPropagation();
      close(w);
    }
  }, true);
  u.addEventListener("click", e => {
    // the softened page behind it is part of the address bar's popover (its backdrop): a click there lands here
    if (isOpen(w) && e.target === u) close(w);
  });
  w.gBrowser.tabContainer.addEventListener("TabSelect", () => close(w, false));
  // typed: the address bar's own results take the place of the copied links
  u.inputField.addEventListener("input", () => { const s = doc.getElementById("moon-clips"); if (s) s.hidden = s.hidden || !!u.value; });

  /* Ctrl+Shift+N: a private window (the engine's Ctrl+Shift+P stays too; a closed window comes back from the history menu) */
  w.addEventListener("keydown", e => {
    if (e.code !== "KeyN" || !e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey) || e.defaultPrevented) return;
    e.preventDefault();
    e.stopPropagation();
    w.OpenBrowserWindow({ private: true });
  }, true);

  /* the moon at the top left is the menu */
  const menu = doc.getElementById("PanelUI-button"), bar = doc.getElementById("nav-bar");
  if (menu && bar) {
    bar.prepend(menu);
    doc.getElementById("PanelUI-menu-button")?.setAttribute("tooltiptext", t("menu"));
    doc.getElementById("appMenu-popup")?.setAttribute("position", "bottomleft topleft");
    doc.documentElement.setAttribute("moon-logo", "");
  }
}

export function start() {
  onWindow(dress);
}
