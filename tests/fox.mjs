// Drives the browser over Marionette, the engine's own remote control: no window on the screen, no driver to install.
import { spawn, execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const nap = ms => new Promise(r => setTimeout(r, ms));

export class Fox {
  /** engine: folder of firefox.exe. env: more variables. prefs: written into the profile before it starts. */
  static async open({ engine, env = {}, prefs = {}, args = [], headless = true, size = [1440, 900], profile, arg0 = [] }) {
    const f = new Fox();
    f.own = !profile;
    f.profile = profile ?? mkdtempSync(join(tmpdir(), 'moon-fox-'));
    mkdirSync(f.profile, { recursive: true });
    const all = { 'marionette.port': 0, 'browser.shell.checkDefaultBrowser': false, 'browser.warnOnQuit': false, 'toolkit.startup.max_resumed_crashes': -1, 'app.update.enabled': false, ...prefs };
    writeFileSync(join(f.profile, 'user.js'), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
    rmSync(join(f.profile, 'MarionetteActivePort'), { force: true });
    const t = performance.now();
    f.child = spawn(join(engine, 'firefox.exe'), [...arg0, '-profile', f.profile, '-no-remote', '--marionette', '--remote-allow-system-access', ...(headless ? ['--headless'] : []), '-width', size[0], '-height', size[1], ...args].map(String), { env: { ...process.env, ...env, MOZ_CRASHREPORTER_DISABLE: '1', MOZ_HEADLESS_WIDTH: String(size[0]), MOZ_HEADLESS_HEIGHT: String(size[1]) }, stdio: ['ignore', 'pipe', 'pipe'] });
    f.out = ''; f.child.stdout.on('data', d => f.out += d); f.child.stderr.on('data', d => f.out += d);
    const port = join(f.profile, 'MarionetteActivePort');
    for (let i = 0; i < 600; i++) { if (existsSync(port) && readFileSync(port, 'utf8').trim()) break; if (f.child.exitCode !== null) throw new Error('the browser ended: ' + f.out.slice(-2000)); await nap(50); }
    f.socket = connect(+readFileSync(port, 'utf8'), '127.0.0.1');
    f.buf = Buffer.alloc(0); f.id = 0; f.wait = new Map();
    const hello = new Promise(r => f.hello = r);
    f.socket.on('data', d => { f.buf = Buffer.concat([f.buf, d]); f.read(); }); f.socket.on('error', () => {});
    await hello;
    f.session = await f.call('WebDriver:NewSession', { strictFileInteractability: true });
    f.started = performance.now() - t;
    return f;
  }
  read() {
    for (;;) {
      const c = this.buf.indexOf(58); if (c < 0) return;
      const n = +this.buf.toString('latin1', 0, c); if (this.buf.length < c + 1 + n) return;
      const m = JSON.parse(this.buf.toString('utf8', c + 1, c + 1 + n)); this.buf = this.buf.subarray(c + 1 + n);
      if (!Array.isArray(m)) { this.hello(m); continue; }
      const [, id, err, res] = m, w = this.wait.get(id); this.wait.delete(id);
      if (err) w?.no(Object.assign(new Error(`${err.error}: ${err.message}`), { stack: err.stacktrace })); else w?.ok(res);
    }
  }
  call(name, params = {}) {
    const id = ++this.id, b = Buffer.from(JSON.stringify([0, id, name, params]));
    return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.socket.write(Buffer.concat([Buffer.from(b.length + ':'), b])); });
  }
  async chrome() { await this.call('Marionette:SetContext', { value: 'chrome' }); }
  async content() { await this.call('Marionette:SetContext', { value: 'content' }); }
  /** Runs a function (with JSON arguments) in the browser's own window, or the page in content context; it may be async. */
  async run(fn, ...args) {
    const script = `const [..._a] = arguments, done = _a.pop(); (async () => (${fn.toString()})(..._a))().then(v => done({ v }), e => done({ e: String(e) + '\\n' + (e?.stack ?? '') }));`;
    const r = (await this.call('WebDriver:ExecuteAsyncScript', { script, args, newSandbox: true, scriptTimeout: 60000 })).value;
    if (r.e) throw new Error(r.e);
    return r.v;
  }
  async go(url) { await this.content(); await this.call('WebDriver:Navigate', { url }); }
  async shot(file, full = false) { writeFileSync(file, Buffer.from((await this.call('WebDriver:TakeScreenshot', { full, hash: false })).value, 'base64')); }
  /** Memory of every process of this browser, in MB. */
  async memory() {
    await this.chrome();
    return this.run(async () => {
      for (let i = 0; i < 2; i++) await new Promise(r => Cc['@mozilla.org/memory-reporter-manager;1'].getService(Ci.nsIMemoryReporterManager).minimizeMemoryUsage(r));
      const p = await ChromeUtils.requestProcInfo(), mb = b => Math.round(b / 1048576);
      const l = [{ type: 'parent', mb: mb(p.memory) }, ...p.children.map(c => ({ type: c.type + (c.origin ? ' ' + c.origin : ''), mb: mb(c.memory) }))];
      return { total: l.reduce((a, c) => a + c.mb, 0), count: l.length, list: l };
    });
  }
  async close() {
    try { await Promise.race([this.call('Marionette:Quit', { flags: ['eForceQuit'] }), nap(6000)]); } catch {}
    for (let i = 0; i < 60 && this.child.exitCode === null; i++) await nap(50);
    if (this.child.exitCode === null) try { execFileSync('taskkill', ['/PID', String(this.child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
    if (this.own) for (let i = 0; i < 20; i++) try { rmSync(this.profile, { recursive: true, force: true }); break; } catch { await nap(150); }
  }
}
