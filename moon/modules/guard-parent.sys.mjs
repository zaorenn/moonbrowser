/** A page asks for a password: the guard is told by the browser itself which host that is, not by the page. */
import { asked } from "resource://moon/guard.sys.mjs";

export class MoonGuardParent extends JSWindowActorParent {
  receiveMessage() {
    const b = this.browsingContext.top.embedderElement;
    try {
      if (b) asked(b, this.manager.documentPrincipal.host).catch(console.error);
    } catch {}
  }
}
