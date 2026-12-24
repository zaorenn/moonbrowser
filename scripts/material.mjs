// The look is worked out by the same code as in FoolMoon's launcher: its src/ui/material.ts with the types taken off.
//   node scripts/material.mjs <launcher repository>
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
const js = stripTypeScriptTypes(readFileSync(join(process.argv[2] ?? '../foolmoon-launcher', 'src/ui/material.ts'), 'utf8').replace(/\r\n/g, '\n'), { mode: 'strip' });
writeFileSync('moon/modules/material.sys.mjs', '// Made by scripts/material.mjs from the launcher\'s src/ui/material.ts (AGPL-3.0, zaorenn). Change it there.\n' + js.replace(/[ \t]+$/gm, ''));
