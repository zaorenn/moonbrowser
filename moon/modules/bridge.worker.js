/* global ctypes */
/**
 * Waits in Windows for the other FoolMoon apps, asleep until one of them stirs: the shared folder changed, a word was said
 * ("show", "quit", "rest"), or a question came through the pipe \\.\pipe\FoolMoon.Browser.
 */
"use strict";
const A = ctypes.winapi_abi, H = ctypes.uintptr_t, U = ctypes.uint32_t, B = ctypes.int, W = ctypes.char16_t.ptr, P = ctypes.voidptr_t;
const k = ctypes.open("kernel32.dll"), v = ctypes.open("advapi32.dll");
const K = (n, r, ...a) => k.declare(n, A, r, ...a);
const OVER = new ctypes.StructType("OVERLAPPED", [{ a: H }, { b: H }, { c: U }, { d: U }, { event: H }]);
const ATTR = new ctypes.StructType("SECURITY_ATTRIBUTES", [{ n: U }, { sd: P }, { inherit: B }]);
const CreateEventW = K("CreateEventW", H, ATTR.ptr, B, B, W), WaitMany = K("WaitForMultipleObjects", U, U, H.ptr, B, U), ResetEvent = K("ResetEvent", B, H);
const CloseHandle = K("CloseHandle", B, H), GetLastError = K("GetLastError", U);
const FindFirst = K("FindFirstChangeNotificationW", H, W, B, U), FindNext = K("FindNextChangeNotification", B, H);
const CreatePipe = K("CreateNamedPipeW", H, W, U, U, U, U, U, U, ATTR.ptr), Connect = K("ConnectNamedPipe", B, H, OVER.ptr), Disconnect = K("DisconnectNamedPipe", B, H);
const ReadFile = K("ReadFile", B, H, ctypes.uint8_t.ptr, U, U.ptr, OVER.ptr), WriteFile = K("WriteFile", B, H, ctypes.uint8_t.ptr, U, U.ptr, OVER.ptr);
const Result = K("GetOverlappedResult", B, H, OVER.ptr, U.ptr, B), Cancel = K("CancelIoEx", B, H, OVER.ptr), LocalFree = K("LocalFree", P, P);
const BAD = ctypes.UInt64("0xffffffffffffffff"), bad = h => ctypes.UInt64.compare(h, BAD) === 0 || h.toString() === "0";
const PENDING = 997, MET = 535, TIMEOUT = 258;

/** Only this user's programs may ask (as the other FoolMoon pipes do it). */
function guard() {
  const token = H(0), Open = v.declare("OpenProcessToken", A, B, H, U, H.ptr), Me = K("GetCurrentProcess", H);
  const Info = v.declare("GetTokenInformation", A, B, H, B, P, U, U.ptr), Sid = v.declare("ConvertSidToStringSidW", A, B, P, ctypes.char16_t.ptr.ptr);
  const Make = v.declare("ConvertStringSecurityDescriptorToSecurityDescriptorW", A, B, W, U, P.ptr, U.ptr);
  if (!Open(Me(), 8, token.address())) throw new Error("token");
  const buf = ctypes.ArrayType(P, 32)(), n = U(0), text = ctypes.char16_t.ptr();
  const ok = Info(token.value, 1, buf.address(), 256, n.address()) && Sid(buf[0], text.address());
  CloseHandle(token.value);
  if (!ok) throw new Error("user");
  const sid = text.readString(), sd = P();
  LocalFree(ctypes.cast(text, P));
  if (!Make(`D:P(A;;GA;;;${sid})(A;;GA;;;SY)S:(ML;;NW;;;ME)`, 1, sd.address(), null)) throw new Error("sd");
  return ATTR(ATTR.size, sd, 0);
}

const own = name => CreateEventW(null, 0, 0, name);
const hear = []; // [handle, what]
let dir = null, pipe = null;
const over = OVER(), chunk = ctypes.ArrayType(ctypes.uint8_t, 65536)();
let state = "", got = "", back = null, sent = 0, asked = 0, waits = new Map();
const utf = new TextDecoder(), bytes = new TextEncoder();

function start({ shared, name, words, wake }) {
  hear.push([own(wake), "wake"]);
  for (const w of words) hear.push([own(`Local\\FoolMoon.${name}.${w}`), w]);
  dir = FindFirst(shared, 0, 0x1 | 0x10);
  if (!bad(dir)) hear.push([dir, "shared"]);
  try {
    const g = guard();
    pipe = CreatePipe("\\\\.\\pipe\\FoolMoon.Browser", 0x3 | 0x40000000 | 0x80000, 0x8, 1, 65536, 65536, 0, g.address());
    if (bad(pipe)) pipe = null;
    else {
      over.event = CreateEventW(null, 1, 0, null);
      hear.push([over.event, "pipe"]);
      meet();
    }
  } catch (e) {
    pipe = null;
  }
  turn();
}

/* the pipe, one caller at a time: meet, read a line, ask the browser, write the answer, part */
function meet() {
  state = "meet"; got = "";
  ResetEvent(over.event);
  if (!Connect(pipe, over.address())) {
    const e = ctypes.winLastError;
    if (e === MET) read();
    else if (e !== PENDING) pipe = null;
  }
}
function read() {
  state = "read";
  ResetEvent(over.event);
  if (!ReadFile(pipe, chunk.addressOfElement(0), 65536, null, over.address()) && ctypes.winLastError !== PENDING) part();
}
function write() {
  state = "write";
  const n = Math.min(65536, back.length - sent);
  for (let i = 0; i < n; i++) chunk[i] = back[sent + i];
  ResetEvent(over.event);
  if (!WriteFile(pipe, chunk.addressOfElement(0), n, null, over.address()) && ctypes.winLastError !== PENDING) part();
}
function part() {
  Disconnect(pipe);
  meet();
}
function piped() {
  const n = U(0);
  const ok = Result(pipe, over.address(), n.address(), 0);
  if (state === "meet") return ok ? read() : part();
  if (!ok) return part();
  if (state === "read") {
    got += utf.decode(new Uint8Array(Array.from({ length: n.value }, (_, i) => chunk[i])));
    const end = got.indexOf("\n");
    if (end < 0) return got.length > 65536 ? part() : read();
    state = "think";
    ResetEvent(over.event);
    asked++;
    postMessage({ ask: got.slice(0, end).replace(/\r$/, ""), id: asked });
    const id = asked;
    waits.set(id, Date.now() + 1500);
    return undefined;
  }
  if (state === "write") {
    sent += n.value;
    if (sent < back.length) return write();
    // the caller hangs up once it has read; until then the pipe holds the answer
    state = "end";
    ResetEvent(over.event);
    if (!ReadFile(pipe, chunk.addressOfElement(0), 1, null, over.address()) && ctypes.winLastError !== PENDING) part();
    return undefined;
  }
  return part();
}

function turn() {
  const n = hear.length, hs = ctypes.ArrayType(H, n)();
  for (let i = 0; i < n; i++) hs[i] = hear[i][0];
  // (a worker that sleeps in Windows hears no message: while an answer is awaited it looks up often)
  const r = WaitMany(n, hs.addressOfElement(0), 0, state === "think" ? 4 : state === "end" || state === "write" ? 2000 : 0xffffffff);
  if (r === TIMEOUT) {
    if (state === "end" || state === "write") Cancel(pipe, over.address());
    if (state === "think" && Date.now() > waits.get(asked)) part();
  } else if (r < n) {
    const what = hear[r][1];
    if (what === "wake") {
      // (the browser is closing, or has an answer)
    } else if (what === "pipe") piped();
    else {
      if (what === "shared") FindNext(dir);
      postMessage({ heard: what });
    }
  } else return; // a handle went bad: better deaf than busy
  setTimeout(turn, 0);
}

self.onmessage = ({ data }) => {
  if (data.start) start(data.start);
  else if (data.id === asked && state === "think") {
    back = bytes.encode(JSON.stringify(data.say ?? null) + "\n");
    sent = 0;
    write();
  }
};
