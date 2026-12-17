const { dress } = ChromeUtils.importESModule("resource://moon/look.sys.mjs");
const { el } = ChromeUtils.importESModule("resource://moon/dom.sys.mjs");
const { t } = ChromeUtils.importESModule("resource://moon/text.sys.mjs");
const { lit, named, phase, shape } = ChromeUtils.importESModule("resource://moon/moon.sys.mjs");
const { NewTabUtils } = ChromeUtils.importESModule("resource://gre/modules/NewTabUtils.sys.mjs");

const $ = s => document.querySelector(s), top = window.browsingContext.topChromeWindow, P = Services.prefs;
document.title = t("startTitle");
document.documentElement.lang = Services.locale.appLocaleAsBCP47;
dress(document, top?.moon ? ChromeUtils.importESModule("resource://moon/spaces.sys.mjs").spaceOf(top.moon.space).stone : "");

/* the moon: dragged sideways it runs through the nights, let go it comes back to this one */
const moon = $("#moon"), path = el(document, "path.lit"), DAY = 86400000;
moon.append(el(document, "svg", { viewBox: "0 0 148 148", "aria-hidden": "true" }, path, el(document, "g.sea", {}, [[58, 46, 15], [84, 38, 9], [92, 66, 17], [60, 82, 11], [84, 102, 8], [44, 64, 6]].map(([cx, cy, r]) => el(document, "circle", { cx, cy, r })))));
let days = 0, back = 0;
function draw() {
  const at = Date.now() + days * DAY, p = phase(at);
  path.setAttribute("d", shape(p, 74, 71));
  $("#night b").textContent = t("phases").split("|")[named(p)];
  const day = new Date(at).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  $("#night span").textContent = `${day} · ${t("lit", Math.round(lit(p) * 100))}`;
  moon.setAttribute("aria-valuetext", $("#night b").textContent + ", " + day);
}
const home = () => {
  cancelAnimationFrame(back);
  const step = () => {
    days = Math.abs(days) < 0.06 ? 0 : days * 0.86;
    draw();
    if (days) back = requestAnimationFrame(step);
  };
  step();
};
moon.setAttribute("aria-label", t("moon"));
moon.addEventListener("pointerdown", e => {
  moon.setPointerCapture(e.pointerId);
  cancelAnimationFrame(back);
  const x = e.clientX, from = days, turn = m => {
    days = from + (m.clientX - x) / 9;
    draw();
  };
  moon.addEventListener("pointermove", turn);
  moon.addEventListener("lostpointercapture", () => {
    moon.removeEventListener("pointermove", turn);
    home();
  }, { once: true });
});
moon.addEventListener("keydown", e => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (by) days += by;
  else if (e.key === "Escape") return home();
  else return undefined;
  return draw();
});
draw();
moon.hidden = $("#night").hidden = !P.getBoolPref("moon.start.moon", true);

/* the groove is the address bar's own: one place to type, not two */
$("#ask span").textContent = t("ask");
$("#ask").addEventListener("click", () => top.gURLBar.focus());
addEventListener("keydown", e => {
  if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey || (e.target !== document.body && e.target !== document.documentElement)) return;
  e.preventDefault();
  top.gURLBar.focus();
  top.gURLBar.search(e.key === " " ? "" : e.key, { startQuery: true });
});

/* a site's own sign, or its first letter cut into the stone when it has none */
const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
function label(host) {
  let b = host;
  try {
    b = Services.eTLD.getBaseDomainFromHost(host);
    b = b.slice(0, -Services.eTLD.getPublicSuffixFromHost(host).length - 1) || b;
  } catch {}
  return b;
}
function face(url, host) {
  const i = el(document, "i", {}, el(document, "b", {}, (host.replace(/^(m|www|web)\./, "")[0] ?? "?").toLocaleUpperCase()));
  PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(url), 64).then(f => f && i.replaceChildren(el(document, "img", { src: f.dataURI?.spec ?? "page-icon:" + url, alt: "" }))).catch(() => {});
  return i;
}
if (P.getBoolPref("moon.start.sites", true)) {
  const seen = new Set();
  const list = (await NewTabUtils.activityStreamLinks.getTopSites({ numItems: 24, topsiteFrecency: 90, onePerDomain: true, includeFavicon: false })).filter(s => /^https?:/.test(s.url) && !seen.has(new URL(s.url).host) && seen.add(new URL(s.url).host));
  $("#often").append(...list.slice(0, 8).map((s, i) => {
    const host = new URL(s.url).host.replace(/^www\./, "");
    const a = el(document, "a", { href: s.url, title: s.title || s.url, style: `--i:${i}` }, face(s.url, host), el(document, "span", {}, label(host)));
    a.addEventListener("click", e => {
      e.preventDefault();
      top.openTrustedLinkIn(s.url, e.ctrlKey ? "tab" : "current");
    });
    a.addEventListener("contextmenu", e => {
      e.preventDefault();
      NewTabUtils.blockedLinks.block({ url: s.url });
      a.remove();
    });
    return a;
  }));
}
