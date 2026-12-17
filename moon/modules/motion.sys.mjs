/**
 * How MoonBrowser moves. Everything on the slab has weight: a stone put in pushes its neighbours aside, a space sinks while the next comes
 * up from under it, a page comes from the side its tab lies on. And the tide: one wave of light that runs over every FoolMoon window
 * on the screen as if they were one surface. Only transform and opacity, so the compositor does it all.
 */
import { onWindow, windows } from "resource://moon/window.sys.mjs";
import { on } from "resource://moon/bridge.sys.mjs";
import { sharedDir } from "resource://moon/look.sys.mjs";

const SPRING = "linear(0,0.035,0.123,0.244,0.378,0.515,0.643,0.757,0.854,0.932,0.991,1.034,1.062,1.077,1.083,1.082,1.076,1.066,1.055,1.044,1.033,1.023,1.014,1.007,1.002,0.998,0.995,0.994,1)";
const SOFT = "cubic-bezier(.2,.7,.3,1)";
const still = w => w.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where every stone lies now; `play` moves each from where it was to where it is. */
function places(w) {
  return new Map(w.gBrowser.visibleTabs.slice(0, 80).map(t => [t, t.getBoundingClientRect()]));
}
function settle(w, was) {
  if (still(w)) return;
  for (const [t, r] of was) {
    if (!t.isConnected || t.hidden || t.closing) continue;
    const n = t.getBoundingClientRect(), dx = r.left - n.left, dy = r.top - n.top;
    if ((!dx && !dy) || Math.abs(dy) > w.innerHeight) continue;
    t.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 420, easing: SPRING });
  }
}

/** The layers change: what was out goes under, what was under comes up, each stone a breath after the one before. */
function strata(w, dir) {
  if (still(w)) return;
  w.gBrowser.visibleTabs.filter(t => !t.pinned).slice(0, 24).forEach((t, i) => {
    t.animate([{ transform: `translateY(${dir * 34}px) scale(.94)`, opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: "none", opacity: 1 }], { duration: 460, delay: i * 18, easing: SPRING, fill: "backwards" });
  });
  page(w, 0, dir * 22);
}
function page(w, dx, dy) {
  if (still(w)) return;
  w.document.getElementById("tabbrowser-tabbox").animate([{ transform: `translate(${dx}px,${dy}px)`, opacity: 0.72 }, { transform: "none", opacity: 1 }], { duration: 300, easing: SOFT });
}

/* ── the tide ── */
let last = 0;
/** Lets a wave out from a point of the screen (in real pixels): every FoolMoon window sees it pass when it gets to it. */
export async function tide(x, y, stone = "") {
  last = Date.now() + 40;
  const v = { x: Math.round(x), y: Math.round(y), at: last, stone, speed: 2.4 };
  windows().forEach(w => wave(w, v));
  await IOUtils.writeUTF8(PathUtils.join(sharedDir(), "tide.json"), JSON.stringify(v));
}
export function wave(w, { x, y, at, stone, speed = 2.4 }) {
  if (still(w) || w.windowState === w.STATE_MINIMIZED) return;
  const k = w.devicePixelRatio, W = w.innerWidth, H = w.innerHeight, cx = x / k - w.mozInnerScreenX, cy = y / k - w.mozInnerScreenY;
  const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([a, b]) => Math.hypot(a - cx, b - cy)));
  const near = Math.hypot(Math.max(-cx, 0, cx - W), Math.max(-cy, 0, cy - H));
  const pace = speed / k, wait = at - Date.now(), size = 2 * far + 400; // (css pixels per millisecond)
  const i = w.document.createElementNS("http://www.w3.org/1999/xhtml", "i");
  i.className = "moon-tide";
  i.style.cssText = `width:${size}px;height:${size}px;left:${cx - size / 2}px;top:${cy - size / 2}px;` + (/^#[0-9a-f]{6}$/i.test(stone) ? `--stone:${stone}` : "");
  const from = Math.max(near, 1) / (size / 2);
  w.document.body.append(i);
  i.animate([{ transform: `scale(${from})`, opacity: 1 }, { opacity: 0.85, offset: 0.6 }, { transform: "scale(1)", opacity: 0 }], { duration: Math.max(240, (size / 2 - near) / pace), delay: Math.max(0, wait + near / pace), easing: "linear", fill: "backwards" })
    .finished.catch(() => {}).then(() => i.remove());
}

export function start() {
  on("shared", async () => {
    try {
      const v = JSON.parse(await IOUtils.readUTF8(PathUtils.join(sharedDir(), "tide.json")));
      if (!(v.at > last) || v.at < Date.now() - 400) return;
      last = v.at;
      windows().forEach(w => wave(w, v));
    } catch {}
  });
  onWindow(w => {
    const tabs = w.gBrowser.tabContainer;
    w.moon.motion = { strata: d => strata(w, d), page: (x, y) => page(w, x, y), places: () => places(w), settle: was => settle(w, was) };
    let was = null, then = null;
    const keep = () => {
      if (was) return;
      was = then ?? places(w);
      w.requestAnimationFrame(() => {
        settle(w, was);
        was = null;
        then = null;
      });
    };
    tabs.addEventListener("TabClose", () => keep());
    tabs.addEventListener("TabOpen", e => {
      const t = e.target;
      if (still(w)) return;
      w.requestAnimationFrame(() => t.hidden || t.animate([{ transform: "translateY(-10px) scale(.9)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, easing: SPRING }));
    });
    let at = w.gBrowser.selectedTab;
    tabs.addEventListener("TabSelect", e => {
      const t = e.target, old = at;
      at = t;
      if (!old?.isConnected || old.closing || t.getAttribute("moon-space") !== old.getAttribute("moon-space")) return;
      const a = old.getBoundingClientRect(), b = t.getBoundingClientRect();
      if (a.width && b.width) page(w, 0, Math.sign(b.top - a.top) * 12 || Math.sign(b.left - a.left) * 12);
    });
  });
}
