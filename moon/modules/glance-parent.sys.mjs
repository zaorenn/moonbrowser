import { glance, close, glanced } from "resource://moon/glance.sys.mjs";

export class MoonGlanceParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    const b = this.browsingContext.top.embedderElement, w = b?.ownerGlobal ?? b?.documentGlobal, tab = w?.gBrowser?.getTabForBrowser(b);
    if (!tab) return;
    if (name === "Escape" && glanced(tab)) close(w);
    // (only an address the page really shows; the page cannot reach anything else through here)
    else if (name === "Glance" && /^https?:\/\//.test(data?.href ?? "")) glance(w, String(data.href).slice(0, 8192), tab);
  }
}
