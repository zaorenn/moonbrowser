// Gathers what the installer puts on a PC:  node scripts/payload.mjs <folder with moonbrowser.exe> <out folder>
// The engine is not among it: each PC fetches it from Mozilla.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { jar } from './jar.mjs';
import { intoJar } from './lay.mjs';

const [from, out] = process.argv.slice(2);
if (!from || !out) { console.error('usage: node scripts/payload.mjs <built> <out>'); process.exit(2); }
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['moonbrowser.exe', 'moontunnel.exe']) {
  if (!existsSync(join(from, f))) { console.error(`${f} is not in ${from}: cargo build --release --workspace`); process.exit(1); }
  copyFileSync(join(from, f), join(out, f));
}
for (const d of ['engine', 'l10n']) cpSync(join('moon', d), join(out, 'moon', d), { recursive: true });
jar('moon', ['modules', 'content'], join(out, 'moon', 'moon.jar'));
writeFileSync(join(out, 'moon', 'chrome.manifest'), intoJar(readFileSync(join('moon', 'chrome.manifest'), 'utf8')));
copyFileSync('LICENSE', join(out, 'LICENSE.txt'));
copyFileSync('NOTICE', join(out, 'NOTICE.txt'));
execFileSync(process.execPath, ['crates/foolmoon-core/kit/notices.mjs', 'moonbrowser,moontunnel', join(out, 'THIRD-PARTY-NOTICES.txt'), '--own', 'docs/notices.txt', '--allow', 'MPL-2.0'], { stdio: 'inherit' });
