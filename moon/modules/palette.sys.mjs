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

const ON = "moon.palette";
const on = () => Services.prefs.getBoolPref(ON, true);

/** Opens the palette in window `w`, with `text` already typed. */
export function open(w, text = "") {
  const u = w.gURLBar, root = w.document.documentElement;
  if (!u || w.document.documentElement.hasAttribute("customizing")) return;
  root.setAttribute("moon-palette", "");
  u.setAttribute("placeholder", t("paletteAsk"));
  u.focus();
  u.value = text;
  u.select();
  u.startQuery({ allowAutofill: !!text, searchString: text, event: new w.CustomEvent("moon-palette") });
}

/** Puts the palette away; the address bar shows the page's address again. */
export function close(w, revert = true) {
  const u = w.gURLBar, root = w.document.documentElement;
  if (!root.hasAttribute("moon-palette")) return;
  root.removeAttribute("moon-palette");
  u.removeAttribute("placeholder");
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
  const where = u._whereToOpen;
  u._whereToOpen = function (e) {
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
