/** Puts MoonBrowser's clothes on every browser window, before its first picture is drawn. */
import { dress, onChange } from "resource://moon/look.sys.mjs";

const WINDOW = "chrome://browser/content/browser.xhtml", sheets = {};
const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
const ready = [];
/** Called with each browser window once it can be used. */
export const onWindow = f => {
  ready.push(f);
  for (const w of Services.wm.getEnumerator("navigator:browser")) if (w.gBrowserInit?.delayedStartupFinished) f(w);
};
const opening = [];
/** Called with each browser window and what it is opened with (`window.arguments`), before the engine makes its first tab. */
export const onOpening = f => opening.push(f);
export const windows = () => [...Services.wm.getEnumerator("navigator:browser")].filter(w => !w.closed && w.moon);

const sheet = name => (sheets[name] ??= sss.preloadSheet(Services.io.newURI(`chrome://moon/content/${name}.css`), sss.AUTHOR_SHEET));

function early(doc) {
  const w = doc.defaultView;
  for (const f of opening) {
    try {
      if (w.arguments) f(w, w.arguments);
    } catch (e) {
      console.error("moon: opening", e);
    }
  }
  w.windowUtils.addSheet(sheet("window"), w.windowUtils.AUTHOR_SHEET);
  dress(doc);
  measure(w);
}
export function measure(w) {
  const p = Services.prefs, s = w.document.documentElement.style;
  s.setProperty("--moon-bar", Math.min(1600, Math.max(320, p.getIntPref("moon.bar.width", 760))) + "px");
  s.setProperty("--moon-gap", Math.min(24, Math.max(0, p.getIntPref("moon.gap", 8))) + "px");
}

export function start() {
  Services.obs.addObserver(doc => {
    if (doc.documentURI === WINDOW && doc.defaultView) early(doc);
  }, "document-element-inserted");
  Services.obs.addObserver(w => {
    w.moon = { onClose: [] };
    w.addEventListener("unload", () => w.moon.onClose.forEach(f => f()), { once: true });
    for (const f of ready) {
      try {
        f(w);
      } catch (e) {
        console.error("moon: window", e);
      }
    }
  }, "browser-delayed-startup-finished");
  for (const p of ["moon.bar.width", "moon.gap"]) Services.prefs.addObserver(p, () => windows().forEach(measure));
  onChange(() => windows().forEach(measure));
}
