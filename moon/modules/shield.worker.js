/**
 * Reads filter lists and sorts their rules by who can use them: net rules for the engine's own matcher, what to hide and what to patch
 * per site (in 1024 small boxes, so that a page only opens those of its own name), what to hide anywhere, and sites that only pop up.
 */
"use strict";
const BOXES = 1024;
const box = s => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % BOXES;
};
// what only an extension could do with a request; taken as a plain block it would break pages
const ODD = /(?:^|,)(?:removeparam|queryprune|csp|permissions|replace|uritransform|urlskip|header|redirect-rule|rewrite|urltransform|cookie|reason|ipaddress|requestheader|message|responseheader|method|to|strict1p|strict3p)(?:[=,]|$)/;
const STEPS = /:(?:has-text|upward|matches-path|min-text-length|matches-attr|matches-css(?:-before|-after)?|xpath|watch-attr|others|matches-media|matches-prop|if|if-not|nth-ancestor|contains|shadow|-abp-[a-z-]+)\(/;

/** "a, 'b, c', d\, e" and its parts. */
function parts(s) {
  const out = [];
  let i = 0;
  while (i <= s.length) {
    while (s[i] === " ") i++;
    const q = s[i];
    if (q === "'" || q === '"' || q === "`") {
      let j = i + 1;
      while (j < s.length && s[j] !== q) j += s[j] === "\\" ? 2 : 1;
      const rest = s.slice(j + 1).match(/^\s*(,|$)/);
      if (s[j] === q && rest) {
        out.push(s.slice(i + 1, j).replaceAll("\\" + q, q));
        i = j + 1 + rest[0].length;
        if (rest[1] === "") break;
        continue;
      }
    }
    let j = i, v = "";
    while (j < s.length && s[j] !== ",") {
      if (s[j] === "\\" && s[j + 1] === ",") {
        v += ",";
        j += 2;
      } else v += s[j++];
    }
    out.push(v.trim());
    if (j >= s.length) break;
    i = j + 1;
  }
  return out;
}

/** A selector with steps no style sheet knows, cut into them; null when one is not known here either. */
function steps(sel) {
  const out = [];
  let rest = sel, css = "", m;
  while ((m = /:(has-text|contains|upward|nth-ancestor|matches-path|min-text-length|matches-attr|matches-css(?:-before|-after)?|xpath|watch-attr|others|matches-media|matches-prop|if|if-not|shadow|-abp-[a-z-]+)\(/.exec(rest))) {
    if (!/^(has-text|contains|upward|nth-ancestor|matches-path|min-text-length)$/.test(m[1])) return null;
    css += rest.slice(0, m.index);
    // (inside a :not() or :has() it would mean something else)
    if ((css.match(/\(/g) ?? []).length !== (css.match(/\)/g) ?? []).length) return null;
    let d = 1, i = m.index + m[0].length;
    const from = i;
    for (; i < rest.length && d; i++) {
      if (rest[i] === "\\") i++;
      else if (rest[i] === "(") d++;
      else if (rest[i] === ")") d--;
    }
    if (d) return null;
    if (css.trim()) out.push(["css", css.trim()]);
    css = "";
    out.push([m[1] === "contains" ? "has-text" : m[1] === "nth-ancestor" ? "upward" : m[1], rest.slice(from, i - 1)]);
    rest = rest.slice(i);
  }
  if ((css + rest).trim()) out.push(["css", (css + rest).trim()]);
  return out.length ? out : null;
}

/**
 * The engine tells its matcher a request's site (x.com), not its host (ads.x.com), so "||ads.x.com^" would never fit. What is told in full
 * is the address: the same rule as two plain patterns, for the host and for what lies under it. A rule's own sites are cut to what is told.
 */
const TWO = /\.(?:com?|net|org|gov|edu|gen|web|info|biz|ac|or|ne|go|k12|bel|pol|av|dr|mil|tv|nom|art|ltd|plc|me|sch|nhs)\.[a-z]{2}$/;
const siteOf = h => h.split(".").slice(TWO.test(h) ? -3 : -2).join(".");
function told(line) {
  const cut = line.lastIndexOf("$"), has = cut > 0 && /^[\w~,=|.*:/-]+$/.test(line.slice(cut + 1)) && !line.slice(cut).includes("/");
  let opt = has ? line.slice(cut) : "";
  const rule = has ? line.slice(0, cut) : line;
  if (/[$,](?:domain|from)=/.test(opt)) opt = opt.replace(/([$,])(?:domain|from)=([^,]+)/, (_m, a, l) => a + "domain=" + [...new Set(l.split("|").map(d => (d[0] === "~" ? "~" + siteOf(d.slice(1)) : d.endsWith(".*") ? d : siteOf(d))))].join("|"));
  const m = /^(@@)?\|\|([\w-]+(?:\.[\w-]+){2,})(?=[\^/:?]|$)(.*)$/.exec(rule);
  if (!m) return [rule + opt];
  // (a host that ends without a mark would also fit longer ones)
  const rest = m[3] || "^";
  return [`${m[1] ?? ""}://${m[2]}${rest}${opt}`, `${m[1] ?? ""}.${m[2]}${rest}${opt}`];
}

const first = s => /^[.#](?:[\w-]|[^\x00-\x7f])+/.exec(s)?.[0];

function read(lists) {
  const net = [], site = new Map(), any = new Map(), attr = [], off = new Set(), pops = new Set(), notAny = new Set();
  const at = d => site.get(d) ?? (site.set(d, {}), site.get(d));
  const put = (d, k, v) => (at(d)[k] ??= []).push(v);
  for (const { text, trusted } of lists) {
    let skip = 0;
    for (let line of text.split("\n")) {
      line = line.trim();
      if (!line) continue;
      // (conditions: what is meant for Firefox counts, what asks for more of an extension does not)
      if (line.startsWith("!#")) {
        if (line.startsWith("!#if")) skip = skip || /^!#if\s+\(?\s*(!env_firefox|env_chromium|env_mobile|env_safari|env_mv3|env_edge|false|ext_abp|adguard|cap_html_filtering\b|ext_devbuild)/.test(line) ? skip + 1 : 0;
        else if (line.startsWith("!#else")) skip = skip ? 0 : 1;
        else if (line.startsWith("!#endif")) skip = skip ? skip - 1 : 0;
        continue;
      }
      if (skip || line[0] === "!" || (line[0] === "[" && line.endsWith("]"))) continue;
      const m = /#(@?)(\?|\$|\$\?|%)?#/.exec(line);
      if (m && line[m.index - 1] !== " ") {
        page(line, m, trusted);
        continue;
      }
      // a net rule
      const cut = line.lastIndexOf("$"), opt = cut > 0 && !line.slice(cut).includes("/") ? line.slice(cut + 1) : "", rule = opt ? line.slice(0, cut) : line;
      if (/(?:^|,)(?:generichide|ghide|elemhide|ehide)(?:,|$)/.test(opt)) {
        const h = /^@@\|\|([\w.-]+)\^?/.exec(rule)?.[1];
        if (h) off.add(h);
        continue;
      }
      if (/(?:^|,)(?:popup|popunder)(?:,|$)/.test(opt)) {
        const h = /^\|\|([\w.-]+)\^?$/.exec(rule)?.[1];
        if (h && !/domain=|from=/.test(opt)) pops.add(h);
        if (/^(?:popup|popunder|third-party|3p|,)+$/.test(opt)) continue;
      }
      if (ODD.test(opt) || /(?:^|,)(?:inline-script|inline-font|specifichide|shide)(?:,|$)/.test(opt)) continue;
      net.push(...told(line));
    }
  }
  function page(line, m, trusted) {
    let sel = line.slice(m.index + m[0].length).trim();
    const un = m[1] === "@", names = line.slice(0, m.index).split(",").map(s => s.trim()).filter(Boolean);
    if (!sel || m[2] === "%" || sel[0] === "^" || names.some(n => n[0] === "/" || n.endsWith(">>"))) return;
    const yes = names.filter(n => n[0] !== "~" && n !== "*"), no = names.filter(n => n[0] === "~").map(n => n.slice(1));
    if (sel.startsWith("+js(")) {
      if (!sel.endsWith(")")) return;
      const a = parts(sel.slice(4, -1));
      if (a[0].startsWith("trusted-") && !trusted) return;
      const v = JSON.stringify(a);
      for (const d of yes) put(d, un ? "J" : "j", v);
      for (const d of no) put(d, "J", v);
      return;
    }
    let style = "";
    const st = /:style\(([^{}]*)\)$/.exec(sel);
    if (st) {
      if (/url\(|\\|expression/i.test(st[1])) return;
      style = st[1];
      sel = sel.slice(0, st.index);
    } else if (m[2]?.startsWith("$")) return;
    else if (sel.endsWith(":remove()")) sel = sel.slice(0, -9);
    if (!sel || /[{}]/.test(sel) || /:(remove|style|remove-attr|remove-class)\(/.test(sel)) return;
    if (STEPS.test(sel)) {
      const s = style || un ? null : steps(sel);
      if (s) for (const d of yes) put(d, "p", s);
      return;
    }
    if (un) {
      if (!yes.length) notAny.add(sel);
      for (const d of yes) put(d, "U", sel);
      return;
    }
    if (style) {
      for (const d of yes) put(d, "s", `${sel}{${style}}`);
      return;
    }
    for (const d of yes) put(d, "h", sel);
    if (!yes.length) {
      const k = first(sel);
      if (!k) attr.push(sel);
      else if (any.has(k)) any.get(k).push(sel);
      else any.set(k, [sel]);
    }
    for (const d of no) put(d, "U", sel);
  }
  for (const s of notAny) {
    const k = first(s), l = any.get(k)?.filter(x => x !== s);
    if (l?.length) any.set(k, l);
    else if (l) any.delete(k);
  }
  for (const d of off) at(d).g = 1;
  const boxes = Array.from({ length: BOXES }, () => null);
  for (const [d, v] of site) (boxes[box(d)] ??= {})[d] = v;
  const css = attr.filter(s => !notAny.has(s)).map(s => `${s}{display:none!important}`).join("\n");
  // what is sent back is laid out to be kept small: the network rules as the bytes the engine reads (the browser writes them to disk
  // and keeps nothing), and the hiding rules that hang on a class or an id as one text with a table to find each by its name
  const bytes = new TextEncoder().encode("! MoonBrowser\n" + net.join("\n") + "\n");
  // name \x01 selector \x02 selector … \n, one name a line
  const anyText = Array.from(any, ([k, l]) => k + "\x01" + l.join("\x02") + "\n").join("");
  return { net: bytes, rules: net.length, boxes: boxes.map(b => (b ? JSON.stringify(b) : "")), any: anyText, css, pops: [...pops], sites: site.size };
}

self.onmessage = ({ data }) => {
  try {
    const out = read(data.lists);
    self.postMessage({ id: data.id, out }, [out.net.buffer]);
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e) + e.stack });
  }
};
