/**
 * Downloads go to MoonGet when it is installed (`moon.get.handoff`, on by default): it downloads with many connections, resumes
 * after a restart, and the notch shows its progress ring. The page's cookies, the page itself (referer) and the browser's name go
 * along, without which some sites refuse. What MoonGet will not take, the browser downloads itself as before.
 *
 * Not handed over: a private window's downloads and those of a space that forgets (MoonGet keeps a list), what goes out another way
 * (Tor, a proxy, the VPN: MoonGet knows only the direct one), the answer to a form (asked for again it would be another), what is not
 * http(s) (blob:, data:, a page's own saves), and a .torrent file, which the browser saves and then gives to MoonGet as a torrent.
 * magnet: links open in MoonGet once the site was allowed to; never from a page that went out another way.
 *
 * A download does not always say which page it is from. So the requests one can come of are noted as they go out, and one that cannot be
 * told stays with the browser.
 */
import { sharedDir } from "resource://moon/look.sys.mjs";
import { hushed } from "resource://moon/spaces.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";
import { wayOf } from "resource://moon/tunnel.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
});

const PREF = "moon.get.handoff";

/** MoonGet's program, from the family's list of apps; null when it is not installed. */
export async function moonget() {
  try {
    const text = await IOUtils.readUTF8(PathUtils.join(sharedDir(), "apps.json"));
    const exe = JSON.parse(text.replace(/^\uFEFF/, ""))?.moonget?.exe;
    return exe && (await IOUtils.exists(exe)) ? exe : null;
  } catch {
    return null;
  }
}

/** Whether what is done in this jar goes out as the PC does and may stand in MoonGet's list. */
const open = (jar, priv = false) => !priv && !hushed(jar) && !wayOf(jar);

/** Requests a download can come of: address → { jars, posted, at }. */
const asked = new Map(), KEPT = 200, KINDS = new Set([Ci.nsIContentPolicy.TYPE_DOCUMENT, Ci.nsIContentPolicy.TYPE_SUBDOCUMENT, Ci.nsIContentPolicy.TYPE_SAVEAS_DOWNLOAD, Ci.nsIContentPolicy.TYPE_OTHER, Ci.nsIContentPolicy.TYPE_IMAGE, Ci.nsIContentPolicy.TYPE_MEDIA]);
const bare = u => String(u ?? "").replace(/#.*$/, "");
const note = {
  observe(subject) {
    try {
      const ch = subject.QueryInterface(Ci.nsIHttpChannel), li = ch.loadInfo;
      if (!li || !KINDS.has(li.externalContentPolicyType)) return;
      const url = ch.URI.specIgnoringRef, was = asked.get(url), x = { jars: new Set(was?.jars), posted: ch.requestMethod !== "GET", at: Date.now() };
      x.jars.add(li.originAttributes?.userContextId ?? 0);
      asked.delete(url);
      asked.set(url, x);
      if (asked.size > KEPT) asked.delete(asked.keys().next().value);
    } catch {}
  },
};
/** What is known of a download's request; waited for a moment, since the download can be told before its request went out. */
async function known(url) {
  for (let i = 0; i < 30; i++) {
    const x = asked.get(bare(url));
    if (x) return x;
    await new Promise(r => lazy.setTimeout(r, 50));
  }
  return null;
}

/** The jars a download can be from, or null when nothing is known of it. */
export const jarsOf = async url => (/^https?:/i.test(url ?? "") ? (await known(url))?.jars ?? null : null);

/** Whether a download is one MoonGet should take. Pure. */
export function handsOver(d) {
  const url = d?.url ?? "";
  if (!/^https?:/i.test(url) || d.isPrivate || d.posted) return false;
  if (/\.torrent($|[?#])/i.test(url) || /\.torrent$/i.test(d.name ?? "")) return false;
  return true;
}

/** The cookies the site would get for this address, as one Cookie header. */
function cookiesFor(url, originAttributes) {
  try {
    const u = Services.io.newURI(url);
    return Services.cookies
      .getCookiesFromHost(u.host, originAttributes ?? {})
      .filter(c => (!c.isSecure || u.schemeIs("https")) && u.pathQueryRef.startsWith(c.path) && (c.expiry === 0 || c.expiry * 1000 > Date.now()))
      .map(c => `${c.name}=${c.value}`)
      .join("; ");
  } catch {
    return "";
  }
}

/** One message to MoonGet's host (`moonget --native-host`): its length (4 bytes, little-endian), then JSON; the same back. */
async function tell(exe, msg) {
  const body = new TextEncoder().encode(JSON.stringify(msg));
  const head = new Uint8Array(4);
  new DataView(head.buffer).setUint32(0, body.length, true);
  const proc = await lazy.Subprocess.call({ command: exe, arguments: ["--native-host"], stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  await proc.stdin.write(head);
  await proc.stdin.write(body);
  let got = new Uint8Array(0);
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const chunk = await proc.stdout.read();
    if (!chunk || !chunk.byteLength) break;
    const next = new Uint8Array(got.length + chunk.byteLength);
    next.set(got);
    next.set(new Uint8Array(chunk), got.length);
    got = next;
    if (got.length >= 4) {
      const n = new DataView(got.buffer).getUint32(0, true);
      if (got.length >= 4 + n) {
        await proc.stdin.close();
        return JSON.parse(new TextDecoder().decode(got.slice(4, 4 + n)));
      }
    }
  }
  await proc.stdin.close().catch(() => {});
  proc.kill();
  return { ok: false, error: "no answer" };
}

const seen = new WeakSet(), torrents = new WeakSet();

async function added(d) {
  // (the list also brings back the downloads of earlier sessions: only one that starts now is ours)
  if (seen.has(d) || d.stopped || d.succeeded) return;
  seen.add(d);
  if (!Services.prefs.getBoolPref(PREF, true)) return;
  const src = d.source ?? {};
  const info = { url: src.url, isPrivate: !!src.isPrivate, name: d.target?.path?.split(/[\\/]/).pop() ?? "" };
  if (!handsOver(info)) return;
  const at = await known(src.url), jars = new Set(at?.jars);
  if (src.userContextId) jars.add(src.userContextId);
  // (started again by the browser, by hand or after a break, it goes out the way it came)
  const jar = src.userContextId || [...jars].find(j => j) || 0;
  if (jar && !src.userContextId) src.userContextId = jar;
  if (!at || jars.size > 1 || !open(jar) || !handsOver({ ...info, posted: at.posted })) return;
  const exe = await moonget();
  if (!exe || d.stopped || d.succeeded) return;
  // a folder chosen for this one download: a MoonGet that cannot be told leaves it to the browser
  const dir = PathUtils.parent(d.target.path), chosen = dir !== (await lazy.Downloads.getPreferredDownloadsDirectory());
  if (chosen && !(await tell(exe, { type: "ping" }).catch(() => null))?.can?.includes("dir")) return;
  if (d.stopped || d.succeeded) return;
  // stopped at once (nothing is fetched twice); started again below if MoonGet does not take it
  await d.cancel();
  const referer = src.referrerInfo?.originalReferrer?.spec ?? "";
  const msg = { type: "add", url: src.url, name: info.name || null, referer: referer || null, cookie: cookiesFor(src.url, { userContextId: jar }) || null, wait: true, ...(chosen ? { dir } : {}), userAgent: Cc["@mozilla.org/network/protocol;1?name=http"].getService(Ci.nsIHttpProtocolHandler).userAgent };
  let r;
  try {
    r = await tell(exe, msg);
  } catch (e) {
    r = { ok: false, error: String(e) };
  }
  if (r?.ok) {
    const list = await lazy.Downloads.getList(lazy.Downloads.ALL);
    await list.remove(d);
    await d.finalize(true).catch(() => {});
  } else {
    console.warn("moon: MoonGet did not take the download, the browser keeps it:", r?.error);
    await d.start().catch(() => {});
  }
}

/** A .torrent the browser saved goes to MoonGet as a torrent. */
async function changed(d) {
  if (!d.succeeded || torrents.has(d) || !seen.has(d)) return;
  const path = d.target?.path ?? "";
  // (a torrent goes out directly and shows the address: one that came through Tor stays the file it is)
  const jar = d.source?.userContextId || [...((await known(d.source?.url))?.jars ?? [-1])].find(j => j) || 0;
  if (!/\.torrent$/i.test(path) || jar < 0 || !open(jar, d.source?.isPrivate) || !Services.prefs.getBoolPref(PREF, true)) return;
  torrents.add(d);
  const exe = await moonget();
  if (exe) await lazy.Subprocess.call({ command: exe, arguments: [path] }).catch(e => console.warn("moon: MoonGet", e));
}

/** Says why a torrent link was not opened. */
function stopped(bc) {
  const b = bc?.top?.embedderElement, w = b?.documentGlobal ?? b?.ownerGlobal;
  if (!w?.gBrowser) return;
  const box = w.gBrowser.getNotificationBox(b);
  box.getNotificationWithValue("moon-magnet") ?? box.appendNotification("moon-magnet", { label: t("magnetTor"), priority: box.PRIORITY_WARNING_MEDIUM }, []);
}

export async function start() {
  Services.obs.addObserver(note, "http-on-opening-request");
  // magnet: links go to the program Windows has for them (MoonGet registers itself), after the site was allowed to open them once
  if (await moonget()) Services.prefs.getDefaultBranch("").setBoolPref("network.protocol-handler.external.magnet", true);
  const { nsContentDispatchChooser: C } = ChromeUtils.importESModule("resource://gre/modules/ContentDispatchChooser.sys.mjs"), was = C.prototype.handleURI;
  C.prototype.handleURI = async function (handler, uri, principal, bc, ...more) {
    const oa = principal?.originAttributes ?? bc?.originAttributes;
    if (uri?.schemeIs("magnet") && wayOf(oa?.userContextId ?? 0, !!oa?.privateBrowsingId)) return stopped(bc);
    return was.call(this, handler, uri, principal, bc, ...more);
  };
  const list = await lazy.Downloads.getList(lazy.Downloads.ALL);
  await list.addView({ onDownloadAdded: d => void added(d).catch(e => console.error("moon: get", e)), onDownloadChanged: d => void changed(d).catch(e => console.error("moon: get", e)) });
}
