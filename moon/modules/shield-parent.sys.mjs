/** A page asks which of its names are to be hidden. */
import { hidden } from "resource://moon/shield.sys.mjs";

export class MoonShieldParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    return name === "Hide" && Array.isArray(data) ? hidden(data) : [];
  }
}
