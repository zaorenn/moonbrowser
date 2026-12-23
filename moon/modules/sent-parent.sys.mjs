import { chosen } from "resource://moon/sent.sys.mjs";

export class MoonSentParent extends JSWindowActorParent {
  receiveMessage({ data }) {
    const top = this.browsingContext?.top;
    if (top?.embedderElement && !top.usePrivateBrowsing) chosen(top, data);
  }
}
