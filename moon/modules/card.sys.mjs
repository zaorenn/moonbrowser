/** The card of a space: its name, its stone, what it keeps to itself and how it goes out. Opens over its moon. And the bare view. */
import { onWindow } from "resource://moon/window.sys.mjs";
import { change, go, move, remove, spaceOf, spaces, step, wouldShut } from "resource://moon/spaces.sys.mjs";
import { settle, sitesOf } from "resource://moon/homes.sys.mjs";
import { el, line } from "resource://moon/dom.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

export const STONES = ["", "#DB3036", "#D9792F", "#C9A34A", "#6FA06A", "#4D9AA3", "#6C8FB8", "#B9778C"];

/** Before a space goes out directly again: its pages are closed, and that is said first. */
export function mayGoOut(w, id) {
  const n = wouldShut(id);
  return !n || Services.prompt.confirm(w, t("directTitle"), t("directAsk", n, spaceOf(id).name));
}

function card(w, at, id) {
  const doc = w.document, s = spaceOf(id);
  doc.getElementById("moon-card")?.remove();
  const put = to => change(id, to);
  const flip = (key, label, note) => {
    const b = el(doc, "button.moon-flip", { role: "switch", "aria-checked": String(!!s[key]), onclick: () => {
      s[key] = !s[key];
      b.setAttribute("aria-checked", String(s[key]));
      put({ [key]: s[key] });
    } }, el(doc, "span", {}, el(doc, "b", {}, label), el(doc, "small", {}, note)), el(doc, "i"));
    return b;
  };
  const name = el(doc, "input.moon-field", { value: s.name, "aria-label": t("name"), maxlength: "60", spellcheck: "false", onchange: () => name.value.trim() && put({ name: name.value.trim() }) });
  const stones = el(doc, "div.moon-stones", { role: "radiogroup", "aria-label": t("stone") }, STONES.map(c => el(doc, "button", { role: "radio", "aria-checked": String((s.stone || "").toUpperCase() === c.toUpperCase()), style: c ? `--stone:${c}` : "", "aria-label": c || t("sameStone"), title: c ? "" : t("sameStone"), onclick: e => {
    stones.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b === e.currentTarget)));
    put({ stone: c });
  } })));
  const ways = el(doc, "div.moon-cut", { role: "radiogroup", "aria-label": t("way") }, [["", "direct"], ["tunnel", "tunnel"], ["tor", "tor"]].map(([v, k]) => el(doc, "button", { role: "radio", "aria-checked": String(s.way === v), onclick: e => {
    if (!v && !mayGoOut(w, id)) return;
    ways.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b === e.currentTarget)));
    put({ way: v });
  } }, t(k))));
  const gone = el(doc, "button.moon-quiet", { onclick: () => {
    if (!gone.hasAttribute("sure")) {
      gone.setAttribute("sure", "");
      gone.textContent = t(s.way || s.night ? "sureShut" : "sure");
      return;
    }
    c.hidePopover();
    remove(id);
  } }, t("remove"));
  // the sites that are at home here (given in a tab's menu); a press lets one go
  const here = sitesOf(id), sites = !here.length ? [] : [el(doc, "p", {}, t("sites")), el(doc, "div.moon-sites", {}, here.map(h => el(doc, "button", { title: t("siteGone", h), "aria-label": t("siteGone", h), onclick: e => {
    settle(h, "");
    e.currentTarget.remove();
  } }, el(doc, "span", {}, h), line(doc, "M6 6l8 8|M14 6l-8 8", 12))))];
  const c = el(doc, "div.moon-glass", { id: "moon-card", popover: "auto", role: "dialog", "aria-label": s.name, onkeydown: e => {
    if (e.key === "Enter") c.hidePopover();
    e.stopPropagation();
  } }, name, stones, flip("own", t("own"), t("ownTip")), flip("night", t("night"), t("nightTip")), el(doc, "p", {}, t("way")), ways, ...sites, spaces().list.length > 1 && gone);
  doc.body.append(c);
  c.showPopover();
  const r = at.getBoundingClientRect(), b = c.getBoundingClientRect();
  c.style.left = Math.max(8, Math.min(w.innerWidth - b.width - 8, r.left - 10)) + "px";
  c.style.top = Math.max(8, r.top - b.height - 12) + "px";
  c.addEventListener("toggle", e => e.newState === "closed" && c.remove());
  name.select();
}

function menu(w) {
  const doc = w.document, m = doc.createXULElement("menu"), p = doc.createXULElement("menupopup");
  m.id = "moon-move";
  m.setAttribute("label", t("moveHere"));
  m.append(p);
  p.addEventListener("popupshowing", () => {
    p.replaceChildren(...spaces().list.filter(s => s.id !== w.moon.space).map(s => {
      const i = doc.createXULElement("menuitem");
      i.setAttribute("label", s.name);
      i.addEventListener("command", () => {
        const x = w.TabContextMenu.contextTab;
        move(w, x.multiselected ? w.gBrowser.selectedTabs : [x], s.id);
      });
      return i;
    }));
  });
  const all = doc.getElementById("tabContextMenu");
  all.insertBefore(m, doc.getElementById("context_moveTabOptions") ?? null);
  all.addEventListener("popupshowing", () => (m.hidden = spaces().list.length < 2));
}

/* ── bare: the page has the window to itself; bar and rail wait behind its edges ── */
export function bare(w, on = w.document.documentElement.getAttribute("moon-mode") !== "bare") {
  const root = w.document.documentElement;
  if (on) root.setAttribute("moon-mode", "bare");
  else root.removeAttribute("moon-mode");
  root.removeAttribute("moon-show");
  Services.prefs.setBoolPref("moon.bare", on);
}
function edges(w) {
  const doc = w.document, root = doc.documentElement, parts = { top: doc.getElementById("navigator-toolbox"), side: doc.getElementById("sidebar-container") };
  let gone = 0;
  const show = side => {
    w.clearTimeout(gone);
    root.setAttribute("moon-show", side);
  };
  const hide = () => {
    w.clearTimeout(gone);
    gone = w.setTimeout(() => {
      const p = parts[root.getAttribute("moon-show")];
      if (p?.matches(":hover") || p?.contains(doc.activeElement) || doc.querySelector("#urlbar[focused], panel[panelopen], #moon-card:popover-open")) return hide();
      root.removeAttribute("moon-show");
    }, 320);
  };
  for (const side of ["top", "side"]) {
    doc.body.append(el(doc, `i.moon-edge.${side}`, { onmouseenter: () => show(side) }));
    parts[side]?.addEventListener("mouseleave", () => root.getAttribute("moon-mode") === "bare" && hide());
  }
  doc.getElementById("urlbar").addEventListener("focus", () => root.getAttribute("moon-mode") === "bare" && (show("top"), hide()), true);
  if (Services.prefs.getBoolPref("moon.bare", false)) bare(w, true);
}

export function start() {
  onWindow(w => {
    if (!w.moon.strip) return;
    w.moon.card = (at, id) => card(w, at, id);
    menu(w);
    edges(w);
    w.addEventListener("keydown", e => {
      if (e.defaultPrevented || e.isComposing) return;
      const plain = !e.ctrlKey && !e.shiftKey && !e.metaKey;
      if (plain && e.altKey && /^Digit[1-9]$/.test(e.code)) {
        const s = spaces().list[+e.code[5] - 1];
        if (s) go(w, s.id);
      } else if (plain && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) step(w, e.key === "ArrowUp" ? -1 : 1);
      else if (plain && !e.altKey && e.key === "F8") bare(w);
      else return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  });
}
