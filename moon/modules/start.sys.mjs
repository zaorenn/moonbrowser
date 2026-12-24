/** MoonBrowser's own pages: where a new tab begins, and its settings. Both run beside the window, so neither costs a process. */
import { onWindow } from "resource://moon/window.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

export const START = "chrome://moon/content/start.html", SETTINGS = "chrome://moon/content/settings.html";

export function openSettings(w, part = "") {
  const url = SETTINGS + (part ? "#" + part : "");
  for (const x of w.gBrowser.tabs) {
    if (x.linkedBrowser.currentURI.specIgnoringRef !== SETTINGS) continue;
    w.gBrowser.selectedTab = x;
    if (part) x.linkedBrowser.contentDocument?.getElementById(part)?.scrollIntoView();
    return;
  }
  w.openTrustedLinkIn(url, "tab");
}
export function start() {
  const { AboutNewTab } = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs");
  AboutNewTab.newTabURL = START;
  Services.prefs.getDefaultBranch("").setStringPref("browser.startup.homepage", START);
  onWindow(w => {
    for (const u of [START, SETTINGS]) if (!w.gInitialPages.includes(u)) w.gInitialPages.push(u);
    const doc = w.document, menu = doc.getElementById("appMenu-viewCache")?.content ?? doc, at = doc.getElementById("appMenu-settings-button") ?? menu.querySelector("#appMenu-settings-button");
    if (at) {
      const b = doc.createXULElement("toolbarbutton");
      b.id = "appMenu-moon-settings";
      b.className = "subviewbutton";
      b.setAttribute("label", t("settings"));
      b.addEventListener("command", () => openSettings(w));
      at.before(b);
    }
  });
}
