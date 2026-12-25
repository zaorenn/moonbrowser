/** The first of MoonBrowser's own code to run, before the engine reads the user's settings. */
import { DEFAULTS, ONCE, FORMER } from "resource://moon/prefs.sys.mjs";

/** Work that is nobody's wait: each part stands alone, and one that fails leaves the browser a browser. */
/** How long each part took to start, in ms (for the measurements). */
export const times = {};
export const guard = (what, f) => (...a) => {
  try {
    const r = f(...a);
    return r?.catch ? r.catch(e => console.error(`moon: ${what}`, e)) : r;
  } catch (e) {
    console.error(`moon: ${what}`, e);
  }
  return undefined;
};

export function setPref(branch, name, v) {
  if (typeof v === "boolean") branch.setBoolPref(name, v);
  else if (typeof v === "number") branch.setIntPref(name, v);
  else branch.setStringPref(name, v);
}

export function boot(home) {
  const def = Services.prefs.getDefaultBranch("");
  // (one the engine holds shut is opened first: a default under a lock would not be heard)
  for (const k of Object.keys(DEFAULTS)) if (Services.prefs.prefIsLocked(k)) Services.prefs.unlockPref(k);
  for (const [k, v] of Object.entries(DEFAULTS)) guard(k, () => setPref(def, k, v))();

  // the name: before any window asks for it
  guard("name", () => {
    const { L10nRegistry, L10nFileSource } = globalThis;
    const at = `file:///${home.replaceAll("\\", "/")}/l10n/{locale}/`;
    L10nRegistry.getInstance().registerSources([new L10nFileSource("moon", "app", ["en-US", "tr"], at, {}, ["branding/brand.ftl"].flatMap(f => ["en-US", "tr"].map(l => at.replace("{locale}", l) + f)))]);
  })();

  const later = {
    observe: guard("start", (_s, topic) => {
      Services.obs.removeObserver(later, topic);
      const user = Services.prefs;
      // (choices that only take as the user's own, and what the version before this one had written: once)
      if (user.getIntPref("moon.set", 0) < 1) {
        for (const k of FORMER) user.clearUserPref(k);
        for (const [k, v] of Object.entries(ONCE)) setPref(user, k, v);
        user.setIntPref("moon.set", 1);
      }
      for (const m of ["look", "window", "motion", "spaces", "hush", "tunnel", "card", "homes", "glance", "panels", "vault", "places", "shield", "guard", "rest", "start", "palette", "get", "flow", "sent", "shelf", "focus", "sheet", "bridge"]) {
        const t = ChromeUtils.now();
        guard(m, () => {
          const x = ChromeUtils.importESModule(`resource://moon/${m}.sys.mjs`);
          times[m + ":import"] = Math.round((ChromeUtils.now() - t) * 10) / 10;
          return x.start();
        })();
        times[m] = Math.round((ChromeUtils.now() - t) * 10) / 10;
      }
    }),
  };
  Services.obs.addObserver(later, "profile-after-change");
}
