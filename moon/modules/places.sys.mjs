/**
 * Quick places, ready on the first start: WhatsApp and Instagram as stones at the top of the list (kept in every space), and the AI chats
 * as web panels at the side. None of them loads, or costs anything, until it is opened.
 */
import { onWindow } from "resource://moon/window.sys.mjs";
import { add as panel } from "resource://moon/panels.sys.mjs";

const SEEDED = "moon.places.seeded";
export const ESSENTIALS = [
  ["https://web.whatsapp.com/", "WhatsApp"],
  ["https://www.instagram.com/", "Instagram"],
];
/** Our own marks for the quick places (a letter on the site's colour; no one's logo): shown until a site gives its own icon. */
const MARKS = { "web.whatsapp.com": ["W", "#25D366"], "www.instagram.com": ["I", "#E1306C"], "chatgpt.com": ["C", "#10A37F"], "claude.ai": ["C", "#D97757"], "gemini.google.com": ["G", "#4285F4"] };
export function mark(url) {
  let host;
  try {
    host = new URL(url).host;
  } catch {
    return null;
  }
  const m = MARKS[host];
  if (!m) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="${m[1]}"/><text x="8" y="11.6" text-anchor="middle" font-family="Segoe UI,system-ui,sans-serif" font-weight="700" font-size="10" fill="#fff">${m[0]}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
export const PANELS = ["https://chatgpt.com/", "https://claude.ai/", "https://gemini.google.com/"];

/** Lays the quick places in `w`, once for a profile. */
export function seed(w) {
  if (Services.prefs.getBoolPref(SEEDED, false)) return false;
  Services.prefs.setBoolPref(SEEDED, true);
  const g = w.gBrowser, have = new Set(g.tabs.filter(t => t.pinned).map(t => t.linkedBrowser?.currentURI?.spec));
  const by = Services.scriptSecurityManager.getSystemPrincipal();
  let at = 0;
  for (const [url, title] of ESSENTIALS) {
    if (have.has(url)) continue;
    const tab = g.addTab(url, { createLazyBrowser: true, lazyTabTitle: title, triggeringPrincipal: by, userContextId: 0, inBackground: true, skipAnimation: true });
    g.pinTab(tab);
    const m = mark(url);
    if (m) g.setIcon(tab, m, by);
    g.moveTabTo(tab, { tabIndex: at++ });
  }
  for (const u of PANELS) panel(u);
  return true;
}

export function start() {
  onWindow(w => {
    // after the session is back, so a restored list is not doubled
    const go = () => seed(w);
    if (w.gBrowser && Services.prefs.getIntPref("browser.startup.page", 1) !== 3) w.setTimeout(go, 0);
    else w.addEventListener("SSWindowRestored", go, { once: true }), w.setTimeout(go, 4000);
  });
}
