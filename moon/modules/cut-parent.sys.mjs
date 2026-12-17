/** Says what happened to the way out of the space a failed page belongs to (see cut-child). */
import { spaces } from "resource://moon/spaces.sys.mjs";
import { state, proxy, warm } from "resource://moon/tunnel.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

function space(jar) {
  return jar ? spaces().list.find(s => s.way && Services.prefs.getIntPref(`moon.jar.${s.id}`, 0) === jar) : null;
}

export function words(s, host, st = state, p = proxy()) {
  const go = [{ id: "retry", label: t("cutRetry"), primary: true }], set = { id: "settings", label: t("cutSettings") };
  const kept = t("cutKept");
  if (s.way === "tunnel") {
    if (!p) return { title: t("cutNoProxy"), text: [t("cutNoProxyS", s.name), kept], buttons: [{ ...set, primary: true }] };
    return { title: t("cutProxy"), text: [t("cutProxyS", s.name, p.host, p.port), kept], buttons: [...go, set] };
  }
  if (st.failed || st.tor < 100)
    return { title: t("cutTor"), text: [t("cutTorS", s.name), ...(st.failed ? [t("cutWhy", st.failed)] : []), kept], buttons: [{ id: "open", label: t("cutOpen"), primary: true }, set] };
  return { title: t("cutFar", host), text: [t("cutFarS", host)], buttons: [...go, set] };
}

export class MoonCutParent extends JSWindowActorParent {
  async receiveMessage({ name, data }) {
    const s = space(this.browsingContext.originAttributes?.userContextId ?? 0);
    if (name === "Way") return s ? words(s, String(data?.host ?? "").slice(0, 255)) : null;
    if (name === "Open" && s?.way === "tor") return warm().then(() => true, () => false);
    if (name === "Settings") {
      const w = this.browsingContext.top.embedderElement?.ownerGlobal ?? this.browsingContext.top.embedderElement?.documentGlobal;
      if (w) ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(w, "tunnel");
    }
    return null;
  }
}
