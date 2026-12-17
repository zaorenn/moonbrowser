/** The shield inside a page: hides what the lists name, and patches the page before its own scripts run. */
const BOXES = 1024, data = Services.cpmm.sharedData, boxes = new Map();
const box = s => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % BOXES;
};
function rules(name) {
  const k = "moon:" + box(name);
  let b = boxes.get(k);
  if (!b) {
    const s = data.get(k);
    b = s ? JSON.parse(s) : {};
    if (boxes.size > 40) boxes.clear();
    boxes.set(k, b);
  }
  return b[name];
}
data.addEventListener("change", () => boxes.clear());

const hide = l => l.map(s => `${s}{display:none!important}`).join("\n");
const test = p => {
  const r = /^\/(.*)\/([a-z]*)$/s.exec(p);
  try {
    const re = r && new RegExp(r[1], r[2].replace(/[gy]/g, ""));
    return re ? s => re.test(s) : s => s.includes(p);
  } catch {
    return () => false;
  }
};

export class MoonShieldChild extends JSWindowActorChild {
  css(text) {
    if (!text?.trim()) return;
    try {
      const u = this.contentWindow.windowUtils;
      u.loadSheetUsingURIString("data:text/css;charset=utf-8," + encodeURIComponent(text), u.USER_SHEET);
    } catch {}
  }

  start() {
    const at = this.contentWindow.location, name = at.hostname;
    if (!/^https?:$/.test(at.protocol) || !data.get("moon:on")) return;
    // a site the user trusts is left alone, with all it brings along
    const top = this.browsingContext.top === this.browsingContext ? name : data.get("moon:trusted")?.size ? this.topName() : "";
    if (top && data.get("moon:trusted")?.has(top)) return;
    const names = [];
    for (let h = name; h.includes("."); h = h.slice(h.indexOf(".") + 1)) names.push(h);
    try {
      const end = Services.eTLD.getPublicSuffixFromHost(name);
      for (let h = name.slice(0, -end.length - 1); h; h = h.includes(".") ? h.slice(h.indexOf(".") + 1) : "") names.push(h + ".*");
    } catch {}
    const r = { h: [], U: [], s: [], j: [], J: [], p: [] };
    this.plain = true;
    for (const n of names) {
      const v = rules(n);
      if (!v) continue;
      for (const k of Object.keys(r)) if (v[k]) r[k].push(...v[k]);
      if (v.g) this.plain = false;
    }
    this.not = new Set(r.U);
    this.steps = r.p;
    const js = [...new Set(r.j.filter(x => !r.J.includes(x)))];
    if (js.length) this.patch(js);
    this.css(hide(r.h.filter(s => !this.not.has(s))) + "\n" + r.s.join("\n"));
    if (this.plain) this.css(data.get("moon:css"));
  }

  topName() {
    try {
      const o = this.contentWindow.location.ancestorOrigins;
      if (o?.length) return new URL(o[o.length - 1]).hostname;
      return new URL(this.document.referrer).hostname;
    } catch {
      return "";
    }
  }

  patch(list) {
    const w = this.contentWindow;
    try {
      const box = Cu.Sandbox(w, { sandboxPrototype: w, sameZoneAs: w, wantXrays: false, sandboxName: "moon" });
      box.moonRules = `[${list.join()}]`;
      Services.scriptloader.loadSubScriptWithOptions("resource://moon/patches.js", { target: box });
    } catch (e) {
      console.error("moon: patch", e);
    }
  }

  /** What is on the page, as it comes: only its names are sent, and only new ones. */
  watch() {
    const w = this.contentWindow, doc = this.document, seen = new Set(), due = new Set();
    if ((!this.plain && !this.steps.length) || !doc.documentElement) return;
    let wait = false;
    const note = s => {
      if (seen.has(s)) return;
      seen.add(s);
      due.add(s);
    };
    const one = e => {
      if (e.id) note("#" + e.id);
      for (const c of e.classList) note("." + c);
    };
    const gather = root => {
      if (root.nodeType !== 1) return;
      one(root);
      if (root.firstElementChild) for (const e of root.querySelectorAll("[id],[class]")) one(e);
    };
    const send = async () => {
      wait = false;
      if (this.plain && due.size) {
        const l = [...due];
        due.clear();
        const got = await this.sendQuery("Hide", l).catch(() => null);
        if (got?.length) this.css(hide(got.filter(s => !this.not.has(s))));
      }
      for (const s of this.steps) this.walk(s);
    };
    const soon = () => {
      if (wait) return;
      wait = true;
      w.setTimeout(() => w.requestIdleCallback(send, { timeout: 900 }), 120);
    };
    gather(doc.documentElement);
    soon();
    new w.MutationObserver(l => {
      for (const m of l) for (const n of m.addedNodes) gather(n);
      if (due.size || this.steps.length) soon();
    }).observe(doc.documentElement, { childList: true, subtree: true });
  }

  walk(steps) {
    let on = [this.document];
    for (const [k, v] of steps) {
      if (k === "css") {
        try {
          on = on.flatMap(e => [...(/^[>+~]/.test(v) ? (e.parentNode ?? e).querySelectorAll(`:scope ${v}`) : e.querySelectorAll(v))]);
        } catch {
          return;
        }
      } else if (k === "has-text") {
        const t = test(v);
        on = on.filter(e => t(e.textContent));
      } else if (k === "min-text-length") on = on.filter(e => e.textContent.length >= +v);
      else if (k === "matches-path") {
        if (!test(v)(this.contentWindow.location.pathname + this.contentWindow.location.search)) return;
      } else if (k === "upward") on = on.map(e => (/^\d+$/.test(v) ? Array.from({ length: +v }).reduce(x => x?.parentElement, e) : e.parentElement?.closest(v))).filter(Boolean);
      if (!on.length) return;
    }
    for (const e of on) if (e.style && e !== this.document.documentElement && e !== this.document.body) e.style.setProperty("display", "none", "important");
  }

  handleEvent(e) {
    if (e.type === "DOMWindowCreated") this.start();
    else if (e.type === "DOMContentLoaded" && e.target === this.document && this.not) this.watch();
  }
}
