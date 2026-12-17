export class MoonGuardChild extends JSWindowActorChild {
  handleEvent() {
    if (this.told) return;
    this.told = true;
    this.sendAsyncMessage("Password");
  }
}
