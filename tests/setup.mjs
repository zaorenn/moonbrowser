// The engine the tests run on: MOONBROWSER_ENGINE names the folder of its firefox.exe; MoonBrowser is laid over it first.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Fox } from './fox.mjs';
import { lay } from '../scripts/lay.mjs';
const engine = process.env.MOONBROWSER_ENGINE;
if (!engine) throw new Error('MOONBROWSER_ENGINE: the folder of firefox.exe');
export const nap = ms => new Promise(r => setTimeout(r, ms));
/** files: put into the profile, shared: into the folder all FoolMoon apps share, before it starts. */
export async function open({ prefs = {}, files = {}, shared = {}, env = {}, alone = true, ...more } = {}) {
  lay(engine);
  const root = mkdtempSync(join(tmpdir(), 'moonbrowser-')), profile = join(root, 'profile'), common = join(root, 'shared');
  mkdirSync(common); mkdirSync(profile);
  for (const [at, l] of [[profile, files], [common, shared]]) for (const [n, text] of Object.entries(l)) { mkdirSync(dirname(join(at, n)), { recursive: true }); writeFileSync(join(at, n), text); }
  const f = await Fox.open({ engine, profile, prefs: { 'browser.startup.page': 0, 'moon.shield.on': false, 'moon.places.seeded': true, ...prefs }, env: { FOOLMOON_SHARED: common, ...(alone ? { MOONBROWSER_ALONE: '1' } : {}), ...env }, ...more });
  const close = f.close.bind(f);
  f.close = async () => { await close(); for (let i = 0; i < 20; i++) try { rmSync(root, { recursive: true, force: true }); break; } catch { await nap(150); } };
  f.shared = common;
  await f.chrome();
  await f.run(async () => { while (!window.moon?.strip) await new Promise(r => setTimeout(r, 20)); });
  /** Waits until a function run in the window (or page) gives something true. */
  f.until = async (fn, ...a) => { for (let i = 0; i < 120; i++) { const v = await f.run(fn, ...a); if (v) return v; await nap(50); } throw new Error('waited in vain: ' + fn); };
  return f;
}
