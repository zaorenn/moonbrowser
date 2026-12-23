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
  const kind = P.getStringPref(WALL, "silk"), w = $("#wall"), file = P.getStringPref(FILE, "");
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
      // a film sleeps while the page is not seen, and when no one has touched it for two minutes
      let left = 0;
      const nap = () => {
        clearTimeout(left);
        if (document.visibilityState !== "visible") return el.pause();
        left = setTimeout(() => el.pause(), 120000);
        if (el.paused) el.play().catch(() => {});
      };
      const at = ["pointermove", "keydown", "wheel"];
      document.addEventListener("visibilitychange", nap);
      for (const e of at) addEventListener(e, nap, { passive: true });
      nap();
      stop = () => {
        clearTimeout(left);
        document.removeEventListener("visibilitychange", nap);
        for (const e of at) removeEventListener(e, nap);
      };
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
const LAYOUTS = ["shelf", "moon", "clock", "bare", "greet", "board", "card"];
export function layout() {
  const l = P.getStringPref("moon.start.layout", "shelf");
  root.setAttribute("layout", LAYOUTS.includes(l) ? l : "moon");
  for (const x of document.querySelectorAll("#layouts button")) x.setAttribute("aria-checked", x.dataset.layout === root.getAttribute("layout"));
  greet();
  shelf();
}

/* ── the showcase: a clock with hands, this month, tonight's moon, on panes of glass; the sites in a dock that swells under the hand ── */
const { phase, shape, named } = ChromeUtils.importESModule("resource://moon/moon.sys.mjs");
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, a = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  return e;
}
let ticking = 0;
function shelf() {
  const box = $("#widgets"), on = root.getAttribute("layout") === "shelf";
  box.hidden = !on;
  clearTimeout(ticking);
  if (!on) return void box.replaceChildren();
  if (!box.firstChild) {
    // the clock: twelve marks, three hands
    const face = svg("svg", { viewBox: "0 0 100 100", class: "dial" });
    for (let k = 0; k < 12; k++) face.append(svg("line", { x1: 50, y1: k % 3 ? 9 : 7, x2: 50, y2: k % 3 ? 13 : 15, transform: `rotate(${k * 30} 50 50)`, class: k % 3 ? "tick" : "mark" }));
    face.append(svg("line", { x1: 50, y1: 50, x2: 50, y2: 27, class: "h" }), svg("line", { x1: 50, y1: 56, x2: 50, y2: 16, class: "m" }), svg("line", { x1: 50, y1: 60, x2: 50, y2: 12, class: "s" }), svg("circle", { cx: 50, cy: 50, r: 2.6, class: "pin" }));
    const cal = document.createElement("div");
    cal.className = "cal";
    const moon = svg("svg", { viewBox: "0 0 100 100", class: "orb" });
    moon.append(svg("circle", { cx: 50, cy: 50, r: 40, class: "dark" }), svg("path", { class: "lit" }));
    const name = document.createElement("b");
    box.append(...[[face, "w-clock"], [cal, "w-cal"], [moon, "w-moon", name]].map(([x, c, more], i) => {
      const w = document.createElement("div");
      w.className = "widget " + c;
      w.style.setProperty("--i", i);
      w.append(x);
      if (more) w.append(more);
      return w;
    }));
  }
  const tick = () => {
    const now = new Date(), s = now.getSeconds(), m = now.getMinutes() + s / 60, h = (now.getHours() % 12) + m / 60;
    for (const [c, deg] of [["h", h * 30], ["m", m * 6], ["s", s * 6]]) box.querySelector(`.dial .${c}`).setAttribute("transform", `rotate(${deg.toFixed(2)} 50 50)`);
    // the month, Monday first; today lit
    const cal = box.querySelector(".cal"), key = now.toDateString();
    if (cal.dataset.day !== key) {
      cal.dataset.day = key;
      const first = new Date(now.getFullYear(), now.getMonth(), 1), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
      const head = document.createElement("header");
      head.append(Object.assign(document.createElement("b"), { textContent: now.toLocaleDateString(undefined, { month: "long" }) }), Object.assign(document.createElement("span"), { textContent: now.toLocaleDateString(undefined, { weekday: "long" }) }));
      const grid = document.createElement("div");
      grid.className = "days";
      for (let k = 0; k < 7; k++) grid.append(Object.assign(document.createElement("i"), { textContent: new Date(2024, 0, 1 + k).toLocaleDateString(undefined, { weekday: "narrow" }) }));
      for (let k = 0; k < lead; k++) grid.append(document.createElement("span"));
      for (let d = 1; d <= days; d++) {
        const x = Object.assign(document.createElement("span"), { textContent: d });
        if (d === now.getDate()) x.className = "today";
        grid.append(x);
      }
      cal.replaceChildren(head, grid);
      const p = phase();
      box.querySelector(".orb .lit").setAttribute("d", shape(p, 50, 40));
      box.querySelector(".w-moon b").textContent = t("phases").split("|")[named(p)];
    }
    // the second hand steps once a second, as a clock's does, while the page is seen, and rests with it
    ticking = setTimeout(tick, document.visibilityState === "visible" ? 1000 - (Date.now() % 1000) + 5 : 60000);
  };
  tick();
}
document.addEventListener("visibilitychange", () => root.getAttribute("layout") === "shelf" && (clearTimeout(ticking), shelf()));

/* the dock swells under the hand, as on a Mac; elsewhere the stones catch the light where the hand is */
const often = $("#often");
often.addEventListener("pointermove", e => {
  const a = e.target.closest?.("a > i");
  if (a) {
    const r = a.getBoundingClientRect();
    a.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
    a.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
  }
  if (root.getAttribute("layout") !== "shelf") return;
  for (const x of often.querySelectorAll("a")) {
    const r = x.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2));
    x.style.setProperty("--swell", (1 + 0.55 * Math.max(0, 1 - d / 150)).toFixed(3));
  }
});
often.addEventListener("pointerleave", () => { for (const x of often.querySelectorAll("a")) x.style.setProperty("--swell", 1); });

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
$("#walls").append(...["silk", "dusk", "moonlit", "aurora", "tide", "dune", "ember", "stone", "image", "video"].map(kind => {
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
