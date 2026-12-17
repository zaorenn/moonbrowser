/** MoonBrowser's own words, in the language the browser speaks: Turkish, else English. */
const TR = () => Services.locale.appLocaleAsBCP47.startsWith("tr");

const WORDS = {
  settings: ["MoonBrowser settings", "MoonBrowser ayarları"],
  bare: ["Bare view", "Yalın görünüm"],
  bareTip: ["Only the page; the rail and the bar come when the pointer reaches the edge", "Yalnızca sayfa; işaretçi kenara gelince ray ve çubuk çıkar"],
  space: ["Space", "Alan"],
  home: ["Home", "Ev"],
  newSpace: ["New space", "Yeni alan"],
  rename: ["Rename…", "Yeniden adlandır…"],
  sign: ["Sign", "İşaret"],
  remove: ["Remove", "Kaldır"],
  removeAsk: ["Its tabs move to “{0}”.", "Sekmeleri “{0}” alanına geçer."],
  moveHere: ["Move to space", "Alana taşı"],
  name: ["Name", "Ad"],
  stone: ["Stone", "Taş"],
  sameStone: ["The look’s own", "Görünümünki"],
  own: ["Cookies of its own", "Kendi çerezleri"],
  ownTip: ["Signed in apart from the other spaces", "Diğer alanlardan ayrı oturumlar"],
  night: ["Forgets when closed", "Kapanınca unutur"],
  nightTip: ["Its cookies and data go with its last tab", "Son sekmesiyle çerezleri ve verisi gider"],
  way: ["Goes out", "Çıkış"],
  direct: ["Directly", "Doğrudan"],
  tunnel: ["Tunnel", "Tünel"],
  tor: ["Tor", "Tor"],
  sure: ["Press again to remove", "Kaldırmak için bir daha bas"],
  guard: ["This is not {0}. The address is {1}, and it asks for a password.", "Burası {0} değil. Adres {1} ve senden parola istiyor."],
  guardGo: ["Go to {0}", "{0} adresine git"],
  guardStay: ["I know this site", "Bu siteyi tanıyorum"],
  rest: ["Put the other tabs to rest", "Diğer sekmeleri uyut"],
  resting: ["Resting; wakes when you open it", "Uyuyor; açınca uyanır"],
  startTitle: ["New tab", "Yeni sekme"],
  often: ["Often visited", "Sık girdiklerin"],
  closed: ["Closed a while ago", "Az önce kapananlar"],
  phases: ["New moon|Waxing crescent|First quarter|Waxing gibbous|Full moon|Waning gibbous|Last quarter|Waning crescent", "Yeni ay|Büyüyen hilal|İlk dördün|Büyüyen ay|Dolunay|Küçülen ay|Son dördün|Küçülen hilal"],
  lit: ["{0} % lit", "%{0} aydınlık"],
  ask: ["Search or go to an address", "Ara ya da adrese git"],
  moon: ["The moon tonight", "Bu geceki ay"],
  unpin: ["Do not show this site", "Bu siteyi gösterme"],
};

export const tr = () => TR();
export const t = (k, ...a) => (WORDS[k] ?? [k, k])[TR() ? 1 : 0].replace(/\{(\d)\}/g, (_m, i) => a[i] ?? "");
