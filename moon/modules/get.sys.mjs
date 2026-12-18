/**
 * Downloads go to MoonGet when it is installed (`moon.get.handoff`, on by default): it downloads with many connections, resumes
 * after a restart, and the notch shows its progress ring. The page's cookies, the page itself (referer) and the browser's name go
 * along, without which some sites refuse. What MoonGet will not take, the browser downloads itself as before.
 *
 * Not handed over: a private window's downloads (MoonGet keeps a list), what is not http(s) (blob:, data:, a page's own saves),
 * and a .torrent file, which the browser saves and then gives to MoonGet as a torrent. magnet: links open in MoonGet directly.
 */
import { sharedDir } from "resource://moon/look.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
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

/** Whether a download is one MoonGet should take. Pure. */
export function handsOver(d) {
  const url = d?.url ?? "";
  if (!/^https?:/i.test(url) || d.isPrivate) return false;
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
  const exe = await moonget();
  if (!exe) return;
  // stopped at once (nothing is fetched twice); started again below if MoonGet does not take it
  await d.cancel();
  const referer = src.referrerInfo?.originalReferrer?.spec ?? "";
  const msg = { type: "add", url: src.url, name: info.name || null, referer: referer || null, cookie: cookiesFor(src.url, src.loadingPrincipal?.originAttributes) || null, userAgent: Cc["@mozilla.org/network/protocol;1?name=http"].getService(Ci.nsIHttpProtocolHandler).userAgent };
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
  if (!/\.torrent$/i.test(path) || d.source?.isPrivate || !Services.prefs.getBoolPref(PREF, true)) return;
  torrents.add(d);
  const exe = await moonget();
  if (exe) await lazy.Subprocess.call({ command: exe, arguments: [path] }).catch(e => console.warn("moon: MoonGet", e));
}

export async function start() {
  // magnet: links go to the program Windows has for them (MoonGet registers itself), without asking each time
  if (await moonget()) {
    Services.prefs.getDefaultBranch("").setBoolPref("network.protocol-handler.external.magnet", true);
    Services.prefs.getDefaultBranch("").setBoolPref("network.protocol-handler.warn-external.magnet", false);
  }
  const list = await lazy.Downloads.getList(lazy.Downloads.ALL);
  await list.addView({ onDownloadAdded: d => void added(d).catch(e => console.error("moon: get", e)), onDownloadChanged: d => void changed(d).catch(e => console.error("moon: get", e)) });
}
