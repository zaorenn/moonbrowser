import { hushed } from "resource://moon/spaces.sys.mjs";
import { chosen } from "resource://moon/sent.sys.mjs";

export class MoonSentParent extends JSWindowActorParent {
  receiveMessage({ data }) {
    const top = this.browsingContext?.top;
    if (top?.embedderElement && !top.usePrivateBrowsing && !hushed(top.originAttributes?.userContextId ?? 0)) chosen(top, data);
  }
}
