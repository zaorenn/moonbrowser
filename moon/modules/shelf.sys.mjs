/**
 * Evrensel Raf: "Put on the shelf" in the page's menu puts the link, the selected text or the page itself on the family's one
 * shelf, where the launcher's notch and MoonFiles show it. The chrome cannot take the shelf's lock, so the launcher's command line
 * does the writing (`foolmoon.exe --shelf <kind> <value> moonbrowser`). Nothing from a private window goes on it.
 */
import { sharedDir } from "resource://moon/look.sys.mjs";
import { onWindow } from "resource://moon/window.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, { Subprocess: "resource://gre/modules/Subprocess.sys.mjs" });

/** A family app's program, from the shared apps.json; null when it is not on this PC. */
export async function appExe(id) {
  try {
    const text = await IOUtils.readUTF8(PathUtils.join(sharedDir(), "apps.json"));
    const exe = JSON.parse(text.replace(/^\uFEFF/, ""))?.[id]?.exe;
    return exe && (await IOUtils.exists(exe)) ? exe : null;
  } catch {
    return null;
  }
}

/** What a right click offers to put on the shelf: the link under it, else the selection, else the page. Pure. */
export function whatOf({ link, selection, page, isPrivate }) {
  if (isPrivate) return null;
  const web = u => /^(https?:\/\/|magnet:)/i.test(u ?? "") && !/\s/.test(u);
  if (link && web(link)) return { kind: "link", value: link };
  const s = (selection ?? "").trim();
  if (s) return { kind: "text", value: s.slice(0, 8000) };
  if (page && /^https?:\/\//i.test(page)) return { kind: "link", value: page.replace(/#.*$/, "") };
  return null;
}

/**
 * Not her yerde: what "Send to MoonNotes" sends, the selection (else the link, else the page by its title), with the page it came
 * from. Nothing from a private window. Pure.
 */
export function noteOf({ link, selection, page, title, isPrivate }) {
  if (isPrivate) return null;
  const at = /^https?:\/\//i.test(page ?? "") ? page.replace(/#.*$/, "") : "";
  const s = (selection ?? "").trim();
  if (s) return { text: s.slice(0, 16000), at };
  if (link && /^https?:\/\//i.test(link) && !/\s/.test(link)) return { text: link, at };
  if (at) return { text: `[${(title || at).replace(/[\[\]]/g, "").trim()}](${at})`, at: "" };
  return null;
}

/** Sends a note to MoonNotes through the launcher (`foolmoon.exe --note moonbrowser <where> <text>`); whether it took it. */
export async function sendNote(note) {
  const exe = await appExe("launcher");
  if (!exe || !note) return false;
  try {
    const p = await lazy.Subprocess.call({ command: exe, arguments: ["--note", "moonbrowser", note.at, note.text], stderr: "ignore" });
    return (await p.wait()).exitCode === 0;
  } catch (e) {
    console.warn("moon: note", e);
    return false;
  }
}

/** Puts it on the shelf; whether the launcher took it. */
export async function put(what) {
  const exe = await appExe("launcher");
  if (!exe || !what) return false;
  try {
    const p = await lazy.Subprocess.call({ command: exe, arguments: ["--shelf", what.kind, what.value, "moonbrowser"], stderr: "ignore" });
    const { exitCode } = await p.wait();
    return exitCode === 0;
  } catch (e) {
    console.warn("moon: shelf", e);
    return false;
  }
}

export function start() {
  onWindow(w => {
    const doc = w.document, menu = doc.getElementById("contentAreaContextMenu");
    if (!menu) return;
    const i = doc.createXULElement("menuitem");
    i.id = "moon-shelf";
    let what = null;
    i.addEventListener("command", () => put(what));
    menu.insertBefore(i, doc.getElementById("context-sep-navigation")?.nextSibling ?? null);
    const n = doc.createXULElement("menuitem");
    n.id = "moon-note";
    n.setAttribute("label", t("sendNote"));
    let note = null;
    n.addEventListener("command", () => sendNote(note));
    menu.insertBefore(n, i.nextSibling);
    const isPrivate = () => doc.documentElement.hasAttribute("privatebrowsingmode");
    // Ctrl+Alt+N or Alt+Shift+N: selected text (if any) or the page in front, to MoonNotes
    w.addEventListener("keydown", e => {
      const ctrlAltN = e.ctrlKey && e.altKey && !e.shiftKey && e.code === "KeyN";
      const altShiftN = !e.ctrlKey && e.altKey && e.shiftKey && e.code === "KeyN";
      if (!ctrlAltN && !altShiftN) return;
      const b = w.gBrowser?.selectedBrowser;
      const sel = w.gContextMenu?.isTextSelected ? w.gContextMenu.selectionInfo?.fullText ?? "" : "";
      const it = noteOf({ selection: sel, page: b?.currentURI?.spec, title: b?.contentTitle, isPrivate: isPrivate() });
      if (!it) return;
      e.preventDefault();
      sendNote(it);
    }, true);
    menu.addEventListener("popupshowing", e => {
      if (e.target !== menu) return;
      const c = w.gContextMenu;
      what = c && whatOf({
        link: c.onLink ? c.linkURL : "",
        selection: c.isTextSelected ? c.selectionInfo?.fullText ?? c.textSelected : "",
        page: c.onLink || c.isTextSelected || c.onImage || c.onTextInput ? "" : w.gBrowser.currentURI?.spec,
        isPrivate: doc.documentElement.hasAttribute("privatebrowsingmode"),
      });
      note = c && noteOf({
        link: c.onLink ? c.linkURL : "",
        selection: c.isTextSelected ? c.selectionInfo?.fullText ?? c.textSelected : "",
        page: w.gBrowser.currentURI?.spec,
        title: w.gBrowser.selectedBrowser?.contentTitle,
        isPrivate: isPrivate(),
      });
      n.hidden = !note;
      i.hidden = !what;
      if (what) i.setAttribute("label", t(what.kind === "text" ? "shelfText" : c.onLink ? "shelfLink" : "shelfPage"));
    });
  });
}
