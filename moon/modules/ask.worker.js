/* global ctypes */
/**
 * Asks another FoolMoon app one line over its pipe (foolmoon_core::pipe: a line goes, a line comes back) and hands the answer
 * back: { id, pipe, line } in, { id, answer } out (answer null when nobody answered). Off the main thread: a pipe that is slow to
 * answer never stalls the window. The other side gives up on its own after a while, which ends a read that would wait.
 */
"use strict";
const A = ctypes.winapi_abi, H = ctypes.uintptr_t, U = ctypes.uint32_t, B = ctypes.int, W = ctypes.char16_t.ptr, P = ctypes.voidptr_t;
const k = ctypes.open("kernel32.dll");
const K = (n, r, ...a) => k.declare(n, A, r, ...a);
const CreateFileW = K("CreateFileW", H, W, U, U, P, U, U, H), CloseHandle = K("CloseHandle", B, H);
const ReadFile = K("ReadFile", B, H, ctypes.uint8_t.ptr, U, U.ptr, P), WriteFile = K("WriteFile", B, H, ctypes.uint8_t.ptr, U, U.ptr, P);
const WaitNamedPipeW = K("WaitNamedPipeW", B, W, U);
const BAD = ctypes.UInt64("0xffffffffffffffff"), bad = h => ctypes.UInt64.compare(h, BAD) === 0 || h.toString() === "0";
const GENERIC_RW = 0xC0000000, OPEN_EXISTING = 3, SQOS_IDENTIFICATION = 0x00100000 | 0x00010000, BUSY = 231;

function ask(pipe, line) {
  let h = CreateFileW(pipe, GENERIC_RW, 0, null, OPEN_EXISTING, SQOS_IDENTIFICATION, 0);
  if (bad(h) && ctypes.winLastError === BUSY && WaitNamedPipeW(pipe, 300)) h = CreateFileW(pipe, GENERIC_RW, 0, null, OPEN_EXISTING, SQOS_IDENTIFICATION, 0);
  if (bad(h)) return null;
  try {
    const out = new TextEncoder().encode(line.replace(/\n/g, " ") + "\n");
    const buf = ctypes.uint8_t.array(out.length)(), n = U(0);
    for (let i = 0; i < out.length; i++) buf[i] = out[i];
    if (!WriteFile(h, buf.addressOfElement(0), out.length, n.address(), null)) return null;
    const chunk = ctypes.uint8_t.array(65536)(), got = [];
    let text = "";
    for (let total = 0; total < 1 << 20;) {
      const r = U(0);
      if (!ReadFile(h, chunk.addressOfElement(0), 65536, r.address(), null) || r.value === 0) break;
      for (let i = 0; i < r.value; i++) got.push(chunk[i]);
      total += r.value;
      text = new TextDecoder().decode(new Uint8Array(got));
      if (text.includes("\n")) break;
    }
    const end = text.indexOf("\n");
    return end < 0 ? (text || null) : text.slice(0, end).replace(/\r$/, "");
  } finally {
    CloseHandle(h);
  }
}

self.onmessage = ({ data }) => {
  let answer = null;
  try {
    answer = ask(data.pipe, data.line);
  } catch {}
  postMessage({ id: data.id, answer });
};
