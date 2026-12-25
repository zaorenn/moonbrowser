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
/** A hue of its own for each site, so a site without a sign still has a face one knows. */
const hue = host => [...host].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
/**
 * A site's sign: the one the browser keeps, else asked once from the site itself (its large touch icon first, then its favicon) and
 * kept with the history, never from anyone else's icon service. Large ones fill the stone; small ones sit on a pane of light.
 */
const asked = new Set(), routed = !!top?.moon && !!ChromeUtils.importESModule("resource://moon/spaces.sys.mjs").spaceOf(top.moon.space).way;
async function fetchIcon(url, host) {
  // (asked the way the site itself is visited)
  const at = new URL(url).protocol + "//" + host;
  // (never from a window that goes out another way, nor from a site that is only there through Tor)
  if (asked.has(host) || !P.getBoolPref("moon.start.icons", true) || routed || host.endsWith(".onion")) return null;
  asked.add(host);
  for (const path of ["/apple-touch-icon.png", "/favicon.ico"]) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 4000);
    try {
      const r = await fetch(at + path, { credentials: "omit", referrerPolicy: "no-referrer", signal: stop.signal });
      const type = r.headers.get("content-type") ?? "";
      if (!r.ok || !/^image\//.test(type)) continue;
      const blob = await r.blob();
      if (!blob.size || blob.size > 300000) continue;
      const data = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
      await PlacesUtils.favicons.setFaviconForPage(Services.io.newURI(url), Services.io.newURI(at + path), Services.io.newURI(data));
      return data;
    } catch {
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
function face(url, host) {
  const i = el(document, "i", { style: `--h:${hue(host)}` }, el(document, "b", {}, (host.replace(/^(m|www|web)\./, "")[0] ?? "?").toLocaleUpperCase()));
  const show = src => {
    const img = el(document, "img", { src, alt: "" });
    img.addEventListener("load", () => {
      i.toggleAttribute("full", img.naturalWidth >= 96);
      i.replaceChildren(img);
      i.setAttribute("pictured", "");
    }, { once: true });
  };
  PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(url), 128)
    .then(f => (f ? f.dataURI?.spec ?? "page-icon:" + url : fetchIcon(url, host)))
    .then(src => src && show(src))
    .catch(() => {});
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

/* a new browser is empty: the way in for what one has elsewhere, until it is answered or there is a history here */
if (P.getBoolPref("moon.start.bring", true) && !top.PrivateBrowsingUtils?.isWindowPrivate(top)) {
  const n = await PlacesUtils.withConnectionWrapper("moon: bring", async db => (await db.execute("SELECT COUNT(*) FROM (SELECT 1 FROM moz_historyvisits LIMIT 200)"))[0].getResultByIndex(0));
  const answered = () => P.setBoolPref("moon.start.bring", false);
  if (n >= 200) answered();
  else {
    const p = $("#bring");
    p.append(t("bringAsk"), el(document, "button", { onclick: () => { answered(); p.hidden = true; ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(top, "bring"); } }, t("bringYes")),
      el(document, "button.no", { onclick: () => { answered(); p.hidden = true; } }, t("bringNo")));
    p.hidden = false;
  }
}
