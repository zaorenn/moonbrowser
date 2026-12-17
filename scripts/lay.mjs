// Lays MoonBrowser over an unpacked engine, as moonbrowser.exe does it on a PC; for working on the interface and for the tests.
//   node scripts/lay.mjs <folder of firefox.exe>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const MOON = resolve(dirname(fileURLToPath(import.meta.url)), '../moon');
export function lay(engine, moon = MOON) {
  const put = (to, text) => { mkdirSync(dirname(join(engine, to)), { recursive: true }); writeFileSync(join(engine, to), text); };
  put('defaults/pref/moon-loader.js', readFileSync(join(moon, 'engine/moon-loader.js')));
  put('moon.cfg', readFileSync(join(moon, 'engine/moon.cfg')));
  // (beside the engine: the processes pages run in may read nothing else)
  rmSync(join(engine, 'moon'), { recursive: true, force: true });
  for (const d of ['chrome.manifest', 'modules', 'content', 'l10n']) cpSync(join(moon, d), join(engine, 'moon', d), { recursive: true });
  put('distribution/policies.json', readFileSync(join(moon, 'engine/policies.json')));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) lay(process.argv[2]);
