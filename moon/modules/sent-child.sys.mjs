/** Files put into a page (chosen, dropped or pasted): their places on this PC, told to the browser. The page itself sees none of it. */
export class MoonSentChild extends JSWindowActorChild {
  handleEvent(e) {
    if (!e.isTrusted) return;
    const files = e.type === "change" ? (e.target?.localName === "input" && e.target.type === "file" ? e.target.files : null) : e.type === "drop" ? e.dataTransfer?.files : e.clipboardData?.files;
    // (a whole folder of hundreds is a backup, not a thing one goes back to)
    if (!files?.length || files.length > 20) return;
    const list = [...files].map(f => ({ path: f.mozFullPath, size: f.size, mtime: f.lastModified })).filter(f => f.path && f.size);
    if (list.length) this.sendAsyncMessage("Files", list);
  }
}
