/**
 * The page the engine shows when a page could not be had, in a space that goes out another way: in place of the engine's words (which
 * blame "the proxy" and send one to a network administrator), what happened to this space's way, and what can be done about it.
 */
const MAYBE = new Set(["proxyConnectFailure", "proxyResolveFailure", "netReset", "netTimeout", "connectionFailure", "netInterrupt"]);

export class MoonCutChild extends JSWindowActorChild {
  async handleEvent() {
    const doc = this.document, q = new URLSearchParams(doc.documentURI.split("?")[1] ?? "");
    if (!MAYBE.has(q.get("e"))) return;
    let host = "";
    try {
      host = new URL(q.get("u")).host;
    } catch {}
    const say = await this.sendQuery("Way", { e: q.get("e"), host }).catch(() => null);
    if (!say || !doc.defaultView) return;
    // (the page for a failed address, or the one for a site that would not come over HTTPS)
    const box = doc.querySelector("net-error-card") ? doc.body : doc.getElementById("text-container") ?? doc.querySelector("main.container");
    if (!box) return;
    const E = (tag, cls, text) => Object.assign(doc.createElement(tag), cls ? { className: cls } : {}, text ? { textContent: text } : {});
    const own = E("div", "moon-cut");
    own.append(E("h1", "title-text", say.title), ...say.text.map(p => E("p", "", p)));
    const row = E("div", "button-container");
    for (const b of say.buttons) {
      const x = E("button", b.primary ? "primary" : "", b.label);
      x.dataset.moon = b.id;
      x.addEventListener("click", () => this.act(b.id));
      row.append(x);
    }
    own.append(row);
    // (the page allows no style of its own; a sheet made in script is not one it can refuse)
    const sheet = new this.contentWindow.CSSStyleSheet();
    sheet.replaceSync("net-error-card, :is(#text-container, main.container) > :not(.moon-cut) { display: none !important; } body > .moon-cut { max-width: 620px; margin: 18vh auto 0; padding: 0 32px; } .moon-cut h1 { font-size: 1.7em; font-weight: 600; } .moon-cut .button-container { display: flex; gap: 8px; justify-content: end; margin-top: 18px; }");
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    box.append(own);
    doc.title = say.title;
  }
  /** What the page shows, and a press on one of its buttons: how the browser (and its tests) look at it from outside. */
  receiveMessage({ name, data }) {
    const doc = this.document;
    if (name === "Press") return void doc.querySelector(`.moon-cut [data-moon="${data}"]`)?.click();
    return {
      title: doc.querySelector(".moon-cut h1")?.textContent ?? "",
      text: doc.body?.innerText ?? "",
      buttons: [...doc.querySelectorAll(".moon-cut button")].map(b => b.dataset.moon),
      shown: [...doc.querySelectorAll("body > net-error-card, body > .moon-cut, :is(#text-container, main.container) > *")].filter(e => this.contentWindow.getComputedStyle(e).display !== "none").map(e => e.className),
    };
  }
  async act(what) {
    if (what === "open") await this.sendQuery("Open").catch(() => {});
    if (what === "settings") return this.sendAsyncMessage("Settings");
    this.contentWindow?.location.reload();
    return undefined;
  }
}
