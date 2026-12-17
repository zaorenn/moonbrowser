/**
 * Live walls of our own, drawn on a small canvas and stretched: a quarter of the screen across, five frames a second (the motion is slow),
 * and none at all while the page is not seen, motion is turned down, or no one has touched it for two minutes. Nothing here is anyone else's picture.
 */
const LOOKS = {
  // a night sky: a deep wash, slow stars and the glow of a moon that is not there yet
  moonlit(c, w, h, s, stars) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#07080d");
    g.addColorStop(0.6, "#12131c");
    g.addColorStop(1, "#1c1416");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const gx = w * (0.72 + Math.sin(s / 90) * 0.04), gy = h * (0.26 + Math.cos(s / 110) * 0.03), r = Math.max(w, h) * 0.42;
    const glow = c.createRadialGradient(gx, gy, 0, gx, gy, r);
    glow.addColorStop(0, "rgba(236,226,214,.20)");
    glow.addColorStop(0.35, "rgba(200,70,62,.06)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    for (const st of stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(s / st.t + st.p));
      c.fillStyle = `rgba(240,236,230,${(a * st.b).toFixed(3)})`;
      c.fillRect((st.x * w + s * st.v) % w, st.y * h, st.z, st.z);
    }
  },
  // the tide: slow lines of light rolling over dark water
  tide(c, w, h, s) {
    c.fillStyle = "#0b0c10";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) {
      const y0 = h * (0.35 + k * 0.075), amp = h * (0.02 + k * 0.004);
      c.beginPath();
      for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, y0 + Math.sin(x / (w / 3.2) + s / (38 - k * 2) + k) * amp + Math.sin(x / (w / 7) - s / 61) * amp * 0.4);
      c.strokeStyle = `rgba(${k % 3 ? "236,226,214" : "214,74,64"},${(0.05 + k * 0.012).toFixed(3)})`;
      c.lineWidth = 1 + k * 0.15;
      c.stroke();
    }
  },
};
export const KINDS = Object.keys(LOOKS);

/** Draws the wall `kind` into `canvas` until `stop()` is called; still when motion is turned down. */
export function live(canvas, kind) {
  const look = LOOKS[kind];
  if (!look) return () => {};
  const c = canvas.getContext("2d", { alpha: false }), still = matchMedia("(prefers-reduced-motion: reduce)");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stars = Array.from({ length: 140 }, () => ({ x: rnd(), y: rnd() * 0.8, z: rnd() < 0.85 ? 1 : 2, b: 0.4 + rnd() * 0.6, t: 20 + rnd() * 60, p: rnd() * 6, v: 0.01 + rnd() * 0.03 }));
  const STEP = 200, REST = 120000;
  let raf = 0, last = 0, s = 0, touched = performance.now();
  const fit = () => {
    canvas.width = Math.ceil(innerWidth / 4);
    canvas.height = Math.ceil(innerHeight / 4);
  };
  // a timer, not animation frames: those would wake the whole window sixty times a second to draw five
  const frame = () => {
    raf = 0;
    const now = performance.now();
    s += (now - last) / 1000 * 4;
    last = now;
    look(c, canvas.width, canvas.height, s, stars);
    if (awake() && now - touched < REST) raf = setTimeout(frame, STEP);
  };
  const awake = () => !still.matches && document.visibilityState === "visible";
  const wake = () => {
    touched = performance.now();
    if (!raf && awake()) {
      last = performance.now() - STEP;
      raf = setTimeout(frame, 0);
    }
  };
  fit();
  look(c, canvas.width, canvas.height, 0, stars);
  wake();
  addEventListener("resize", fit);
  document.addEventListener("visibilitychange", wake);
  for (const e of ["pointermove", "keydown", "wheel"]) addEventListener(e, wake, { passive: true });
  return () => {
    for (const e of ["pointermove", "keydown", "wheel"]) removeEventListener(e, wake);
    clearTimeout(raf);
    raf = -1;
    removeEventListener("resize", fit);
    document.removeEventListener("visibilitychange", wake);
  };
}
/** Whether the wall is moving now (for the tests). */
export const moving = () => document.visibilityState === "visible" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
