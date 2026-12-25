import { s } from "./words.mjs";
const mod = n => ChromeUtils.importESModule(`resource://moon/${n}.sys.mjs`);
const { dress, choice, follows, hasShared, setOwn, own, onChange, look } = mod("look"), { MATERIALS, BASES, cssVars, resolve } = mod("material"), { el, line } = mod("dom"), shield = mod("shield"), rest = mod("rest");
// ("162.0.2", or "153.9.0esr" where an older engine is still at work)
const ENGINE = ChromeUtils.importESModule("resource://gre/modules/AppConstants.sys.mjs").AppConstants.MOZ_APP_VERSION_DISPLAY;
const pc = n => (Services.locale.appLocaleAsBCP47.startsWith("tr") ? "%" + n : n + " %");
const P = Services.prefs, $ = q => document.querySelector(q), top = window.browsingContext.topChromeWindow, E = (...a) => el(document, ...a);
document.title = "MoonBrowser · " + s("title");
document.documentElement.lang = Services.locale.appLocaleAsBCP47;
dress(document);

/* ── the pieces ── */
const heard = [];
const watch = (name, f) => {
  P.addObserver(name, f);
  addEventListener("unload", () => P.removeObserver(name, f), { once: true });
  f();
};
const get = k => { const t = P.getPrefType(k); return t === P.PREF_BOOL ? P.getBoolPref(k) : t === P.PREF_INT ? P.getIntPref(k) : P.getStringPref(k, ""); };
const set = (k, v) => (typeof v === "boolean" ? P.setBoolPref(k, v) : typeof v === "number" ? P.setIntPref(k, v) : P.setStringPref(k, v));
let ids = 0;
function row(name, small, control, wide) {
  const id = "r" + ++ids, named = control.matches?.("input,textarea") ? control : control.querySelector?.("input,textarea") ?? control;
  named.setAttribute("aria-labelledby", id);
  return E("div.row" + (wide ? ".wide" : ""), {}, E("span", {}, E("span", { id }, name), small && E("small", {}, small)), control);
}
function tick(k, name, small, from = v => v, to = v => v) {
  const i = E("input", { type: "checkbox", onchange: () => set(k, to(i.checked)) });
  watch(k, () => (i.checked = !!from(get(k))));
  return row(name, small, i);
}
function slide(k, name, small, min, max, step, say = v => v) {
  const i = E("input", { type: "range", min: String(min), max: String(max), step: String(step) }), o = E("output");
  i.addEventListener("input", () => { o.value = say(+i.value); set(k, +i.value); });
  watch(k, () => { if (+i.value !== get(k) || !o.value) { i.value = get(k); o.value = say(+i.value); } });
  return row(name, small, E("div.range", {}, i, o));
}
function few(list, now, pick) {
  const g = E("div.few", { role: "radiogroup" }, list.map(([v, name]) => E("button", { role: "radio", "data-v": String(v), onclick: () => pick(v) }, name)));
  g.addEventListener("keydown", e => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const b = [...g.children], x = b[(b.indexOf(document.activeElement) + by + b.length) % b.length];
    x.focus();
    x.click();
  });
  g.show = () => { const v = String(now()); for (const b of g.children) { const yes = b.dataset.v === v; b.setAttribute("aria-checked", yes); b.tabIndex = yes ? 0 : -1; } if (![...g.children].some(b => b.tabIndex === 0)) g.firstChild.tabIndex = 0; };
  g.show();
  return g;
}
function write(k, small, rows, hint) {
  const i = rows ? E("textarea", { rows: String(rows), spellcheck: "false" }) : E("input", { type: "text", spellcheck: "false" });
  if (hint) i.placeholder = hint;
  i.value = get(k);
  i.addEventListener("change", () => set(k, i.value.trim()));
  return i;
}

const parts = [];
function part(key, icon, ...kids) {
  const sec = E("section", { id: key }, E("h1", {}, s(key)), W_(key + "P"), kids.flat());
  const a = E("a", { href: "#" + key }, line(document, icon), s(key));
  a.addEventListener("click", e => { e.preventDefault(); sec.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); history.replaceState(null, "", "#" + key); });
  $("#index").append(a);
  $("#parts").append(sec);
  parts.push([sec, a]);
}
function W_(k) { try { return E("p", {}, s(k)); } catch { return null; } }
$("#index").append(E("img", { src: "chrome://moon/content/brand/wordmark.svg", alt: "MoonBrowser" }));

/* ── look ── */
{
  const change = c => { if (follows()) P.setBoolPref("moon.follow", false); setOwn({ ...(heard.was ?? own()), ...c }); };
  const mine = () => { const c = choice(); return { ...c, finish: { ...(c.finish ?? {}) } }; };
  const stones = E("div", { id: "stones", role: "radiogroup", "aria-label": s("look") }, MATERIALS.map(m => E("button.stone", { role: "radio", "data-m": m, onclick: () => change({ ...mine(), material: m, finish: undefined }) }, E("i"), s(m))));
  const follow = E("input", { type: "checkbox", onchange: () => { if (!follow.checked) setOwn(choice()); P.setBoolPref("moon.follow", follow.checked); } });
  const base = few(Object.keys(BASES).map(b => [b, s(b)]), () => choice().base in BASES ? choice().base : "blood", b => change({ ...mine(), base: b, accent: undefined, stone: undefined, ink: undefined }));
  const colour = (k, is) => { const i = E("input", { type: "color", oninput: () => change({ ...mine(), [k]: i.value }) }), b = E("button.do", { onclick: () => change({ ...mine(), [k]: undefined }) }, s("asis")); return { box: E("div.pair", {}, b, i), show: () => { i.value = is(); b.disabled = !choice()[k]; } }; };
  const accent = colour("accent", () => look().tokens.accent), stone = colour("stone", () => look().tokens.stone);
  const sliders = [["depth", 1], ["soft", 1], ["gloss", 1], ["grain", 1], ["clear", 0.6], ["blur", 60], ["radius", 22]].map(([k, max]) => {
    const i = E("input", { type: "range", min: k === "radius" ? "4" : "0", max: String(max), step: max > 1 ? "1" : "0.01" }), o = E("output");
    i.addEventListener("input", () => change({ ...mine(), finish: { ...mine().finish, [k]: +i.value } }));
    return { box: row(s(k), "", E("div.range", {}, i, o)), show: () => { const v = look().finish[k]; i.value = v; o.value = max > 1 ? Math.round(v) + " px" : pc(Math.round((v / max) * 100)); } };
  });
  const dial = E("div", { id: "light", role: "slider", tabindex: "0", "aria-valuemin": "0", "aria-valuemax": "359" }, E("i"));
  const turn = a => change({ ...mine(), finish: { ...mine().finish, angle: ((Math.round(a) % 360) + 360) % 360 } });
  const at = e => { const r = dial.getBoundingClientRect(); turn((Math.atan2(e.clientX - r.x - r.width / 2, -(e.clientY - r.y - r.height / 2)) * 180) / Math.PI); };
  dial.addEventListener("pointerdown", e => { dial.setPointerCapture(e.pointerId); at(e); dial.onpointermove = at; dial.onlostpointercapture = () => (dial.onpointermove = null); });
  dial.addEventListener("keydown", e => { const by = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15 }[e.key]; if (by) { e.preventDefault(); turn(look().finish.angle + by); } });
  const reset = E("button.do", { onclick: () => change({ ...mine(), finish: undefined }) }, s("reset"));
  part("look", "M10 2.5a7.5 7.5 0 1 0 7.5 7.5A5.8 5.8 0 0 1 10 2.5Z", row(s("follow"), s(hasShared() ? "followS" : "followNo"), follow), stones, row(s("base"), "", base), row(s("accent"), "", accent.box), row(s("stone"), "", stone.box), sliders.map(x => x.box), row(s("light"), s("lightS"), dial), row("", "", reset));
  const show = () => {
    follow.checked = follows();
    follow.disabled = !hasShared();
    const c = choice();
    for (const b of stones.children) {
      const x = resolve({ base: c.base, accent: c.accent, material: b.dataset.m }), v = cssVars(x), i = b.firstChild.style, yes = look().material === b.dataset.m;
      b.setAttribute("aria-checked", yes);
      b.tabIndex = yes ? 0 : -1;
      // (a clear stone shows what lies behind it: here two lights, as a desktop would)
      i.background = x.finish.clear > 0.02 ? `${v["--sheen"]},${v["--grain-img"]},linear-gradient(${v["--pane"]},${v["--pane"]}),radial-gradient(circle at 28% 74%,#db3036 0,transparent 42%),radial-gradient(circle at 78% 22%,#6c8fb8 0,transparent 46%),#202020` : `${v["--sheen"]},${v["--grain-img"]},${v["--stone"]}`;
      i.boxShadow = look().relief.raise2;
      for (const [k, w] of [["--s-bump", "--bump"], ["--s-raise", "--raise-2"], ["--s-acc", "--acc"]]) i.setProperty(k, v[w]);
    }
    for (const x of [base, accent, stone, ...sliders]) x.show();
    dial.firstChild.style.setProperty("--a", look().finish.angle + "deg");
    dial.setAttribute("aria-valuenow", Math.round(look().finish.angle));
    reset.disabled = !c.finish || !Object.keys(c.finish).length;
  };
  stones.addEventListener("keydown", e => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], b = [...stones.children]; if (by) { const x = b[(b.indexOf(document.activeElement) + by + b.length) % b.length]; x.focus(); x.click(); } });
  addEventListener("unload", onChange(show), { once: true });
  show();
}

/* ── layout ── */
{
  const side = few([[true, s("left")], [false, s("right")]], () => get("sidebar.position_start"), v => set("sidebar.position_start", v));
  const rail = few([["always-show", s("always")], ["expand-on-hover", s("hover")], ["hide-sidebar", s("hide")]], () => get("sidebar.visibility"), v => set("sidebar.visibility", v));
  const slayout = few(["shelf", "moon", "clock", "bare", "greet", "board", "card"].map(k => [k, s("layout_" + k)]), () => get("moon.start.layout") || "shelf", v => set("moon.start.layout", v));
  watch("sidebar.position_start", side.show);
  watch("sidebar.visibility", rail.show);
  watch("moon.start.layout", slayout.show);
  part("lay", "M3 4.5h14v11H3z|M7.5 4.5v11", row(s("side"), "", side), row(s("rail"), "", rail), slide("moon.bar.width", s("barw"), "", 420, 1400, 20, v => v + " px"), slide("moon.gap", s("gap"), "", 0, 24, 1, v => v + " px"),
    row(s("slayout"), "", slayout), tick("moon.start.moon", s("smoon")), tick("moon.start.sites", s("ssites")), tick("moon.start.icons", s("sicons"), s("siconsS")),
    tick("moon.palette", s("palette"), s("paletteS")), tick("moon.glance.external", s("glanceExt"), s("glanceExtS")),
    row(s("bare"), s("bareS"), E("button.do", { onclick: () => mod("card").bare(top) }, s("open"))), tick("moon.get.handoff", s("getOn"), s("getOnS")), tick("moon.sent.on", s("sentOn"), s("sentOnS")));
}

/* ── shield ── */
{
  const say = E("p.say"), fetchNow = E("button.do", { onclick: () => shield.update(true) }, s("fetch"));
  const n = v => v.toLocaleString();
  const show = async () => {
    const x = shield.status, at = x.at ? new Date(x.at).toLocaleString(undefined, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : s("none");
    fetchNow.disabled = x.busy;
    say.textContent = x.busy ? s("busy") : x.error ? s("bad", x.error) : s("did", n(await shield.total()), n(x.rules), at);
  };
  part("shield", "M10 2.5 16 5v4.6c0 3.7-2.5 6.4-6 7.9-3.5-1.5-6-4.2-6-7.900V5Z", say, tick("moon.shield.on", s("on")), ...["ads", "trackers", "danger", "walls"].map(k => tick("moon.shield." + k, s(k))), tick("moon.shield.popups", s("popups"), s("popupsS")),
    row(s("fetch"), s("fetchS"), fetchNow), row(s("mine"), s("mineS"), write("moon.shield.rules", "", 4, "||reklam.example^"), true));
  addEventListener("unload", shield.onStatus(show), { once: true });
  show();
}

/* ── safety ── */
{
  const DNS = [["https://dns.quad9.net/dns-query", "Quad9", "9.9.9.9"], ["https://mozilla.cloudflare-dns.com/dns-query", "Cloudflare", "1.1.1.1"], ["https://base.dns.mullvad.net/dns-query", "Mullvad", "194.242.2.4"], ["", s("dns0"), ""]];
  const dns = few(DNS.map(([u, n]) => [u, n]), () => (get("network.trr.mode") === 5 ? "" : get("network.trr.uri")), u => {
    set("network.trr.mode", u ? 2 : 5);
    if (u) { set("network.trr.uri", u); set("network.trr.bootstrapAddr", DNS.find(d => d[0] === u)[2]); }
  });
  watch("network.trr.uri", dns.show);
  watch("network.trr.mode", dns.show);
  part("safe", "M5.5 9V6.800a4.5 4.5 0 0 1 9 0V9|M4 9h12v8H4z", tick("moon.guard.on", s("guard"), s("guardS")), tick("dom.security.https_only_mode", s("https"), s("httpsS")), tick("privacy.fingerprintingProtection", s("finger"), s("fingerS")), row(s("dns"), s("dnsS"), dns));
}

/* ── tunnel ── */
{
  const T = mod("tunnel"), S = mod("spaces"), say = E("output"), bar = E("i"), up = E("div.torbar", {}, bar);
  const go = E("button.do", { onclick: () => T.warm().catch(() => {}) }, s("torStart")), stop = E("button.do", { onclick: () => T.cut() }, s("torStop"));
  const check = E("button.do", { onclick: () => {
    const sp = S.spaces().list.find(x => x.way === "tor");
    if (sp) { S.go(top, sp.id); top.gBrowser.selectedTab = S.openIn(top, sp.id, "https://check.torproject.org/"); }
  } }, s("torCheck"));
  const show = st => {
    const k = st.failed ? "torFailed" : st.tor < 0 ? "torOff" : st.tor < 100 ? "torStarting" : "torReady";
    say.textContent = s(k, st.failed || pc(Math.max(0, st.tor)));
    up.toggleAttribute("on", st.tor >= 0 && !st.failed);
    bar.style.transform = `scaleX(${Math.max(0.02, st.tor / 100)})`;
    go.hidden = st.tor >= 0 && !st.failed;
    stop.hidden = !go.hidden;
    check.disabled = st.tor < 100 || !S.spaces().list.some(x => x.way === "tor");
  };
  T.onTunnel(show);
  const vpnBanner = E("p.say", { hidden: true }, s("vpnActive"));
  const vpnWay = few([["tor", s("torIs")], ["tunnel", s("proxy")]], () => get("moon.vpn.way") || "tor", v => set("moon.vpn.way", v));
  const syncVpn = () => {
    vpnWay.show();
    vpnBanner.hidden = !get("moon.vpn.on");
  };
  watch("moon.vpn.on", syncVpn);
  watch("moon.vpn.way", syncVpn);
  const ways = E("div.ways");
  const list = () => ways.replaceChildren(...S.spaces().list.map(sp => row(sp.name, "", few([["", s("direct")], ["tunnel", s("tunnel")], ["tor", s("torIs")]], () => S.spaceOf(sp.id).way, v => { if (!v && !mod("card").mayGoOut(top, sp.id)) return; S.change(sp.id, { way: v }); list(); show(T.state); }))));
  S.onSpaces(list);
  list();
  const own = write("moon.tunnel.proxy", "", 0, "socks5://ad:parola@sunucu.example:1080"), ok = E("small.ok");
  const said = () => { const p = T.proxy(); ok.textContent = !get("moon.tunnel.proxy") ? s("proxyNone") : p ? s("proxyOk", p.host, p.port) : s("proxyBad"); ok.toggleAttribute("bad", !!get("moon.tunnel.proxy") && !p); };
  watch("moon.tunnel.proxy", said);
  said();
  part("tunnel", "M3 16.5V10a7 7 0 0 1 14 0v6.5|M7 16.5V11a3 3 0 0 1 6 0v5.5|M2 16.5h16", row(s("torIs"), "", say), up, E("div.acts", {}, check, go, stop),
    tick("moon.vpn.on", s("vpnAll"), s("vpnAllS")), row(s("vpnWay"), "", vpnWay), vpnBanner,
    E("h2", {}, s("ways")), E("p.small", {}, s("waysS")), ways, row(s("proxy"), s("proxyS"), own, true), ok, E("p.say", {}, s("honest")));
  show(T.state);
}

/* ── memory ── */
{
  const say = E("p.say"), bar = E("i"), done = E("small"), now = E("button.do", { onclick: async () => { now.disabled = true; const r = await mod("bridge").answers.rest(); done.textContent = s("freed", r.tabs, Math.round(r.freed / 1048576)); now.disabled = false; show(); } }, s("restnow"));
  const show = async () => {
    if (document.hidden) return;
    const m = await rest.memory(), all = mod("window").windows().flatMap(w => [...w.gBrowser.tabs]), mb = Math.round(m.total / 1048576);
    say.textContent = s("now", mb.toLocaleString(), m.processes, all.filter(t => !t.hasAttribute("pending")).length, all.length);
    bar.style.transform = `scaleX(${Math.min(1, mb / (get("moon.rest.budget") || 4000))})`;
  };
  part("mem", "M4 6.500h12v7H4z|M7 6.500V4M10 6.500V4M13 6.500V4M7 16v-2.500M10 16v-2.500M13 16v-2.5", E("div", { id: "glass" }, bar), say, tick("moon.rest.on", s("reston")), slide("moon.rest.minutes", s("after"), "", 2, 120, 1, v => s("minutes", v)), slide("moon.rest.budget", s("budget"), s("budgetS"), 0, 8000, 100, v => (v ? v.toLocaleString() + " MB" : s("nolimit"))),
    row(s("keep"), s("keepS"), write("moon.rest.keep", "", 0, "mail.example.com")), E("div.row", {}, E("span", {}, done), now));
  show();
  const id = setInterval(show, 3000);
  addEventListener("unload", () => clearInterval(id), { once: true });
}

/* ── moving in ── */
{
  const M = mod("bring"), box = E("div");
  part("bring", "M3.5 10h9|M9 6.500 12.500 10 9 13.500|M12.500 3.500h4v13h-4",
    box, row(s("bringOthers"), s("bringOthersS"), E("button.do", { onclick: () => M.others(top) }, s("choose"))));
  M.family().then(l => box.replaceChildren(...l.map(p => {
    const b = E("button.do", { onclick: async () => {
      b.disabled = true;
      b.textContent = s("bringing");
      try {
        const n = await M.bring(p.path);
        b.textContent = s("brought", n.marks.toLocaleString(), n.pages.toLocaleString());
      } catch (e) {
        console.error("moon: bring", e);
        b.textContent = s("bringBad");
        b.disabled = false;
      }
    } }, s("bringDo"));
    return row(p.name, s("bringS"), b);
  })));
}

/* ── about ── */
{
  const open = u => top.openTrustedLinkIn(u, "tab"), src = E("a.out", { href: "https://archive.mozilla.org/pub/firefox/releases/" + ENGINE + "/source/" }, "archive.mozilla.org");
  src.addEventListener("click", e => { e.preventDefault(); open(src.href); });
  const [a, b] = s("credit1", "\u0000").split("\u0000");
  part("about", "M10 2.500a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15|M10 9v5M10 6.300v.1", row(s("engine"), "", E("output", {}, `Firefox ${ENGINE}`)), row(s("more"), s("moreS"), E("button.do", { onclick: () => open("about:preferences") }, s("open"))), row(s("licences"), "", E("button.do", { onclick: () => open("about:license") }, s("open"))), E("div", { id: "credits" }, E("p", {}, a, src, b), E("p", {}, s("credit2")), E("p", {}, s("credit3"))));
}

/* where one is */
const spot = new IntersectionObserver(() => {
  const here = parts.findLast(([p]) => p.getBoundingClientRect().top < innerHeight * 0.4) ?? parts[0];
  for (const [p, a] of parts) p === here[0] ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current");
}, { threshold: [0, 0.1, 0.3, 0.6, 1], rootMargin: "0px 0px -50% 0px" });
for (const [p] of parts) spot.observe(p);
addEventListener("scroll", () => parts.length && spot.takeRecords(), { passive: true });
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
