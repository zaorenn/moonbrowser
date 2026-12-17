// The interface as one file (a zip that stores, not squeezes): the engine opens it once and maps it, where loose files would each be
// opened, and read again by a virus scanner, on every start.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { crc32 } from 'node:zlib';

function* files(root, dir = root) {
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* files(root, p);
    else yield [relative(root, p).replaceAll('\\', '/'), p];
  }
}
/** Writes a zip of `parts` (files or folders under `root`) to `out`. */
export function jar(root, parts, out) {
  const local = [], central = [];
  let at = 0;
  for (const part of parts) {
    const p = join(root, part);
    for (const [name, path] of statSync(p).isDirectory() ? files(root, p) : [[part, p]]) {
      const data = readFileSync(path), n = Buffer.from(name), c = crc32(data) >>> 0;
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(10, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(0, 8);
      h.writeUInt32LE(0x210000, 10); h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22);
      h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
      const e = Buffer.alloc(46);
      e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(20, 4); e.writeUInt16LE(10, 6); e.writeUInt16LE(0x800, 8); e.writeUInt16LE(0, 10);
      e.writeUInt32LE(0x210000, 12); e.writeUInt32LE(c, 16); e.writeUInt32LE(data.length, 20); e.writeUInt32LE(data.length, 24);
      e.writeUInt16LE(n.length, 28); e.writeUInt32LE(at, 42);
      local.push(h, n, data);
      central.push(e, n);
      at += 30 + n.length + data.length;
    }
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22), count = central.length / 2;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  writeFileSync(out, Buffer.concat([...local, cd, end]));
}
