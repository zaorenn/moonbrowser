/**
 * Akıllı Odak: while a working focus session runs in the launcher, the distracting sites it names (the shared system.json:
 * `focus`, `focusMode` "work", `focusBlock`) wait: a page of one is not loaded, and the tab says so in a quiet bar with a way to
 * open it anyway for ten minutes. Read again whenever the shared folder changes (the bridge hears it); nothing runs otherwise
 * but a look at each page's address as it starts.
 */
import { sharedDir } from "resource://moon/look.sys.mjs";
import { on } from "resource://moon/bridge.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

const ANYWAY = 10 * 60 * 1000;
let block = [];
const allowed = new Map();

/** Whether a page of `host` waits: one of `list` or under one, and not let through meanwhile. Pure. */
export function waits(host, list, until = 0, now = Date.now()) {
  if (!list.length || until > now) return false;
  const h = String(host ?? "").toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  return list.some(b => {
    b = String(b).trim().toLowerCase().replace(/^www\./, "");
    return b && (h === b || h.endsWith("." + b));
  });
}

/** The sites that wait now, from the shared file (none unless a working session runs). */
export async function readFocus() {
  try {
    const s = JSON.parse((await IOUtils.readUTF8(PathUtils.join(sharedDir(), "system.json"))).replace(/^\uFEFF/, ""));
    block = s.focus === true && (s.focusMode ?? "work") === "work" && Array.isArray(s.focusBlock) ? s.focusBlock.map(String) : [];
  } catch {
    block = [];
  }
  return block;
}

function tell(browser, uri) {
  if (!browser) console.warn("moon: focus: no tab for", uri.spec);
  const w = browser?.ownerGlobal ?? browser?.ownerDocument?.defaultView;
  const box = w?.gBrowser?.getNotificationBox?.(browser);
  if (!box) return;
  box.getNotificationWithValue("moon-focus")?.close();
  const host = uri.host.replace(/^www\./, "");
  box.appendNotification("moon-focus", { label: t("focusWait", host), priority: box.PRIORITY_INFO_MEDIUM }, [{
    label: t("focusAnyway"),
    callback: () => {
      allowed.set(host, Date.now() + ANYWAY);
      browser.loadURI(uri, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    },
  }]);
}

/** The tab whose page is browsing context `id`, in any window. */
function tabOf(id) {
  for (const w of Services.wm.getEnumerator("navigator:browser")) {
    const b = w.gBrowser?.browsers.find(b => b.browsingContext?.id === id || b.browserId === id);
    if (b) return b;
  }
  return null;
}

const watch = {
  observe(subject) {
    if (!block.length) return;
    const ch = subject.QueryInterface(Ci.nsIHttpChannel), info = ch.loadInfo;
    if (!info || info.externalContentPolicyType !== Ci.nsIContentPolicy.TYPE_DOCUMENT) return;
    const host = ch.URI.host, key = host.replace(/^www\./, "");
    if (!waits(host, block, allowed.get(key) ?? 0)) return;
    ch.cancel(Cr.NS_BINDING_ABORTED);
    const top = info.browsingContext?.top, id = top?.id ?? info.browsingContextID;
    const uri = ch.URI;
    Services.tm.dispatchToMainThread(() => tell(top?.embedderElement ?? tabOf(id), uri));
  },
};

export function start() {
  readFocus();
  on("shared", readFocus);
  Services.obs.addObserver(watch, "http-on-opening-request");
}
