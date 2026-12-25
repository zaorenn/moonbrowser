/** Says what happened to the way out of the space a failed page belongs to (see cut-child). */
import { state, proxy, warm, wayOf } from "resource://moon/tunnel.sys.mjs";
import { t } from "resource://moon/text.sys.mjs";

export function words(s, host, st = state, p = proxy()) {
  const go = [{ id: "retry", label: t("cutRetry"), primary: true }], set = { id: "settings", label: t("cutSettings") };
  const v = s.vpn ? "V" : "", kept = t("cutKept" + v);
  if (s.way === "tunnel") {
    if (!p) return { title: t("cutNoProxy" + v), text: [t("cutNoProxyS" + v, s.name), kept], buttons: [{ ...set, primary: true }] };
    return { title: t("cutProxy"), text: [t("cutProxyS" + v, s.name ?? p.host, v ? p.port : p.host, p.port), kept], buttons: [...go, set] };
  }
  if (st.failed || st.tor < 100)
    return { title: t("cutTor" + v), text: [t("cutTorS" + v, s.name), ...(st.failed ? [t("cutWhy", st.failed)] : []), kept], buttons: [{ id: "open", label: t("cutOpen"), primary: true }, set] };
  return { title: t("cutFar", host), text: [t("cutFarS", host)], buttons: [...go, set] };
}

export class MoonCutParent extends JSWindowActorParent {
  async receiveMessage({ name, data }) {
    const oa = this.browsingContext.originAttributes, s = wayOf(oa?.userContextId ?? 0, !!oa?.privateBrowsingId);
    if (name === "Way") return s ? words(s, String(data?.host ?? "").slice(0, 255)) : null;
    if (name === "Open" && s?.way === "tor") return warm().then(() => true, () => false);
    if (name === "Settings") {
      const w = this.browsingContext.top.embedderElement?.ownerGlobal ?? this.browsingContext.top.embedderElement?.documentGlobal;
      if (w) ChromeUtils.importESModule("resource://moon/start.sys.mjs").openSettings(w, "tunnel");
    }
    return null;
  }
}
