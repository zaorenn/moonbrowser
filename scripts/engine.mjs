// Fetches Firefox as moonbrowser.exe does, for the tests on a build machine:  node scripts/engine.mjs <out folder> [locale]
// Checked against Mozilla's SHA-512 sums; then unpacked with the installer's own switch, which installs nothing.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const [outArg, locale = 'en-US'] = process.argv.slice(2);
if (!outArg) { console.error('usage: node scripts/engine.mjs <out folder> [locale]'); process.exit(2); }
const out = resolve(outArg);
const v = (await (await fetch('https://product-details.mozilla.org/1.0/firefox_versions.json')).json())[process.env.ESR ? 'FIREFOX_ESR' : 'LATEST_FIREFOX_VERSION'];
const base = `https://archive.mozilla.org/pub/firefox/releases/${v}/`, name = `win64/${locale}/Firefox Setup ${v}.exe`;
const sum = (await (await fetch(base + 'SHA512SUMS')).text()).split('\n').map(l => l.split(/\s+(.*)/)).find(([, n]) => n === name)?.[0];
if (!sum) throw new Error(`${name} is not in Mozilla's list`);
mkdirSync(out, { recursive: true });
const setup = join(out, 'setup.exe');
if (!existsSync(setup) || createHash('sha512').update(readFileSync(setup)).digest('hex') !== sum) writeFileSync(setup, Buffer.from(await (await fetch(base + name.replaceAll(' ', '%20'))).arrayBuffer()));
if (createHash('sha512').update(readFileSync(setup)).digest('hex') !== sum) throw new Error('not the file Mozilla lists');
execFileSync(setup, [`/ExtractDir=${join(out, 'x')}`]);
console.log(join(out, 'x', 'core'));
