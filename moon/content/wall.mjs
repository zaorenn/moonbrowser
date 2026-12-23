/**
 * Live walls of our own, drawn on a small canvas and stretched: a quarter of the screen across, five frames a second (the motion is slow),
 * and none at all while the page is not seen, motion is turned down, or no one has touched it for a while: each picture has the window behind
 * every pane of glass drawn anew. Nothing here is anyone else's picture.
 */
const LOOKS = {
  // silk: great soft lights of colour drifting slowly over one another, as on a phone's lock screen
  silk(c, w, h, s, _stars, light) {
    c.fillStyle = light ? "#f8f1ec" : "#0d0709";
    c.fillRect(0, 0, w, h);
    const blobs = light
      ? [["247,190,184", 0.9], ["226,206,240", 0.85], ["252,222,196", 0.8], ["214,226,246", 0.7], ["240,168,160", 0.55]]
      : [["178,18,42", 0.75], ["82,28,92", 0.7], ["210,84,46", 0.45], ["28,40,84", 0.65], ["120,10,30", 0.6]];
    for (const [k, [rgb, a]] of blobs.entries()) {
      const x = w * (0.5 + 0.38 * Math.sin(s / (47 + k * 13) + k * 1.9)), y = h * (0.5 + 0.36 * Math.cos(s / (59 + k * 11) + k * 2.7));
      const r = Math.max(w, h) * (0.42 + 0.08 * Math.sin(s / 33 + k));
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
  },
  // dusk: the sky just after the sun has gone, its light turning slowly round the horizon
  dusk(c, w, h, s, stars, light) {
    const g = c.createLinearGradient(0, 0, 0, h);
    for (const [at, dark, pale] of [[0, "#0b0a18", "#e9e6f3"], [0.55, "#3a1630", "#f6dcd8"], [0.82, "#a8323a", "#fbd2b8"], [1, "#e2733e", "#fde7c9"]]) g.addColorStop(at, light ? pale : dark);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const x = w * (0.5 + 0.3 * Math.sin(s / 120)), glow = c.createRadialGradient(x, h * 1.05, 0, x, h * 1.05, h * 0.9);
    glow.addColorStop(0, light ? "rgba(255,236,214,.9)" : "rgba(255,170,110,.45)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    if (!light) for (const st of stars.slice(0, 50)) {
      const a = (0.3 + 0.7 * Math.abs(Math.sin(s / st.t + st.p))) * st.b * 0.7;
      c.fillStyle = `rgba(240,236,230,${a.toFixed(3)})`;
      c.fillRect(st.x * w, st.y * h * 0.5, 1, 1);
    }
  },
  // a night sky: a deep wash, slow stars and the glow of a moon that is not there yet
  // (in a light theme: a pale dawn, the stars become slow motes of dust)
  moonlit(c, w, h, s, stars, light) {
    const g = c.createLinearGradient(0, 0, 0, h);
    for (const [at, dark, pale] of [[0, "#07080d", "#ece8ef"], [0.6, "#12131c", "#f3efea"], [1, "#1c1416", "#f6e9e4"]]) g.addColorStop(at, light ? pale : dark);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const gx = w * (0.72 + Math.sin(s / 90) * 0.04), gy = h * (0.26 + Math.cos(s / 110) * 0.03), r = Math.max(w, h) * 0.42;
    const glow = c.createRadialGradient(gx, gy, 0, gx, gy, r);
    glow.addColorStop(0, light ? "rgba(255,255,255,.85)" : "rgba(236,226,214,.20)");
    glow.addColorStop(0.35, light ? "rgba(214,74,64,.07)" : "rgba(200,70,62,.06)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    for (const st of stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(s / st.t + st.p));
      c.fillStyle = light ? `rgba(70,58,56,${(a * st.b * 0.22).toFixed(3)})` : `rgba(240,236,230,${(a * st.b).toFixed(3)})`;
      c.fillRect((st.x * w + s * st.v) % w, st.y * h, st.z, st.z);
    }
  },
  // the tide: slow lines of light rolling over dark water
  tide(c, w, h, s, _stars, light) {
    c.fillStyle = light ? "#f4f1ee" : "#0b0c10";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) {
      const y0 = h * (0.35 + k * 0.075), amp = h * (0.02 + k * 0.004);
      c.beginPath();
      for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, y0 + Math.sin(x / (w / 3.2) + s / (38 - k * 2) + k) * amp + Math.sin(x / (w / 7) - s / 61) * amp * 0.4);
      c.strokeStyle = `rgba(${k % 3 ? (light ? "60,52,50" : "236,226,214") : "214,74,64"},${((0.05 + k * 0.012) * (light ? 1.4 : 1)).toFixed(3)})`;
      c.lineWidth = 1 + k * 0.15;
      c.stroke();
    }
  },
  // the aurora: slow curtains of red and silver light hanging over the dark
  aurora(c, w, h, s, _stars, light) {
    c.fillStyle = light ? "#f5f2f0" : "#08080c";
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = light ? "multiply" : "lighter";
    for (let k = 0; k < 5; k++) {
      const hue = k % 2 ? (light ? "120,110,130" : "196,206,222") : (light ? "214,74,64" : "200,40,52");
      const a = light ? 0.16 : 0.22 - k * 0.025, top = h * (0.08 + k * 0.05), deep = h * (0.42 + k * 0.04);
      for (let x = 0; x < w; x += 2) {
        const y = top + Math.sin(x / (w / (2.2 + k * 0.4)) + s / (52 + k * 9) + k * 1.7) * h * 0.06 + Math.sin(x / (w / 9) - s / 37) * h * 0.012;
        const g = c.createLinearGradient(0, y, 0, y + deep);
        const glow = a * (0.55 + 0.45 * Math.sin(x / (w / 5) + s / (29 + k * 5) + k));
        g.addColorStop(0, `rgba(${hue},0)`);
        g.addColorStop(0.12, `rgba(${hue},${glow.toFixed(3)})`);
        g.addColorStop(1, `rgba(${hue},0)`);
        c.fillStyle = g;
        c.fillRect(x, y, 2, deep);
      }
    }
    c.globalCompositeOperation = "source-over";
  },
  // dunes: layers of sand under a low light that wanders slowly along their ridges
  dune(c, w, h, s, _stars, light) {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, light ? "#f6efe8" : "#0c0b0e");
    sky.addColorStop(1, light ? "#f1e3d8" : "#1a1214");
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    const sun = w * (0.3 + 0.4 * ((Math.sin(s / 140) + 1) / 2));
    for (let k = 0; k < 5; k++) {
      const base = h * (0.5 + k * 0.11), amp = h * (0.05 + k * 0.012), t = k / 4;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, base - Math.abs(Math.sin(x / (w / (1.6 + k * 0.5)) + k * 2.1 + s / (400 + k * 60))) * amp);
      c.lineTo(w, h);
      c.closePath();
      const g = c.createLinearGradient(sun - w * 0.5, 0, sun + w * 0.5, 0);
      const lit = light ? [236 - t * 40, 222 - t * 52, 212 - t * 60] : [44 - t * 22, 30 - t * 16, 32 - t * 16];
      const dim = lit.map(v => v * (light ? 0.92 : 0.6));
      g.addColorStop(0, `rgb(${dim})`);
      g.addColorStop(0.5, `rgb(${lit})`);
      g.addColorStop(1, `rgb(${dim})`);
      c.fillStyle = g;
      c.fill();
    }
  },
  // embers: sparks rising slowly from a fire below the page, flickering out as they go
  ember(c, w, h, s, stars, light) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, light ? "#f6f3f1" : "#060507");
    g.addColorStop(1, light ? "#f6e4df" : "#1e0a0b");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const fire = c.createRadialGradient(w / 2, h * 1.15, 0, w / 2, h * 1.15, h * 0.8);
    fire.addColorStop(0, light ? "rgba(224,36,44,.16)" : "rgba(224,36,44,.30)");
    fire.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = fire;
    c.fillRect(0, 0, w, h);
    for (const st of stars.slice(0, 70)) {
      const life = (st.p / 6 + s * st.v * 1.6) % 1, y = h * (1.02 - life * 1.1), x = (st.x * w + Math.sin(life * 9 + st.t) * w * 0.03) % w;
      const a = Math.sin(Math.PI * life) * st.b * (0.5 + 0.5 * Math.sin(s / 3 + st.t));
      c.fillStyle = light ? `rgba(200,40,44,${(a * 0.45).toFixed(3)})` : `rgba(255,${Math.round(90 + 90 * (1 - life))},70,${a.toFixed(3)})`;
      c.fillRect(x, y, st.z, st.z);
    }
  },
};
export const KINDS = Object.keys(LOOKS);

let until = 0;
/** How long the wall still moves if no one touches the page, in ms. */
const resting = () => until - performance.now();
/** Draws the wall `kind` into `canvas` until `stop()` is called; still when motion is turned down. */
export function live(canvas, kind, light = false) {
  const look = LOOKS[kind];
  if (!look) return () => {};
  const c = canvas.getContext("2d", { alpha: false }), still = matchMedia("(prefers-reduced-motion: reduce)");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stars = Array.from({ length: 140 }, () => ({ x: rnd(), y: rnd() * 0.8, z: rnd() < 0.85 ? 1 : 2, b: 0.4 + rnd() * 0.6, t: 20 + rnd() * 60, p: rnd() * 6, v: 0.01 + rnd() * 0.03 }));
  const STEP = 200, REST = 15000;
  let raf = 0, last = 0, s = 0;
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
    look(c, canvas.width, canvas.height, s, stars, light);
    if (awake() && resting() > 0) raf = setTimeout(frame, STEP);
  };
  const awake = () => !still.matches && document.visibilityState === "visible";
  const wake = () => {
    until = performance.now() + REST;
    if (!raf && awake()) {
      last = performance.now() - STEP;
      raf = setTimeout(frame, 0);
    }
  };
  fit();
  look(c, canvas.width, canvas.height, 0, stars, light);
  // (the first picture stands still until the page has come up: the start has better things to draw)
  raf = setTimeout(() => {
    raf = 0;
    wake();
  }, 1200);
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
export const moving = () => resting() > 0 && document.visibilityState === "visible" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
