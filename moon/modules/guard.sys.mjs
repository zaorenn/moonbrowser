/**
 * The guard: looks at the address when a page asks for a password, and says so when it only looks like a site the user knows. Worked out
 * on this PC, from its own history and saved sign-ins and the names thieves like best; nothing is asked of anybody.
 */
import { t } from "resource://moon/text.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, { PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs" });

/** Names worth imitating, whether or not the user has been there. */
const KNOWN = `google.com youtube.com gmail.com facebook.com instagram.com whatsapp.com twitter.com x.com microsoft.com live.com outlook.com office.com apple.com icloud.com amazon.com amazon.com.tr
paypal.com netflix.com spotify.com steampowered.com steamcommunity.com epicgames.com discord.com twitch.tv github.com gitlab.com linkedin.com reddit.com tiktok.com telegram.org dropbox.com adobe.com binance.com coinbase.com
btcturk.com paribu.com turkiye.gov.tr gib.gov.tr ptt.gov.tr ziraatbank.com.tr isbank.com.tr garantibbva.com.tr akbank.com yapikredi.com.tr halkbank.com.tr vakifbank.com.tr qnb.com.tr denizbank.com teb.com.tr ing.com.tr enpara.com papara.com
hepsiburada.com trendyol.com n11.com sahibinden.com letgo.com getir.com yemeksepeti.com turkcell.com.tr vodafone.com.tr turktelekom.com.tr eksisozluk.com`.split(/\s+/);

/* letters of other scripts, and signs, that an eye takes for a Latin one */
const LOOKS = { а: "a", ɑ: "a", α: "a", ь: "b", в: "b", с: "c", ϲ: "c", ԁ: "d", е: "e", ё: "e", є: "e", ε: "e", ɡ: "g", ց: "g", һ: "h", н: "h", і: "i", ї: "i", ι: "i", ı: "i", ӏ: "l", ⅼ: "l", ј: "j", к: "k", κ: "k", м: "m", ո: "n", п: "n", η: "n", о: "o", ο: "o", σ: "o", օ: "o", р: "p", ρ: "p", ԛ: "q", г: "r", ѕ: "s", т: "t", τ: "t", ս: "u", υ: "u", ц: "u", ѵ: "v", ν: "v", ԝ: "w", ω: "w", х: "x", χ: "x", у: "y", γ: "y", ᴢ: "z", 0: "o", 1: "l", 3: "e", 5: "s", $: "s", "@": "a" };
export const skeleton = s => [...s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")].map(c => LOOKS[c] ?? c).join("").replaceAll("rn", "m").replaceAll("vv", "w").replaceAll("cl", "d").replaceAll("i", "l").replaceAll("-", "");

/** How many slips of a finger lie between two words, up to `most`. */
export function slips(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i), pp = null;
  for (let i = 1; i <= a.length; i++) {
    const r = [i];
    for (let j = 1; j <= b.length; j++) {
      r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], pp[j - 2] + 1);
    }
    pp = p;
    p = r;
  }
  return p[b.length];
}

const base = h => {
  try {
    return Services.eTLD.getBaseDomainFromHost(h);
  } catch {
    return h;
  }
};
const shown = h => {
  try {
    return Cc["@mozilla.org/network/idn-service;1"].getService(Ci.nsIIDNService).domainToDisplay(h);
  } catch {
    return h;
  }
};
const stem = d => d.split(".")[0];
/** The letters behind "xn--…" (RFC 3492). */
function unpack(label) {
  if (!label.startsWith("xn--")) return label;
  const s = label.slice(4), cut = s.lastIndexOf("-"), out = cut > 0 ? [...s.slice(0, cut)] : [];
  let n = 128, i = 0, bias = 72;
  for (let at = cut > 0 ? cut + 1 : 0; at < s.length;) {
    const was = i;
    for (let w = 1, k = 36; ; k += 36) {
      const c = s.charCodeAt(at++), d = c >= 97 ? c - 97 : c >= 48 && c < 58 ? c - 22 : 99;
      if (d > 35) return label;
      i += d * w;
      const t = Math.min(26, Math.max(1, k - bias));
      if (d < t) break;
      w *= 36 - t;
    }
    let delta = was ? (i - was) >> 1 : Math.floor(i / 700), k = 0;
    delta += Math.floor(delta / (out.length + 1));
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    if (n > 0x10ffff) return label;
    out.splice(i++, 0, String.fromCodePoint(n));
  }
  return out.join("");
}

/** The site that `host` pretends to be, out of those known; null for one that is what it says. */
export function pretends(host, known) {
  const own = base(host);
  if (known.includes(own)) return null;
  // (the letters behind "xn--" are looked at themselves: what the engine would rather not show is just what this is about)
  const name = unpack(stem(own)), bones = skeleton(name), words = name.split("-");
  const under = host.length > own.length ? host.slice(0, -own.length - 1) : "";
  for (const k of known) {
    const n = stem(k);
    if (n.length < 4) {
      if (under && (under === k || under.endsWith("." + k))) return k;
      continue;
    }
    if (name === n && own !== k) {
      // the same name under another ending is mostly the same company (google.de); an odd ending is not
      if (/\.(?:zip|mov|top|xyz|click|icu|cfd|sbs|rest|quest|cyou|buzz|tk|ml|ga|cf|gq)$/.test(own)) return k;
      continue;
    }
    if (bones === skeleton(n)) return k;
    if (n.length >= 5 && slips(name, n, 1) === 1 && name.length >= 5) return k;
    if (n.length >= 9 && slips(bones, skeleton(n), 2) <= 2) return k;
    if (words.length > 1 && words.includes(n)) return k;
    if (under && (under === k || under.startsWith(k + ".") || under.endsWith("." + k) || under.includes("." + k + "."))) return k;
  }
  return null;
}

let cache = { at: 0, list: [] };
async function known() {
  if (Date.now() - cache.at < 600000) return cache.list;
  const mine = new Set();
  try {
    const db = await lazy.PlacesUtils.promiseDBConnection();
    for (const r of await db.executeCached("SELECT host FROM moz_origins ORDER BY frecency DESC LIMIT 120")) mine.add(base(r.getResultByName("host").replace(/^www\./, "")));
  } catch {}
  try {
    for (const l of await Services.logins.getAllLogins()) mine.add(base(new URL(l.origin).hostname));
  } catch {}
  cache = { at: Date.now(), list: [...new Set([...mine, ...KNOWN])], mine };
  return cache.list;
}
/** Whether the user is at home there: came back on at least three days, or has a sign-in saved. */
async function home(host) {
  const b = base(host);
  if ((await Services.logins.searchLoginsAsync({ origin: "https://" + host }).catch(() => [])).length) return true;
  const db = await lazy.PlacesUtils.promiseDBConnection();
  const r = await db.executeCached("SELECT COUNT(DISTINCT v.visit_date / 86400000000) AS n FROM moz_historyvisits v JOIN moz_places p ON p.id = v.place_id WHERE p.rev_host LIKE :r", { r: [...b].reverse().join("") + ".%" });
  return r[0].getResultByName("n") >= 3;
}

const fine = new Set();
export async function asked(browser, host) {
  if (!host || !Services.prefs.getBoolPref("moon.guard.on", true) || fine.has(base(host)) || /^[\d.:[\]]+$/.test(host)) return null;
  const all = await known(), like = pretends(host, all.filter(k => k !== base(host)));
  // (the site itself may be among the known ones only because the user was there a minute ago)
  if (!like || KNOWN.includes(base(host)) || (await home(host))) return null;
  warn(browser, host, like);
  return like;
}
function warn(browser, host, like) {
  const w = browser.documentGlobal, box = w.gBrowser.getNotificationBox(browser);
  if (box.getNotificationWithValue("moon-guard")) return;
  box.appendNotification("moon-guard", { label: t("guard", like, shown(base(host))), priority: box.PRIORITY_CRITICAL_HIGH }, [
    { label: t("guardGo", like), callback: () => {
      w.openTrustedLinkIn("https://" + like, "current");
    } },
    { label: t("guardStay"), callback: () => {
      fine.add(base(host));
    } },
  ]);
}

export function start() {
  ChromeUtils.registerWindowActor("MoonGuard", {
    parent: { esModuleURI: "resource://moon/guard-parent.sys.mjs" },
    child: { esModuleURI: "resource://moon/guard-child.sys.mjs", events: { DOMFormHasPassword: {}, DOMInputPasswordAdded: {} } },
    matches: ["http://*/*", "https://*/*"],
    allFrames: true,
    messageManagerGroups: ["browsers"],
    safeForUntrustedWebProcess: true, // (newer engines load nothing into the process of a page that does not say so)
  });
}
