/**
 * What is done in a space that goes out another way (Tor, a proxy, a tab with the VPN on), or that forgets, is written down nowhere.
 * spaces.sys.mjs keeps its pages out of the history; here are the other places the engine writes to: what was typed into forms and the
 * address bar, the signs of sites, and, for a space that forgets, the list of closed tabs and the session it brings back at the next start.
 */
import { hushed, jarOf, ofJar } from "resource://moon/spaces.sys.mjs";
import { parts } from "resource://moon/parts.sys.mjs";
import { windows } from "resource://moon/window.sys.mjs";

const lazy = parts(["SessionStore"]);

/** Whether a tab, as the session keeps it, is one of a space that forgets. */
const night = tab => !!ofJar(+(tab?.userContextId ?? 0))?.night;

/** The session without the tabs of spaces that forget: what is written to the disk. Pure but for `gone`. */
export function without(state, gone = night, jars = j => !!ofJar(j)?.night) {
  const closed = l => l?.filter(c => !gone(c.state ?? c));
  const win = w => {
    const at = w.tabs?.[(w.selected ?? 1) - 1], tabs = (w.tabs ?? []).filter(x => !gone(x));
    const out = { ...w, tabs, selected: Math.max(1, tabs.indexOf(at) + 1) };
    if (w._closedTabs) out._closedTabs = closed(w._closedTabs);
    if (w.closedGroups) out.closedGroups = w.closedGroups.map(g => ({ ...g, tabs: closed(g.tabs) })).filter(g => g.tabs.length);
    return out;
  };
  const groups = l => l?.map(g => ({ ...g, tabs: closed(g.tabs) })).filter(g => g.tabs?.length);
  const out = { ...state };
  // (a window that held nothing else has nothing to bring back)
  if (state.windows) out.windows = state.windows.map(win).filter((w, i) => w.tabs.length || !state.windows[i].tabs?.length);
  if (state._closedWindows) out._closedWindows = state._closedWindows.map(win).filter(w => w.tabs.length);
  if (state.savedGroups) out.savedGroups = groups(state.savedGroups);
  if (state.cookies) out.cookies = state.cookies.filter(c => !jars(+(c.originAttributes?.userContextId ?? 0)));
  if (state.selectedWindow) out.selectedWindow = Math.min(state.selectedWindow, Math.max(1, out.windows?.length ?? 1));
  return out;
}

/** The closed tabs one can bring back, without those. */
function sweep() {
  const S = lazy.SessionStore;
  for (const w of windows()) {
    const l = S.getClosedTabDataForWindow(w);
    for (let i = l.length - 1; i >= 0; i--) if (night(l[i].state)) S.forgetClosedTab(w, i);
  }
  const l = S.getClosedWindowData();
  for (let i = l.length - 1; i >= 0; i--) if (l[i].tabs?.length && l[i].tabs.every(night)) S.forgetClosedWindow(i);
}

/** Whether a download is from a page that may be written down; where it is from is not always said, see get.sys.mjs. */
async function sure(d) {
  const { jarsOf } = ChromeUtils.importESModule("resource://moon/get.sys.mjs"), jars = await jarsOf(d.source?.url);
  return !jars || ![...jars].some(hushed);
}
const jarOfActor = a => a.browsingContext?.top?.originAttributes?.userContextId ?? 0;

export function start() {
  const at = p => ChromeUtils.importESModule(p);
  const wrap = (what, f) => {
    try {
      f();
    } catch (e) {
      console.error("moon: hush", what, e);
    }
  };
  const first = (...l) => {
    for (const p of l) {
      try {
        return at(p);
      } catch {}
    }
    throw new Error(l.at(-1));
  };
  wrap("session", () => {
    const { SessionFile: F } = first("moz-src:///browser/components/sessionstore/SessionFile.sys.mjs", "resource:///modules/sessionstore/SessionFile.sys.mjs"), write = F.write;
    F.write = function (state, ...more) {
      return write.call(this, without(state), ...more);
    };
  });
  // the history: told to each browser before its page begins (a window a page opens by itself loads before it is ours to set up), and
  // once more as the page is asked for
  wrap("history", () => {
    Services.obs.addObserver(b => {
      if (hushed(+(b?.getAttribute?.("usercontextid") ?? 0))) b.setAttribute("disableglobalhistory", "true");
    }, "tabbrowser-browser-element-will-be-inserted");
    Services.obs.addObserver(
      {
        observe(ch) {
          try {
            const li = ch.QueryInterface(Ci.nsIChannel).loadInfo;
            if (li?.externalContentPolicyType !== Ci.nsIContentPolicy.TYPE_DOCUMENT || !hushed(li.originAttributes?.userContextId ?? 0)) return;
            const bc = (li.targetBrowsingContext ?? li.browsingContext)?.top;
            if (bc?.useGlobalHistory) bc.useGlobalHistory = false;
          } catch {}
        },
      },
      "http-on-opening-request",
    );
    const { DownloadHistory: D } = at("resource://gre/modules/DownloadHistory.sys.mjs"), was = D.addDownloadToHistory;
    D.addDownloadToHistory = async function (d) {
      return hushed(d?.source?.userContextId ?? 0) || !(await sure(d)) ? undefined : was.call(this, d);
    };
  });
  wrap("closed", () => {
    let busy = false;
    Services.obs.addObserver(() => {
      if (busy) return;
      busy = true;
      Services.tm.dispatchToMainThread(() => {
        try {
          sweep();
        } catch (e) {
          console.error("moon: closed", e);
        } finally {
          busy = false;
        }
      });
    }, "sessionstore-closed-objects-changed");
  });
  wrap("forms", () => {
    const p = at("resource://gre/actors/FormHistoryParent.sys.mjs").FormHistoryParent.prototype, was = p.receiveMessage;
    p.receiveMessage = function (msg) {
      return msg?.name === "FormHistory:FormSubmitEntries" && hushed(jarOfActor(this)) ? undefined : was.call(this, msg);
    };
  });
  wrap("address bar", () => {
    const { UrlbarUtils: U } = first("moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs", "resource:///modules/UrlbarUtils.sys.mjs"), was = U.addToFormHistory;
    U.addToFormHistory = function (...a) {
      const w = Services.wm.getMostRecentWindow("navigator:browser");
      return hushed(jarOf(w?.gBrowser?.selectedTab)) ? Promise.resolve() : was.apply(this, a);
    };
  });
  wrap("signs", () => {
    const p = at("resource:///actors/LinkHandlerParent.sys.mjs").LinkHandlerParent.prototype, was = p.receiveMessage;
    p.receiveMessage = function (msg) {
      if (msg?.data?.canStoreIcon && hushed(jarOfActor(this))) return was.call(this, { name: msg.name, target: msg.target, data: { ...msg.data, canStoreIcon: false } });
      return was.call(this, msg);
    };
  });
}
