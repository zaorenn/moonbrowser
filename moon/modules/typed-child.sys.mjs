/** Says once that something was typed into a page: such a page is not put to rest (see rest.sys.mjs). What was typed is not looked at. */
export class MoonTypedChild extends JSWindowActorChild {
  #said = false;
  handleEvent(e) {
    if (this.#said || !e.isTrusted) return;
    this.#said = true;
    this.sendAsyncMessage("Typed");
  }
}
