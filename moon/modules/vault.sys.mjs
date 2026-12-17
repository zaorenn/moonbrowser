/**
 * Passwords of one's own: a login saved in a space is filled and offered only in that space. Logins saved before (or brought in from
 * another browser) belong to the first space, whose cookies are the browser's own. The space a login belongs to is noted by its id, never
 * with the password, in `moon.vault` — the passwords stay in the browser's own encrypted store.
 */
const PREF = "moon.vault";
let book = null, lastJar = 0;

const read = () => {
  if (book) return book;
  try {
    book = JSON.parse(Services.prefs.getStringPref(PREF, "{}")) || {};
  } catch {
    book = {};
  }
  return book;
};
const write = () => Services.prefs.setStringPref(PREF, JSON.stringify(book));

/** The space (cookie jar) a saved login belongs to. */
export const jarOf = guid => read()[guid] ?? 0;
export function mark(guid, jar) {
  read();
  if (jar) book[guid] = jar;
  else delete book[guid];
  write();
}
const jarOfActor = a => {
  try {
    return a.browsingContext?.top?.originAttributes?.userContextId ?? 0;
  } catch {
    return 0;
  }
};
/** Keeps from `found` the logins of the space `jar`. */
export const only = (found, jar) => (found && Array.isArray(found.logins) ? { ...found, logins: found.logins.filter(l => jarOf(l.guid) === jar) } : found);

export function start() {
  const { LoginManagerParent: P } = ChromeUtils.importESModule("resource://gre/modules/LoginManagerParent.sys.mjs");
  const p = P.prototype;
  if (p.moonVault) return;
  p.moonVault = true;
  for (const name of ["sendLoginDataToChild", "doAutocompleteSearch"]) {
    const was = p[name];
    p[name] = async function (...a) {
      return only(await was.apply(this, a), jarOfActor(this));
    };
  }
  // the space a login is about to be saved from: the one whose page sent the form
  const heard = p.receiveMessage;
  p.receiveMessage = function (msg) {
    if (/onFormSubmit|onPasswordEditedOrGenerated|ShowDoorhanger/.test(msg?.name ?? "")) lastJar = jarOfActor(this);
    return heard.call(this, msg);
  };
  Services.obs.addObserver((subject, _topic, what) => {
    if (what === "addLogin") {
      const l = subject?.QueryInterface?.(Ci.nsILoginMetaInfo);
      if (l?.guid && !(l.guid in read())) mark(l.guid, lastJar);
    } else if (what === "removeLogin") {
      const l = subject?.QueryInterface?.(Ci.nsILoginMetaInfo);
      if (l?.guid && l.guid in read()) mark(l.guid, 0);
    } else if (what === "removeAllLogins") {
      book = {};
      write();
    }
  }, "passwordmgr-storage-changed");
}
/** For tests and the settings: notes which space the next saved login comes from. */
export const savingFrom = jar => (lastJar = jar);
