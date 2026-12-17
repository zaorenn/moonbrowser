/** Elements without markup in strings: `el(doc, "button.moon-add", { title }, child, "text")`. */
const H = "http://www.w3.org/1999/xhtml", G = "http://www.w3.org/2000/svg";
export function el(doc, what, props = {}, ...kids) {
  const [tag, ...cls] = what.split("."), svg = ["svg", "path", "circle", "g"].includes(tag);
  const e = doc.createElementNS(svg ? G : H, tag);
  if (cls.length) e.setAttribute("class", cls.join(" "));
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && !svg && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
/** A line drawing, 20 wide. */
export const line = (doc, d, size = 18) => el(doc, "svg", { viewBox: "0 0 20 20", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, d.split("|").map(p => el(doc, "path", { d: p })));
