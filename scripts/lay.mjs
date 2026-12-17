// Lays MoonBrowser over an unpacked engine, as moonbrowser.exe does it on a PC; for working on the interface and for the tests.
//   node scripts/lay.mjs <folder of firefox.exe>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jar } from './jar.mjs';
export const MOON = resolve(dirname(fileURLToPath(import.meta.url)), '../moon');
/** The manifest's folders, as places in moon.jar. */
export const intoJar = text => text.replace(/^(content moon|resource moon) (content|modules)\//gm, '$1 jar:moon.jar!/$2/');
export function lay(engine, moon = MOON) {
  const put = (to, text) => { mkdirSync(dirname(join(engine, to)), { recursive: true }); writeFileSync(join(engine, to), text); };
  put('defaults/pref/moon-loader.js', readFileSync(join(moon, 'engine/moon-loader.js')));
  put('moon.cfg', readFileSync(join(moon, 'engine/moon.cfg')));
  // (beside the engine: the processes pages run in may read nothing else)
  rmSync(join(engine, 'moon'), { recursive: true, force: true });
  // the interface in one file, which the manifest beside it points into; the words loose, where the engine's localization reads them
  mkdirSync(join(engine, 'moon'), { recursive: true });
  jar(moon, ['modules', 'content'], join(engine, 'moon', 'moon.jar'));
  writeFileSync(join(engine, 'moon', 'chrome.manifest'), intoJar(readFileSync(join(moon, 'chrome.manifest'), 'utf8')));
  cpSync(join(moon, 'l10n'), join(engine, 'moon', 'l10n'), { recursive: true });
  put('distribution/policies.json', readFileSync(join(moon, 'engine/policies.json')));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) lay(process.argv[2]);
