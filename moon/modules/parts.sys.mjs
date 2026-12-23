/** The engine's own parts that lie elsewhere in one version of it than in another: asked for by name, found where they are. */
const AT = {
  MigrationUtils: ["moz-src:///browser/components/migration/MigrationUtils.sys.mjs", "resource:///modules/MigrationUtils.sys.mjs"],
  SessionStore: ["moz-src:///browser/components/sessionstore/SessionStore.sys.mjs", "resource:///modules/sessionstore/SessionStore.sys.mjs"],
  TabStateFlusher: ["moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs", "resource:///modules/sessionstore/TabStateFlusher.sys.mjs"],
  ContextualIdentityService: ["moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs", "resource://gre/modules/ContextualIdentityService.sys.mjs"],
  ContentClassifierRemoteSettingsClient: ["moz-src:///toolkit/components/content-classifier/ContentClassifierRemoteSettingsClient.sys.mjs", "resource://gre/modules/ContentClassifierRemoteSettingsClient.sys.mjs"],
};
const got = new Map();
export function part(name) {
  if (!got.has(name)) {
    let last;
    for (const url of AT[name]) {
      try {
        got.set(name, ChromeUtils.importESModule(url)[name]);
        return got.get(name);
      } catch (e) {
        last = e;
      }
    }
    throw last;
  }
  return got.get(name);
}
/** The same, loaded only when they are first used. */
export const parts = names => Object.defineProperties({}, Object.fromEntries(names.map(n => [n, { get: () => part(n), enumerable: true }])));
