/**
 * What the browser is made of. The same choice as in the rest of FoolMoon, read from the shared theme.json and followed live, or one of
 * the browser's own; either way worked out by the same code (material.sys.mjs), so that the words on it can be read whatever was picked.
 */
import { cssVars, grainUrl, resolve } from "resource://moon/material.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, { LightweightThemeManager: "resource://gre/modules/LightweightThemeManager.sys.mjs" });

const ID = "moon@foolmoon.app";
/** Documents that wear the look, kept as long as they live, each with the stone of its space. */
const worn = new Map();
const heard = new Set();
let shared = null, now = null, sheet = null;

export function sharedDir() {
  const own = Services.env.get("FOOLMOON_SHARED");
  if (own) return own;
  const d = Services.dirsvc.get("AppData", Ci.nsIFile);
  d.append("FoolMoon");
  d.append("shared");
  return d.path;
}

function readShared() {
  try {
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(sharedDir());
    f.append("theme.json");
    if (!f.exists() || f.fileSize > 262144) return null;
    const v = JSON.parse(Cu.readUTF8File(f).replace(/^\ufeff/, ""));
    return v && typeof v.choice === "object" ? v : null;
  } catch {
    return null; // (half written: the next change is heard too)
  }
}

export const hasShared = () => !!shared;
export const follows = () => Services.prefs.getBoolPref("moon.follow", true) && !!shared;
export function own() {
  try {
    const v = JSON.parse(Services.prefs.getStringPref("moon.look", ""));
    if (v && typeof v === "object") return v;
  } catch {}
  return { base: "blood", material: "moonstone" };
}
export const choice = () => (follows() ? shared.choice : own());
export const look = () => (now ??= resolve(choice()));
export function setOwn(c) {
  Services.prefs.setStringPref("moon.look", JSON.stringify(c));
}

const tints = new Map();
const tinted = stone => tints.get(stone) ?? (tints.set(stone, resolve({ ...choice(), accent: stone })), tints.get(stone));

/** Puts the look on a document and keeps it there. */
export function dress(doc, stone = worn.get(doc) ?? "") {
  const x = stone ? tinted(stone) : look(), root = doc.documentElement;
  for (const [k, v] of Object.entries(cssVars(x))) root.style.setProperty("--moon" + k.slice(1), v);
  root.setAttribute("moon-material", x.material);
  root.toggleAttribute("moon-light", x.tokens.light);
  root.toggleAttribute("moon-clear", x.finish.clear > 0.02);
  root.style.colorScheme = x.tokens.light ? "light" : "dark";
  if (!worn.has(doc)) doc.defaultView.addEventListener("unload", () => worn.delete(doc), { once: true });
  worn.set(doc, stone);
}
export function onChange(f) {
  heard.add(f);
  return () => heard.delete(f);
}

/** The engine's own way to colour a window: what its menus, panels, fields and side pages are painted with. */
function theme(x) {
  const c = x.tokens;
  return lazy.LightweightThemeManager.themeDataFrom(
    {
      colors: {
        frame: c.canvas, frame_inactive: c.canvas, tab_background_text: c.ink1, toolbar: c.canvas, toolbar_text: c.ink1, icons: c.ink2, icons_attention: c.accentInk,
        tab_text: c.ink1, tab_selected: c.raise, tab_line: c.accent, tab_loading: c.accentInk,
        toolbar_field: c.sunk, toolbar_field_text: c.ink1, toolbar_field_border: "transparent", toolbar_field_focus: c.float, toolbar_field_text_focus: c.ink1,
        toolbar_field_border_focus: c.edge, toolbar_field_highlight: c.accent, toolbar_field_highlight_text: c.onAccent,
        toolbar_top_separator: "transparent", toolbar_bottom_separator: "transparent", toolbar_vertical_separator: c.line,
        button_background_hover: c.line, button_background_active: c.edge,
        popup: c.float, popup_text: c.ink1, popup_border: c.edge, popup_highlight: c.accentSoft, popup_highlight_text: c.ink1,
        sidebar: c.canvas, sidebar_text: c.ink1, sidebar_border: c.line, sidebar_highlight: c.accentSoft, sidebar_highlight_text: c.ink1,
        ntp_background: c.canvas, ntp_card_background: c.raise, ntp_text: c.ink1,
      },
      properties: { color_scheme: c.light ? "light" : "dark", content_color_scheme: "system" },
    },
    null, null, Services.io.newURI("resource://moon/"), ID, "1", null
  );
}

/** The engine's own pages (settings, add-ons, sign-ins…) are cut from the same stone. */
function pages(x) {
  const c = x.tokens, v = cssVars(x);
  const css = `@-moz-document url-prefix("about:preferences"),url-prefix("about:addons"),url-prefix("about:logins"),url-prefix("about:config"),url-prefix("about:profiles"),url-prefix("about:support"),url-prefix("about:processes"),url-prefix("about:downloads"),url-prefix("about:protections"),url-prefix("about:neterror"),url-prefix("about:certerror"),url-prefix("about:privatebrowsing"),url-prefix("about:firefoxview"),url-prefix("about:policies"){
:root{color-scheme:${c.light ? "light" : "dark"}!important;--background-color-canvas:${c.canvas}!important;--in-content-page-background:${c.canvas}!important;--background-color-box:${c.raise}!important;--in-content-box-background:${c.raise}!important;--card-background-color:${c.raise}!important;--text-color:${c.ink1}!important;--in-content-page-color:${c.ink1}!important;--text-color-deemphasized:${c.ink2}!important;--color-accent-primary:${c.accent}!important;--color-accent-primary-hover:${c.accentInk}!important;--color-accent-primary-active:${c.accentInk}!important;--in-content-primary-button-background:${c.accent}!important;--in-content-primary-button-text-color:${c.onAccent}!important;--button-text-color-primary:${c.onAccent}!important;--link-color:${c.accentInk}!important;--focus-outline-color:${c.accentInk}!important;--border-color:${c.line}!important;--border-color-deemphasized:${c.line}!important;--card-border-color:${c.line}!important;--border-color-interactive:${c.edge}!important;--button-background-color:${c.raise}!important;--in-content-button-background:${c.raise}!important;--button-border-radius:${v["--r2"]}!important;--border-radius-medium:${v["--r3"]}!important;--box-shadow-card:${x.relief.raise2}!important;--card-box-shadow:${x.relief.raise2}!important}
html,body{background-color:${c.canvas}!important}
input:is([type=text],[type=search],[type=password],[type=number],[type=url],:not([type])),textarea,search-textbox,moz-input-search::part(input){background-color:${c.sunk}!important;border-color:transparent!important;box-shadow:${x.relief.sink1}!important}
}`;
  const s = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
  const uri = Services.io.newURI("data:text/css;charset=utf-8," + encodeURIComponent(css));
  if (sheet?.equals(uri)) return;
  s.loadAndRegisterSheet(uri, s.USER_SHEET);
  if (sheet && s.sheetRegistered(sheet, s.USER_SHEET)) s.unregisterSheet(sheet, s.USER_SHEET);
  sheet = uri;
}

let busy = false;
function themed() {
  // a theme the user took from the add-ons site is the user's; ours steps back for it
  const other = Services.prefs.getStringPref("extensions.activeThemeID", "");
  return !other || other === "default-theme@mozilla.org";
}
function tint() {
  if (!themed()) return;
  busy = true;
  const data = theme(look());
  lazy.LightweightThemeManager.fallbackThemeData = data;
  Services.obs.notifyObservers({ wrappedJSObject: data }, "lightweight-theme-styling-update");
  busy = false;
}

function apply() {
  now = resolve(choice());
  tints.clear();
  const clear = now.finish.clear > 0.02, def = Services.prefs.getDefaultBranch("");
  def.setBoolPref("widget.windows.mica", clear);
  def.setIntPref("widget.windows.mica.toplevel-backdrop", clear ? 3 : 0);
  // the rest of the PC may ask for less movement; FoolMoon's own switch counts as well
  const calm = shared && (shared.motion === "off" || shared.motion === "reduced");
  if (calm) def.setIntPref("ui.prefersReducedMotion", 1); else def.deleteBranch("ui.prefersReducedMotion");
  tint();
  pages(now);
  for (const d of worn.keys()) dress(d);
  for (const f of heard) f(now);
}

/** Said by the bridge: theme.json was written. */
export function reread() {
  const v = readShared();
  if (JSON.stringify([v?.choice, v?.motion]) === JSON.stringify([shared?.choice, shared?.motion])) return;
  shared = v;
  apply();
}

export function start() {
  shared = readShared();
  apply();
  for (const p of ["moon.look", "moon.follow"]) Services.prefs.addObserver(p, apply);
  // the engine's own plain theme says so once it is up, and would take the colours away again
  Services.obs.addObserver(s => {
    if (!busy && s?.wrappedJSObject?.theme?.id !== ID) Services.tm.dispatchToMainThread(tint);
  }, "lightweight-theme-styling-update");
}
export { grainUrl };
