/* global moonRules */
/**
 * Patches for pages that build their ads, their pop-ups or their "switch your blocker off" walls in scripts. Filter lists name a patch
 * and its arguments; the names and what they mean follow the public documentation of filter-list syntax, the code is MoonBrowser's own.
 * Runs with the page's own rights, before the page's scripts.
 */
(function (rules) {
  "use strict";
  // (everything from the page's own world: what is wrapped is what its scripts will use)
  const W = window, { Object: O, Reflect: R, Promise: P, JSON: J, Array: A } = W, noop = function () {};
  const secret = Math.random().toString(36).slice(2);
  const stop = () => {
    throw new ReferenceError(secret);
  };
  W.addEventListener("error", e => {
    if (!e.message?.includes?.(secret)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);

  /** "text", "/regular/i", or either after "!" for the opposite; empty fits all. */
  const fits = (p = "") => {
    const no = p[0] === "!", s = no ? p.slice(1) : p, m = /^\/(.+)\/([a-z]*)$/s.exec(s);
    let f = () => true;
    if (m) {
      try {
        const re = new RegExp(m[1], m[2].replace(/[gy]/g, ""));
        f = x => re.test(x);
      } catch {
        f = () => false;
      }
    } else if (s) f = x => String(x).includes(s);
    return no ? x => !f(x) : f;
  };
  const swap = (p, by) => {
    const m = /^\/(.+)\/([a-z]*)$/s.exec(p);
    if (p === "*") return () => by;
    if (!m) return s => s.replaceAll(p, () => by);
    try {
      const re = new RegExp(m[1], m[2]);
      return s => s.replace(re, by);
    } catch {
      return s => s;
    }
  };
  /** A function put in another's place that still looks like it. */
  const wrap = (on, k, by) => {
    const real = on?.[k];
    if (typeof real !== "function") return;
    const p = new Proxy(real, by(real));
    try {
      on[k] = p;
    } catch {}
    if (on[k] !== p) O.defineProperty(on, k, { value: p, configurable: true, writable: true });
  };
  const VALUES = {
    undefined: undefined, false: false, true: true, null: null, "": "", "''": "", noopFunc: noop, trueFunc: () => true, falseFunc: () => false,
    throwFunc: () => {
      throw new Error("");
    },
    noopPromiseResolve: () => P.resolve(new Response("")), noopPromiseReject: () => P.reject(new Error("")), emptyObj: {}, "{}": {}, emptyArr: [], "[]": [],
    yes: "yes", no: "no", on: "on", off: "off", accept: "accept", reject: "reject", NaN: NaN, Infinity: Infinity,
  };
  const value = (s = "", free = false) => {
    if (O.hasOwn(VALUES, s)) return [VALUES[s]];
    if (/^-?\d+(\.\d+)?$/.test(s) && (free || Math.abs(+s) <= 32767)) return [+s];
    return free ? [s.startsWith("json:") ? J.parse(s.slice(5)) : s] : null;
  };

  /** Calls `trap(owner, key)` for a path like "a.b.c", now or as soon as the page makes its owner. */
  const reach = (path, trap) => {
    const keys = path.split("."), last = keys.pop();
    const go = (o, i) => {
      if (o === null || (typeof o !== "object" && typeof o !== "function")) return;
      if (i === keys.length) {
        trap(o, last);
        return;
      }
      const k = keys[i], d = O.getOwnPropertyDescriptor(o, k);
      let v = o[k];
      if (v !== undefined && v !== null) {
        go(v, i + 1);
        // (what the window brings itself is not made anew)
        if (o === W && !d?.configurable) return;
      }
      if (d && !d.configurable) return;
      O.defineProperty(o, k, {
        configurable: true, enumerable: d?.enumerable ?? true,
        get: () => (d?.get ? d.get.call(o) : v),
        set: x => {
          if (d?.set) d.set.call(o, x);
          v = x;
          go(x, i + 1);
        },
      });
    };
    go(W, 0);
  };

  const paths = (s = "") => s.split(/\s+/).filter(Boolean).map(p => p.split("."));
  const prune = (o, cuts, needs) => {
    const has = (x, keys, i) => {
      if (i === keys.length) return true;
      if (x === null || typeof x !== "object") return false;
      const k = keys[i];
      if (k === "[]" || k === "[-]") return A.isArray(x) && x.some(y => has(y, keys, i + 1));
      if (k === "*" || k === "{}") return O.values(x).some(y => has(y, keys, i + 1));
      return O.hasOwn(x, k) && has(x[k], keys, i + 1);
    };
    if (needs.length && !needs.every(n => has(o, n, 0))) return false;
    let hit = false;
    const drop = (x, k) => {
      delete x[k];
      hit = true;
    };
    const cut = (x, keys, i) => {
      if (x === null || typeof x !== "object") return;
      const k = keys[i], end = i === keys.length - 1;
      if (k === "[-]" && A.isArray(x)) {
        for (let n = x.length - 1; n >= 0; n--) {
          if (!has(x[n], keys, i + 1)) continue;
          x.splice(n, 1);
          hit = true;
        }
      } else if (k === "[]" && A.isArray(x)) x.forEach(y => cut(y, keys, i + 1));
      else if (k === "*" || k === "{}") O.keys(x).forEach(n => (end ? drop(x, n) : cut(x[n], keys, i + 1)));
      else if (O.hasOwn(x, k)) end ? drop(x, k) : cut(x[k], keys, i + 1);
    };
    for (const p of cuts) cut(o, p, 0);
    return hit;
  };

  /** Words for a request: plain text for its address, "method:POST url:/x/" for its parts. */
  const asked = (s = "") => {
    const tests = s.split(/\s+/).filter(Boolean).map(w => {
      const m = /^([a-z]+):(.+)$/i.exec(w);
      return m && !/^https?$/i.test(m[1]) ? [m[1], fits(m[2])] : ["url", fits(w)];
    });
    return r => tests.every(([k, f]) => f(String(r[k] ?? "")));
  };
  const facts = (a, b = {}) => ({ url: a instanceof Request ? a.url : String(a), method: b?.method ?? (a instanceof Request ? a.method : "GET"), body: typeof b?.body === "string" ? b.body : "" });
  const textOf = f => {
    try {
      return typeof f === "function" ? Function.prototype.toString.call(f) : String(f?.handleEvent ?? f ?? "");
    } catch {
      return "";
    }
  };

  /* ── timers ── */
  const idle = { setTimeout: [], setInterval: [] }, paced = { setTimeout: [], setInterval: [] };
  const timer = k => {
    if (idle[k].length + paced[k].length !== 1) return;
    wrap(W, k, real => ({
      apply(_t, self, a) {
        const text = textOf(a[0]), ms = +a[1] || 0;
        if (idle[k].some(([f, d]) => f(text) && d(ms))) a = [noop, ...a.slice(1)];
        for (const [f, d, by] of paced[k]) if (f(text) && d(ms)) a = [a[0], ms * by, ...a.slice(2)];
        return R.apply(real, self, a);
      },
    }));
  };
  const wait = s => (!s ? () => true : s[0] === "!" ? d => d !== +s.slice(1) : d => d === +s);
  const quicker = k => (p, d = "1000", by = "0.05") => {
    paced[k].push([fits(p), d === "*" ? () => true : wait(d), Math.min(50, Math.max(0.001, +by || 0.05))]);
    timer(k);
  };
  const never = k => (p, d) => {
    idle[k].push([fits(p), wait(d)]);
    timer(k);
  };

  /* ── requests ── */
  const refused = { fetch: [], xhr: [] }, changes = [];
  const asJson = f => s => {
    try {
      const o = J.parse(s);
      return f(o) ? J.stringify(o) : s;
    } catch {
      return s;
    }
  };
  let fetched = false, sent = false;
  const hearFetch = () => {
    if (fetched) return;
    fetched = true;
    wrap(W, "fetch", real => ({
      apply(_t, self, a) {
        let f;
        try {
          f = facts(a[0], a[1]);
        } catch {
          return R.apply(real, self, a);
        }
        const no = refused.fetch.find(([t]) => t(f));
        if (no) return P.resolve(new Response({ emptyObj: "{}", emptyArr: "[]" }[no[1]] ?? "", { status: 200, statusText: "OK" }));
        const todo = changes.filter(c => c.fetch && c.fits(f)), back = R.apply(real, self, a);
        if (!todo.length) return back;
        return back.then(r => r.clone().text().then(s => {
          const n = todo.reduce((x, c) => c.do(x), s);
          if (n === s) return r;
          const out = new Response(n, { status: r.status, statusText: r.statusText, headers: r.headers });
          O.defineProperties(out, { url: { value: r.url }, type: { value: r.type }, ok: { value: r.ok } });
          return out;
        }, () => r));
      },
    }));
  };
  const hearXhr = () => {
    const X = W.XMLHttpRequest?.prototype, of = new WeakMap();
    if (sent || !X) return;
    sent = true;
    wrap(X, "open", real => ({
      apply(_t, self, a) {
        of.set(self, { method: String(a[0]), url: String(a[1]) });
        return R.apply(real, self, a);
      },
    }));
    wrap(X, "send", real => ({
      apply(_t, self, a) {
        const f = { url: "", method: "", ...of.get(self), body: typeof a[0] === "string" ? a[0] : "" };
        if (refused.xhr.some(([t]) => t(f))) {
          for (const [k, v] of O.entries({ readyState: 4, status: 200, statusText: "OK", responseURL: f.url, response: "", responseText: "" })) O.defineProperty(self, k, { value: v, configurable: true });
          queueMicrotask(() => ["readystatechange", "load", "loadend"].forEach(e => self.dispatchEvent(new Event(e))));
          return undefined;
        }
        const todo = changes.filter(c => c.xhr && c.fits(f));
        for (const k of todo.length ? ["response", "responseText"] : []) {
          const get = O.getOwnPropertyDescriptor(X, k).get;
          let was, now;
          O.defineProperty(self, k, {
            configurable: true,
            get() {
              const v = get.call(self);
              if (self.readyState !== 4 || !v || v === was) return v && v === was ? now : v;
              was = v;
              now = v;
              try {
                if (typeof v === "string") now = todo.reduce((x, c) => c.do(x), v);
                else if (self.responseType === "json") now = J.parse(todo.reduce((x, c) => c.do(x), J.stringify(v)));
              } catch {}
              return now;
            },
          });
        }
        return R.apply(real, self, a);
      },
    }));
  };
  const change = (how, at, f) => {
    changes.push({ [how]: true, fits: asked(at), do: f });
    how === "fetch" ? hearFetch() : hearXhr();
  };
  const pruned = how => (cut, need, ...more) => {
    const i = more.indexOf("propsToMatch"), c = paths(cut), n = paths(need);
    change(how, i < 0 ? "" : more[i + 1], asJson(o => prune(o, c, n)));
  };

  /* ── what is on the page ── */
  const nodes = [];
  const eachNode = f => {
    nodes.push(f);
    if (nodes.length > 1) return;
    const run = n => nodes.forEach(g => g(n));
    new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => {
      run(n);
      if (n.firstElementChild) n.querySelectorAll("*").forEach(run);
    }))).observe(document, { childList: true, subtree: true });
  };
  const later = f => {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => f(), { once: true });
    else f();
  };
  const keep = (sel, f) => later(() => {
    const run = () => {
      try {
        document.querySelectorAll(sel).forEach(f);
      } catch {}
    };
    let due = false;
    run();
    new MutationObserver(() => {
      if (due) return;
      due = true;
      W.requestAnimationFrame(() => {
        due = false;
        run();
      });
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "href", "style"] });
  });
  const inStack = p => {
    const f = fits(p);
    return () => f(new Error().stack ?? "");
  };
  const named = (x, n) => x.nodeName.toLowerCase() === n.toLowerCase();

  /* ── what is kept ── */
  const TAME = /^(|true|false|null|undefined|yes|no|y|n|t|f|on|off|ok|all|none|set|shown|seen|done|checked|basic|functional|essential|necessary|required|approved|(not)?accept(ed)?|accept-?all|agree(d)?|reject(ed)?|allow(ed)?|den(y|ied)|decline(d)?|disallow|disabled?|enabled?|hide|hidden|closed?|dismiss(ed)?|\d{1,5})$/i;
  const store = (kind, free) => (k, v = "") => {
    if (v === "$remove$") W[kind].removeItem(k);
    else {
      const x = { "''": "", emptyObj: "{}", emptyArr: "[]", "{}": "{}", "[]": "[]", $now$: String(Date.now()), $currentDate$: Date(), $currentISODate$: new Date().toISOString() }[v] ?? (free || TAME.test(v) ? v : null);
      if (x !== null) W[kind].setItem(k, x);
    }
  };
  const cookie = free => (n, v = "", ...more) => {
    const x = { $now$: String(Date.now()), $currentISODate$: new Date().toISOString() }[v] ?? v, path = (free ? more[1] : more[0]) || "/";
    if ((!free && !TAME.test(x)) || document.cookie.split(";").some(c => c.trim() === `${n}=${x}`)) return;
    document.cookie = `${n}=${x}; path=${path}; SameSite=Lax; max-age=31536000${location.protocol === "https:" ? "; Secure" : ""}`;
  };

  const constant = free => (path, s, ...more) => {
    const v = value(s, free), i = more.indexOf("stack"), there = i < 0 ? null : inStack(more[i + 1]);
    if (!v) return;
    reach(path, (o, k) => {
      const d = O.getOwnPropertyDescriptor(o, k);
      if (d && !d.configurable) return;
      let was = o[k];
      // (a value of another kind would show at once that somebody was here)
      if (was !== undefined && was !== null && v[0] !== undefined && v[0] !== null && typeof was !== typeof v[0]) return;
      O.defineProperty(o, k, { configurable: true, enumerable: d?.enumerable ?? true, get: () => (there && !there() ? was : v[0]), set: x => (was = x) });
    });
  };
  /** Puts `check` before every reading and writing of a property. */
  const before = (path, check) => reach(path, (o, k) => {
    const d = O.getOwnPropertyDescriptor(o, k);
    let v = o[k];
    if (d && !d.configurable) return;
    O.defineProperty(o, k, {
      configurable: true, enumerable: d?.enumerable ?? true,
      get() {
        check();
        return d?.get ? d.get.call(o) : v;
      },
      set(x) {
        check();
        if (d?.set) d.set.call(o, x);
        else v = x;
      },
    });
  });

  const DO = {
    "set-constant": constant(false),
    "trusted-set-constant": constant(true),
    "abort-on-property-read": path => reach(path, (o, k) => {
      const d = O.getOwnPropertyDescriptor(o, k);
      if (!d || d.configurable) O.defineProperty(o, k, { configurable: true, get: stop, set: noop });
    }),
    "abort-on-property-write": path => reach(path, (o, k) => {
      const d = O.getOwnPropertyDescriptor(o, k);
      if (!d || d.configurable) O.defineProperty(o, k, { configurable: true, get: () => undefined, set: stop });
    }),
    "abort-on-stack-trace": (path, p) => {
      const there = inStack(p);
      before(path, () => there() && stop());
    },
    "abort-current-script": (path, p, from) => {
      const f = fits(p), g = fits(from), own = document.currentScript;
      before(path, () => {
        const s = document.currentScript;
        if (!s || s === own || s.nodeName !== "SCRIPT") return;
        if (from ? s.src && g(s.src) : (!s.src || s.src.startsWith("data:")) && f(s.textContent || decodeURIComponent(s.src))) stop();
      });
    },
    "no-setTimeout-if": never("setTimeout"),
    "no-setInterval-if": never("setInterval"),
    "adjust-setTimeout": quicker("setTimeout"),
    "adjust-setInterval": quicker("setInterval"),
    "no-requestAnimationFrame-if": p => {
      const f = fits(p);
      wrap(W, "requestAnimationFrame", real => ({ apply: (_t, self, a) => R.apply(real, self, f(textOf(a[0])) ? [noop] : a) }));
    },
    "addEventListener-defuser": (type, p) => {
      const f = fits(type), g = fits(p);
      if (!type && !p) return;
      wrap(W.EventTarget.prototype, "addEventListener", real => ({ apply: (_t, self, a) => (f(String(a[0])) && g(textOf(a[1])) ? undefined : R.apply(real, self, a)) }));
    },
    "no-fetch-if": (p, as) => {
      refused.fetch.push([asked(p), as]);
      hearFetch();
    },
    "no-xhr-if": p => {
      refused.xhr.push([asked(p)]);
      hearXhr();
    },
    "no-window-open-if": (p = "", more = "", as = "") => {
      const f = fits(p === "1" ? more : p === "0" ? "!" + more : p), quiet = as || (p !== "0" && p !== "1" && more);
      const none = new Proxy(noop, { get: (_o, k) => (k === "closed" ? false : k === Symbol.toPrimitive ? () => "" : none), apply: () => undefined, set: () => true });
      wrap(W, "open", real => ({ apply: (_t, self, a) => (f(a.join(" ")) ? (quiet ? none : null) : R.apply(real, self, a)) }));
    },
    "json-prune": (cut, need, stack) => {
      if (!cut) return;
      const c = paths(cut), n = paths(need), there = stack ? inStack(stack) : () => true;
      const f = o => {
        if (o && typeof o === "object" && there()) prune(o, c, n);
        return o;
      };
      wrap(J, "parse", real => ({ apply: (_t, self, a) => f(R.apply(real, self, a)) }));
      wrap(W.Response.prototype, "json", real => ({ apply: (_t, self, a) => R.apply(real, self, a).then(f) }));
    },
    "json-prune-fetch-response": pruned("fetch"),
    "json-prune-xhr-response": pruned("xhr"),
    "trusted-replace-fetch-response": (p, by = "", at = "") => p && change("fetch", at, swap(p, by)),
    "trusted-replace-xhr-response": (p, by = "", at = "") => p && change("xhr", at, swap(p, by)),
    "remove-node-text": (n, p) => {
      const f = fits(p);
      eachNode(x => {
        if (named(x, n) && x.textContent && f(x.textContent)) x.textContent = "";
      });
    },
    "replace-node-text": (n, p, by = "", ...more) => {
      const i = more.indexOf("condition"), g = fits(i < 0 ? "" : more[i + 1]), f = fits(p), s = swap(p, by);
      eachNode(x => {
        if (named(x, n) && f(x.textContent) && g(x.textContent)) x.textContent = s(x.textContent);
      });
    },
    "remove-attr": (a, sel) => {
      const l = a.split("|").map(x => x.trim());
      keep(sel || l.map(x => `[${CSS.escape(x)}]`).join(), e => l.forEach(x => e.removeAttribute(x)));
    },
    "remove-class": (c, sel) => {
      const l = c.split("|").map(x => x.trim());
      keep(sel || l.map(x => "." + CSS.escape(x)).join(), e => e.classList.remove(...l));
    },
    "set-attr": (sel, a, v = "") => /^(|true|false|\d{1,5}|\[[\w-]+\])$/.test(v) && keep(sel, e => {
      const x = v[0] === "[" ? (e.getAttribute(v.slice(1, -1)) ?? "") : v;
      if (e.getAttribute(a) !== x) e.setAttribute(a, x);
    }),
    "set-cookie": cookie(false),
    "trusted-set-cookie": cookie(true),
    "remove-cookie": p => {
      const f = fits(p), h = location.hostname.split(".");
      const run = () => document.cookie.split(";").map(c => c.split("=")[0].trim()).filter(n => n && f(n)).forEach(n => {
        for (const d of ["", ...h.map((_x, i) => "; domain=." + h.slice(i).join("."))]) document.cookie = `${n}=; path=/${d}; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
      });
      run();
      W.addEventListener("beforeunload", run);
    },
    "set-local-storage-item": store("localStorage", false),
    "set-session-storage-item": store("sessionStorage", false),
    "trusted-set-local-storage-item": store("localStorage", true),
    "href-sanitizer": (sel, how = "text") => keep(sel, e => {
      if (e.nodeName !== "A") return;
      let to = how === "text" ? e.textContent.trim().replace(/[^\x21-\x7e].*$/s, "") : how[0] === "?" ? new URL(e.href).searchParams.get(how.slice(1)) : how[0] === "[" ? e.getAttribute(how.slice(1, -1)) : "";
      if (to && !/^https?:/i.test(to)) to = /^[\w-]+(\.[\w-]+)+(\/|$)/.test(to) ? "https://" + to : "";
      if (to && e.href !== to) e.href = to;
    }),
    noeval: () => {
      W.eval = noop;
    },
    "noeval-if": p => {
      const f = fits(p);
      wrap(W, "eval", real => ({ apply: (_t, self, a) => (f(String(a[0])) ? undefined : R.apply(real, self, a)) }));
    },
    nowebrtc: () => {
      class Deaf extends EventTarget {
        close() {}
        createDataChannel() {}
        createOffer() {
          return P.resolve({});
        }
        setLocalDescription() {
          return P.resolve();
        }
      }
      for (const k of ["RTCPeerConnection", "mozRTCPeerConnection", "webkitRTCPeerConnection"]) if (W[k]) O.defineProperty(W, k, { configurable: true, writable: true, value: Deaf });
    },
    "prevent-refresh": most => later(() => {
      const m = document.querySelector('meta[http-equiv="refresh" i]'), s = parseInt(m?.content, 10) || 0;
      if (m && (!most || s <= +most)) W.setTimeout(() => W.stop(), Math.max(0, s * 1000 - 100));
    }),
    "disable-newtab-links": () => document.addEventListener("click", e => e.target.closest?.("a[target=_blank]")?.removeAttribute("target"), true),
    "trusted-click-element": (sel, _need, ms) => later(() => W.setTimeout(() => {
      const left = sel.split(",").map(s => s.trim());
      let n = 0;
      const t = W.setInterval(() => {
        const e = document.querySelector(left[0]);
        if (e) {
          e.click();
          left.shift();
        }
        if (!left.length || ++n > 24) W.clearInterval(t);
      }, 250);
    }, +ms || 1)),
  };
  const SHORT = {
    set: "set-constant", "trusted-set": "trusted-set-constant", aopr: "abort-on-property-read", aopw: "abort-on-property-write", aost: "abort-on-stack-trace",
    acs: "abort-current-script", acis: "abort-current-script", "abort-current-inline-script": "abort-current-script",
    nostif: "no-setTimeout-if", "prevent-setTimeout": "no-setTimeout-if", nosiif: "no-setInterval-if", "prevent-setInterval": "no-setInterval-if",
    "nano-stb": "adjust-setTimeout", "nano-setTimeout-booster": "adjust-setTimeout", "nano-sib": "adjust-setInterval", "nano-setInterval-booster": "adjust-setInterval",
    norafif: "no-requestAnimationFrame-if", "prevent-requestAnimationFrame": "no-requestAnimationFrame-if", aeld: "addEventListener-defuser", "prevent-addEventListener": "addEventListener-defuser",
    "prevent-fetch": "no-fetch-if", "trusted-prevent-fetch": "no-fetch-if", "prevent-xhr": "no-xhr-if", "trusted-prevent-xhr": "no-xhr-if",
    nowoif: "no-window-open-if", "window.open-defuser": "no-window-open-if", "prevent-window-open": "no-window-open-if",
    "trusted-rpfr": "trusted-replace-fetch-response", rmnt: "remove-node-text", rpnt: "replace-node-text", "trusted-rpnt": "replace-node-text", "trusted-replace-node-text": "replace-node-text",
    ra: "remove-attr", rc: "remove-class", "cookie-remover": "remove-cookie", "prevent-eval-if": "noeval-if", "refresh-defuser": "prevent-refresh", "silent-noeval": "noeval",
  };
  for (const [name, ...a] of rules) {
    const n = name.replace(/\.js$/, "");
    try {
      DO[SHORT[n] ?? n]?.(...a);
    } catch {}
  }
})(JSON.parse(moonRules));
