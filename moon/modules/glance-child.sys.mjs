/** Alt and a click on a link: the link is glanced at (see glance.sys.mjs) instead of followed. */
export class MoonGlanceChild extends JSWindowActorChild {
  handleEvent(e) {
    if (e.type === "keydown") {
      if (e.key === "Escape" && !e.defaultPrevented) this.sendAsyncMessage("Escape");
      return;
    }
    if (e.button !== 0 || !e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
    const a = e.composedTarget?.closest?.("a[href]") ?? e.target?.closest?.("a[href]");
    if (!a || !/^https?:$/.test(a.protocol)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.sendAsyncMessage("Glance", { href: a.href });
  }
}
