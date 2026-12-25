/**
 * MoonBrowser's settings in FoolMoon's Settings: put up in the shared folder as settings.moonbrowser.json, in the words of the page
 * here. What is changed there is a wish (settings.moonbrowser.wish.json, setting to value) carried out here and struck out; the
 * profile has no other writer. Any program can write such a wish: one that would take a protection away (the shield, the guard, the VPN)
 * is asked about here first. The proxy stays on the page here: its address may hold a password, and the shared folder is plain text.
 */
import { answers, on, win } from "resource://moon/bridge.sys.mjs";
import { hasShared, sharedDir } from "resource://moon/look.sys.mjs";
import { t, tr } from "resource://moon/text.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  openSettings: "resource://moon/start.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});
const { s } = ChromeUtils.importESModule("chrome://moon/content/words.mjs");
const P = Services.prefs, APP = "moonbrowser", START = 5000, SETTLE = 700;

const PAGES = [
  ["look", [["switch", "moon.follow", "follow", "followS"]]],
  ["lay", [
    ["choice", "sidebar.position_start", "side", "", [[true, "left"], [false, "right"]]],
    ["choice", "sidebar.visibility", "rail", "", [["always-show", "always"], ["expand-on-hover", "hover"], ["hide-sidebar", "hide"]]],
    ["slider", "moon.bar.width", "barw", "", [420, 1400, 20, "px"]],
    ["slider", "moon.gap", "gap", "", [0, 24, 1, "px"]],
    ["choice", "moon.start.layout", "slayout", "", ["shelf", "moon", "clock", "bare", "greet", "board", "card"].map(k => [k, "layout_" + k])],
    ["switch", "moon.start.moon", "smoon"],
    ["switch", "moon.start.sites", "ssites"],
    ["switch", "moon.start.icons", "sicons", "siconsS"],
    ["switch", "moon.palette", "palette", "paletteS"],
    ["switch", "moon.glance.external", "glanceExt", "glanceExtS"],
    ["switch", "moon.get.handoff", "getOn", "getOnS"],
    ["switch", "moon.sent.on", "sentOn", "sentOnS"],
  ]],
  ["shield", [
    ["switch", "moon.shield.on", "on"],
    ...["ads", "trackers", "danger", "walls"].map(k => ["switch", "moon.shield." + k, k]),
    ["switch", "moon.shield.popups", "popups", "popupsS"],
  ]],
  ["safe", [
    ["switch", "moon.guard.on", "guard", "guardS"],
    ["switch", "dom.security.https_only_mode", "https", "httpsS"],
    ["switch", "privacy.fingerprintingProtection", "finger", "fingerS"],
  ]],
  ["tunnel", [
    ["switch", "moon.vpn.on", "vpnAll", "vpnAllS"],
    ["choice", "moon.vpn.way", "vpnWay", "", [["tor", "torIs"], ["tunnel", "proxy"]]],
  ]],
  ["mem", [
    ["switch", "moon.rest.on", "reston"],
    ["slider", "moon.rest.minutes", "after", "", [2, 120, 1, ""]],
    ["slider", "moon.rest.budget", "budget", "budgetS", [0, 8000, 100, "MB"]],
    ["text", "moon.rest.keep", "keep", "keepS"],
  ]],
];

const read = (b, k) => {
  const t = b.getPrefType(k);
  try {
    return t === P.PREF_BOOL ? b.getBoolPref(k) : t === P.PREF_INT ? b.getIntPref(k) : b.getStringPref(k, "");
  } catch {
    return undefined;
  }
};

/** Every setting offered there, as it is now. */
export function sheet() {
  const fresh = P.getDefaultBranch("");
  return {
    app: APP,
    version: "",
    lang: tr() ? "tr" : "en",
    pages: PAGES.map(([id, rows]) => ({
      id,
      title: s(id),
      open: id,
      items: rows
        // (without the launcher's look there is none to follow)
        .filter(([, key]) => key !== "moon.follow" || hasShared())
        .map(([kind, key, title, sub, more]) => {
          const x = { key, title: s(title), kind, value: read(P, key) };
          const d = read(fresh, key);
          if (d !== undefined) x.default = d;
          if (sub) x.sub = s(sub);
          if (kind === "choice") x.choices = more.map(([value, w]) => ({ value, label: s(w) }));
          if (kind === "slider") {
            const [min, max, step, unit] = more;
            x.range = { min, max, step };
            if (unit) x.words = unit;
          }
          return x;
        }),
    })).filter(p => p.items.length),
  };
}

/** Whether a value from outside is one this setting can have. */
export function takes(x, v) {
  if (v === null) return x.default !== undefined;
  if (x.kind === "switch") return typeof v === "boolean";
  if (x.kind === "choice") return x.choices.some(c => c.value === v);
  if (x.kind === "slider") return Number.isInteger(v) && v >= x.range.min && v <= x.range.max;
  return typeof v === "string" && v.length <= 4096 && !/[\n\r\0]/.test(v);
}

const file = name => PathUtils.join(sharedDir(), name);
const SHEET = `settings.${APP}.json`, WISH = `settings.${APP}.wish.json`;
const json = async name => {
  try {
    const v = await IOUtils.readJSON(file(name));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {}; // (not there, or half written: the next change is heard too)
  }
};
const put = (name, v) => IOUtils.writeJSON(file(name), v, { tmpPath: file(`${name}.${Services.appinfo.processID}.tmp`) });

let up = false, timer = 0, busy = Promise.resolve(), said = "";
/** One thing at a time: a sheet is never older than the wishes struck out after it. */
const next = f => (busy = busy.then(f).catch(e => console.error("moon: sheet", e)));

async function show() {
  const now = JSON.stringify(sheet());
  if (now === said) return;
  await put(SHEET, JSON.parse(now));
  said = now;
}

/** The protections: taken away only by the one who sits here. */
const GUARDS = new Set(["moon.vpn.on", "moon.guard.on", "dom.security.https_only_mode", "privacy.fingerprintingProtection", ...["on", "ads", "trackers", "danger", "walls", "popups"].map(k => "moon.shield." + k)]);
/** Whether a wish takes a protection away. Pure. */
export const loosens = (x, v) => GUARDS.has(x.key) && x.value === true && (v === null ? x.default : v) === false;
/** Asks in the window in front whether these may go; how it asks is a test's to change. */
export const ask = {
  async may(items) {
    const w = win();
    if (!w) return false;
    const f = Services.prompt.BUTTON_POS_0 * Services.prompt.BUTTON_TITLE_YES + Services.prompt.BUTTON_POS_1 * Services.prompt.BUTTON_TITLE_NO + Services.prompt.BUTTON_POS_1_DEFAULT;
    const r = await Services.prompt.asyncConfirmEx(w.browsingContext, Services.prompt.MODAL_TYPE_INTERNAL_WINDOW, t("loosenTitle"), t("loosenAsk", items.map(x => x.title).join(", ")), f, null, null, null, null, false, {});
    return r.getProperty("buttonNumClicked") === 0;
  },
};

export async function take() {
  const seen = await json(WISH), keys = Object.keys(seen);
  if (!keys.length) return;
  const all = sheet().pages.flatMap(p => p.items);
  const less = keys.map(k => all.find(i => i.key === k)).filter(x => x && takes(x, seen[x.key]) && loosens(x, seen[x.key]));
  const no = less.length && !(await ask.may(less).catch(() => false)) ? new Set(less.map(x => x.key)) : new Set();
  for (const k of keys) {
    const x = all.find(i => i.key === k), v = seen[k];
    if (no.has(k)) continue;
    if (!x || !takes(x, v)) console.warn("moon: sheet:", k, "does not take that");
    else if (v === null) P.clearUserPref(k);
    else if (typeof v === "boolean") P.setBoolPref(k, v);
    else if (typeof v === "number") P.setIntPref(k, v);
    else P.setStringPref(k, v.trim());
  }
  // (a refusal is shown there too: the switch goes back)
  if (no.size) said = "";
  await show();
  // only what was carried out goes; one wished for meanwhile is heard as the next change
  const left = await json(WISH);
  for (const k of keys) if (left[k] === seen[k]) delete left[k];
  await put(WISH, left);
}

function later() {
  if (!up) return;
  lazy.clearTimeout(timer);
  timer = lazy.setTimeout(() => next(show), SETTLE);
}

export function start() {
  for (const [, rows] of PAGES) for (const [, key] of rows) P.addObserver(key, later);
  on("shared", () => up && next(take));
  answers.settings = part => {
    const w = win();
    if (!w || (part && !PAGES.some(([id]) => id === part))) return false;
    if (w.windowState === w.STATE_MINIMIZED) w.restore();
    w.focus();
    lazy.openSettings(w, part);
    return true;
  };
  lazy.setTimeout(() => {
    up = true;
    next(async () => { await take(); await show(); });
  }, Services.env.get("MOONBROWSER_ALONE") ? 200 : START);
}
