/* The home page's own things: the wall, the clock, the engine it asks, and the card that tunes them. Every choice is a pref, so it holds in
   every new tab and every space at once. */
import { live, KINDS } from "./wall.mjs";

const { t } = ChromeUtils.importESModule("resource://moon/text.sys.mjs");
const P = Services.prefs, $ = s => document.querySelector(s), root = document.documentElement;
const WALL = "moon.start.wall", FILE = "moon.start.wallFile", DIM = "moon.start.dim", BLUR = "moon.start.blur";
const IMG = /\.(png|jpe?g|webp|gif|avif|bmp)$/i, FILM = /\.(mp4|webm|ogv|mov|m4v)$/i;

/* ── the wall ── */
const lightTheme = () => !!window.browsingContext.topChromeWindow?.document.documentElement.hasAttribute("moon-light");
let stop = () => {};
export function wall() {
  stop();
  const kind = P.getStringPref(WALL, "moonlit"), w = $("#wall"), file = P.getStringPref(FILE, "");
  w.replaceChildren();
  let el = null;
  if (KINDS.includes(kind)) {
    el = document.createElement("canvas");
    w.append(el);
    stop = live(el, kind, lightTheme());
  } else if ((kind === "image" || kind === "video") && file) {
    el = document.createElement(kind === "video" ? "video" : "img");
    el.src = PathUtils.toFileURI(file);
    if (kind === "video") {
      Object.assign(el, { muted: true, loop: true, autoplay: true, playsInline: true, disablePictureInPicture: true });
      // a film sleeps while the page is not seen
      const nap = () => (document.visibilityState === "visible" ? el.play().catch(() => {}) : el.pause());
      document.addEventListener("visibilitychange", nap);
      stop = () => document.removeEventListener("visibilitychange", nap);
    } else stop = () => {};
    w.append(el);
  } else stop = () => {};
  root.toggleAttribute("walled", !!el);
  // a picture or film of the user's own may be anything: its words are always light, with a shadow
  root.toggleAttribute("walled-own", !!el && !KINDS.includes(kind));
  w.style.setProperty("--dim", P.getIntPref(DIM, 25) / 100);
  const b = P.getIntPref(BLUR, 0);
  w.style.setProperty("--blur", b + "px");
  w.toggleAttribute("blur", b > 0);
  for (const x of document.querySelectorAll("#walls button")) x.setAttribute("aria-checked", x.dataset.kind === kind);
}

/** Lets the user pick a picture or a film; it is copied into the profile, so moving the original does not take the wall away. */
async function pick(kind) {
  const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
  fp.init(window.browsingContext, t(kind === "video" ? "wallVideo" : "wallImage"), Ci.nsIFilePicker.modeOpen);
  if (kind === "video") fp.appendFilter(t("wallVideo"), "*.mp4; *.webm; *.ogv; *.mov; *.m4v");
  else fp.appendFilters(Ci.nsIFilePicker.filterImages);
  const r = await new Promise(res => fp.open(res));
  if (r !== Ci.nsIFilePicker.returnOK || !fp.file) return;
  await keep(fp.file.path, kind);
}
export async function keep(path, kind) {
  if (!(kind === "video" ? FILM : IMG).test(path)) return false;
  const to = PathUtils.join(PathUtils.profileDir, "moon-wall" + path.slice(path.lastIndexOf(".")).toLowerCase());
  const old = P.getStringPref(FILE, "");
  await IOUtils.copy(path, to);
  if (old && old !== to) await IOUtils.remove(old, { ignoreAbsent: true });
  P.setStringPref(FILE, to);
  P.setStringPref(WALL, kind);
  return true;
}

/* ── the layout: where the clock, the moon, the groove and the sites stand ── */
const LAYOUTS = ["moon", "clock", "bare", "greet", "board", "card"];
export function layout() {
  const l = P.getStringPref("moon.start.layout", "moon");
  root.setAttribute("layout", LAYOUTS.includes(l) ? l : "moon");
  for (const x of document.querySelectorAll("#layouts button")) x.setAttribute("aria-checked", x.dataset.layout === root.getAttribute("layout"));
  greet();
}
function greet() {
  const h = new Date().getHours();
  $("#greet").textContent = t("greet").split("|")[h < 5 ? 0 : h < 12 ? 1 : h < 18 ? 2 : 3];
  $("#greet").hidden = root.getAttribute("layout") !== "greet";
}

/* ── the clock ── */
function clock() {
  const on = P.getBoolPref("moon.start.clock", true);
  $("#clock").hidden = !on;
  root.toggleAttribute("clocked", on && P.getBoolPref("moon.start.moon", true));
  if (!on) return;
  const tick = () => {
    const now = new Date();
    $("#clock time").textContent = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    $("#clock span").textContent = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    greet();
    setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
  };
  tick();
}

/* ── the engine it asks ── */
const { SearchService: S } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
async function engines() {
  await S.init();
  const all = await S.getVisibleEngines(), now = await S.getDefault();
  const icon = async e => (await e.getIconURL?.(32)) || "chrome://global/skin/icons/search-glass.svg";
  $("#engine img").src = await icon(now);
  $("#engine").title = now.name;
  $("#engines").replaceChildren(...(await Promise.all(all.map(async e => {
    const b = document.createElement("button");
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", e.name === now.name);
    const i = document.createElement("img");
    i.src = await icon(e);
    b.append(i, e.name);
    b.addEventListener("click", async () => {
      await S.setDefault(e, S.CHANGE_REASON.USER);
      $("#engines").hidePopover();
    });
    return b;
  }))));
  $("#engine-pick").replaceChildren(...all.map(e => Object.assign(document.createElement("option"), { value: e.name, textContent: e.name, selected: e.name === now.name })));
}
$("#engine").addEventListener("click", () => {
  const r = $("#groove").getBoundingClientRect(), m = $("#engines");
  m.style.left = r.left + "px";
  m.style.top = r.bottom + 8 + "px";
  m.togglePopover();
});
$("#engine-pick").addEventListener("change", async e => S.setDefault(S.getEngineByName(e.target.value), S.CHANGE_REASON.USER));
const heard = () => engines().catch(console.error);
Services.obs.addObserver(heard, "browser-search-engine-modified");
addEventListener("unload", () => Services.obs.removeObserver(heard, "browser-search-engine-modified"));

/* ── the card ── */
$("#tune").title = $("#tuning h2").textContent = t("tune");
// a dial of our own: three lines with their knobs
$("#tune").innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 5h14M3 10h14M3 15h14"/><circle cx="7" cy="5" r="2" fill="currentColor"/><circle cx="13" cy="10" r="2" fill="currentColor"/><circle cx="9" cy="15" r="2" fill="currentColor"/></svg>';
$("#tune").setAttribute("aria-label", t("tune"));
$("#tune").addEventListener("click", () => $("#tuning").togglePopover());
for (const x of document.querySelectorAll("[data-t]")) x.textContent = t("home_" + x.dataset.t);
$("#layouts").append(...LAYOUTS.map(l => {
  const b = document.createElement("button");
  b.dataset.layout = l;
  b.setAttribute("role", "radio");
  // a small drawing of the layout: its parts as bars and dots
  const i = document.createElement("i");
  i.append(...[0, 1, 2, 3].map(() => document.createElement("b")));
  b.append(i, t("layout_" + l));
  b.addEventListener("click", () => P.setStringPref("moon.start.layout", l));
  return b;
}));
$("#walls").append(...["stone", "moonlit", "tide", "aurora", "dune", "ember", "image", "video"].map(kind => {
  const b = document.createElement("button");
  b.dataset.kind = kind;
  b.setAttribute("role", "radio");
  b.append(document.createElement("i"), t("wall_" + kind));
  b.addEventListener("click", () => (kind === "image" || kind === "video" ? pick(kind) : P.setStringPref(WALL, kind)));
  return b;
}));
for (const [id, pref, d] of [["#dim", DIM, 25], ["#blur", BLUR, 0]]) {
  const i = $(id);
  i.value = P.getIntPref(pref, d);
  i.addEventListener("input", () => P.setIntPref(pref, +i.value));
}
for (const i of document.querySelectorAll("[data-pref]")) {
  i.checked = P.getBoolPref(i.dataset.pref, true);
  i.addEventListener("change", () => P.setBoolPref(i.dataset.pref, i.checked));
}
// where the browser begins: the tabs left open last time, or a fresh home
const resume = $("#resume");
resume.checked = P.getIntPref("browser.startup.page", 1) === 3;
resume.addEventListener("change", () => P.setIntPref("browser.startup.page", resume.checked ? 3 : 1));

const watch = (_s, _t, pref) => {
  if (pref.startsWith("moon.start.wall") || pref === DIM || pref === BLUR) wall();
  if (pref === "moon.start.layout") layout();
  if (pref === "moon.start.clock" || pref === "moon.start.moon") clock();
  if (pref === "moon.start.moon") $("#moon").hidden = $("#night").hidden = !P.getBoolPref(pref, true);
  if (pref === "moon.start.sites") $("#often").hidden = !P.getBoolPref(pref, true);
};
P.addObserver("moon.start.", watch);
// a theme turned light or dark redraws the wall in its light (after the window has taken the new look)
const relook = () => setTimeout(wall, 60);
P.addObserver("moon.look", relook);
addEventListener("unload", () => {
  P.removeObserver("moon.start.", watch);
  P.removeObserver("moon.look", relook);
});

wall();
layout();
clock();
heard();
window.moonHome = { wall, keep, layout };
