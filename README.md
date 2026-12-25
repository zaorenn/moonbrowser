<p align="center"><img src="moon/content/brand/moonbrowser.svg" width="96" alt=""></p>
<h1 align="center">MoonBrowser</h1>

<p align="center">FoolMoon's browser: the Firefox engine, as Mozilla builds and updates it, in a window cut from moonstone.<br>
<a href="#türkçe">Türkçe</a></p>

## What it is

- **Firefox's engine, untouched.** On first start MoonBrowser fetches the newest Firefox from Mozilla, checks it against Mozilla's SHA-512 sums
  and code signature, and keeps it beside itself. A newer one is looked for once a day in the background and used from the next start. A Firefox
  with a new number waits until MoonBrowser has been tried with it (a signed word on GitHub says so), four weeks at most; mends to the
  present one come at once.
  Security fixes come from Mozilla, on Mozilla's schedule.
- **Its own window.** Tabs in a rail at the side, the address as a groove a pane of glass rises from, the page cut into the stone. The
  look is the one chosen in FoolMoon (eight materials, depth, softness, gloss, texture, clearness, the light's direction), or its own. With glass or crystal
  the address, the cards and the panes of the start page are liquid glass; the engine cannot bend what is behind them, so only their rim is lit.
- **Spaces.** Work, school, home: each with its tabs, its colour and, if wanted, its own cookies, or forgetting everything when its
  last tab closes. Alt+1…9, Alt+↑/↓, or the moons under the tabs, which wax and wane with their distance from the one you are in.
  A site can be given a space (its tab's menu): it then always opens there, with that space's cookies.
- **Moving in.** Bookmarks and history come from Zen, Firefox and their kin; bookmarks, history and passwords from Chrome, Edge, Brave,
  Opera and Vivaldi. The start page offers it once, Settings → Moving in always.
- **The shield**, built in, no add-on: ads, trackers, malware and scam sites, cookie walls and pop-ups. Requests are judged inside the
  engine (Firefox carries Brave's adblock matcher; MoonBrowser feeds it the public lists), elements are hidden and pages patched
  before their own scripts run, and an ad window is refused before it exists.
- **The tunnel.** A space can go out through Tor, built in (Arti, the Tor Project's own Rust client), or through a proxy you bring;
  each space has circuits of its own, its names are looked up at the far end, and when the way is cut it loads nothing. One tab can go
  that way too (the VPN button): it gets cookies of its own, and what it starts in the background or opens goes the same way.
  Pages of such spaces and tabs are not written into the history, shown to other programs or handed to MoonGet.
- **The look-alike guard.** A page that asks for a password under a name that only looks like one you know (`раураl.com`, `githuh.com`,
  `turkiye.gov.tr.odeme.xyz`) is called out, worked out on this PC from your own history and saved sign-ins.
- **"That was the old one."** With FoolMoon beside it: change a file after uploading it to a site, and the notch tells you the site still has
  the old one. Only files really sent are noted, on this PC, never those of a private window; one switch turns it off.
- **Strict from the start:** HTTPS only, DNS over HTTPS (Quad9), strict tracking protection, fingerprinting blurred, cookie banners
  hidden, WebRTC kept from giving the address away, no telemetry, nothing sponsored, the machine-learning parts off.
- **Little memory.** Tabs you do not look at rest after 20 minutes (or when a budget is passed) and wake where you left them, one you typed
  something into excepted; a minimised
  window gives back what it only kept to be quick. With every list at work MoonBrowser uses about 15 MB more than plain Firefox,
  in one process fewer.

## With FoolMoon

The launcher finds open tabs and history through the browser's pipe, the browser's address bar can search your files through
MoonFiles, spaces are shared, and a change of look in one app shows in all at once.

## Honest notes

- MoonBrowser has no VPN servers. The tunnel sends chosen spaces through Tor (built in, free, run by volunteers; slower, and some sites
  turn it away) or through a proxy you bring (SOCKS5 or HTTPS, as most VPN providers offer). Nothing of such a space goes out directly,
  not even the names it looks up; if its way is cut, it loads nothing. A torrent would, so a magnet link from there is not opened.
- Firefox Sync, add-ons and everything else in Firefox's own settings work as in Firefox.
- **Its settings are in FoolMoon too**: Settings > Apps changes them from there, at once while it runs and at its next start otherwise.
  One that takes a protection away (the shield, the guard, the VPN) is asked about in the browser first.

## Install

From FoolMoon → Apps, or with the installer from [Releases](https://github.com/zaorenn/moonbrowser/releases). It installs for you alone,
asks for no administrator, and gives everything back when it is removed (your profile stays).

## Build and test

```powershell
cargo test                                   # the program: fetching, checking, laying, Windows
node scripts/engine.mjs ..\engine             # an engine for the browser tests, from Mozilla, checked
$env:MOONBROWSER_ENGINE = "..\engine\x\core"
node --test --test-concurrency=1 "tests/*.test.mjs"       # the interface in the real engine
cargo build --release; node scripts/payload.mjs target/release dist/moonbrowser; node crates/foolmoon-core/kit/pack.mjs dist/moonbrowser dist/out
```

## Licences

[AGPL-3.0-or-later](LICENSE), with the additional terms in [NOTICE](NOTICE): use it, change it and pass it on, also for money, but give the
source of what you pass on or run for others under the same licence, say in it that it is based on MoonBrowser by zaorenn, mark what you changed,
and give it a name and a logo of your own.

Firefox is Mozilla's, under the Mozilla Public License 2.0, fetched from Mozilla and not changed; Firefox and Mozilla
are trademarks of the Mozilla Foundation, which neither makes nor endorses MoonBrowser. The shield's lists are fetched from their makers
and remain theirs. See [docs/notices.txt](docs/notices.txt).

---

## Türkçe

**MoonBrowser**, FoolMoon'un tarayıcısı: Mozilla'nın derleyip güncellediği hâliyle Firefox motoru, ay taşından kesilmiş bir pencerede.

- **Firefox motoru, dokunulmadan.** İlk açılışta en yeni Firefox Mozilla'dan alınır, Mozilla'nın SHA-512 listesine ve imzasına göre doğrulanır.
  Daha yenisine günde bir kez arka planda bakılır, bir sonraki açılışta kullanılır. Yeni numaralı bir Firefox, MoonBrowser onunla
  denenene kadar bekler (denendiğini GitHub'daki imzalı bir dosya söyler), en çok dört hafta; eldekinin düzeltmeleri hemen gelir.
- **Kendi penceresi:** yanda bir rayda sekmeler, içinden cam yükselen bir oluk olarak adres, taşa oyulmuş sayfa. Görünüm FoolMoon'da
  seçilenle aynıdır ya da kendine aittir (sekiz malzeme; derinlik, yumuşaklık, parlaklık, doku, saydamlık, ışığın yönü).
- **Alanlar:** iş, okul, ev; her birinin sekmeleri, rengi, istenirse kendi çerezleri ya da son sekmesiyle her şeyi unutması.
  Bir siteye alan verebilirsin (sekmesinin menüsünden): hep orada, o alanın çerezleriyle açılır.
- **Taşınma:** Zen, Firefox ve benzerlerinden yer imleri ile geçmiş; Chrome, Edge, Brave, Opera ve Vivaldi'den parolalar da gelir.
  Yeni sekme bir kez sorar, Ayarlar → Taşınma'da hep durur.
- **Kalkan**, yerleşik, eklentisiz: reklam, izleyici, zararlı ve sahte siteler, çerez duvarları, açılır pencereler. İstekler motorun
  içinde değerlendirilir, öğeler sayfanın kendi betiklerinden önce gizlenir ve yamanır; reklam penceresi hiç açılmaz.
- **Sahte site bekçisi:** parola isteyen bir sayfa, tanıdığın bir siteye yalnızca benziyorsa uyarır; bu bilgisayarda hesaplanır.
- **Ayarları FoolMoon'da da var**: Ayarlar > Uygulamalar'dan değişir; uygulama açıksa hemen, kapalıysa bir sonraki açılışında uygulanır.
  Bir korumayı kapatan değişikliği (kalkan, bekçi, VPN) tarayıcı önce sana sorar.
- **"Eski hali gitti."** Yanında FoolMoon varsa: bir siteye yüklediğin dosyayı sonradan değiştirirsen çentik, sitede eski halinin kaldığını
  söyler. Yalnızca gerçekten gönderilen dosyalar, bu bilgisayarda tutulur; gizli pencerede hiç. Tek düğmeyle kapanır.
- **Baştan sıkı:** yalnızca HTTPS, şifreli DNS (Quad9), sıkı izleme koruması, parmak izi bulanıklaştırma, çerez kutularını gizleme,
  telemetri yok, sponsorlu içerik yok.
- **Az bellek:** bakılmayan sekmeler uyur, açılınca kaldığı yerden uyanır; içine bir şey yazdığın sekme uyutulmaz. Bütün listeler çalışırken düz Firefox'tan yaklaşık
  15 MB fazla kullanır.
- **Tünel:** seçilen alanlar Tor'dan (yerleşik, ücretsiz) ya da getirdiğin bir vekil sunucudan (SOCKS5/HTTPS; VPN sağlayıcılarının
  çoğu verir) çıkar. Böyle bir alandan hiçbir şey, sorduğu site adları bile, doğrudan çıkmaz; yol koparsa hiçbir şey yüklemez.
  Her alan Tor'da kendi devrelerinden çıkar, siteler iki alanı aynı çıkıştan birbirine bağlayamaz.
  Tek bir sekme de VPN düğmesiyle bu yoldan çıkabilir: kendi çerezleri olur, açtığı sekmeler ve arka plan işleri de aynı yoldan gider.
  Bu sayfalar geçmişe yazılmaz, başka programlara gösterilmez, MoonGet'e verilmez.
- **Dürüst not:** MoonBrowser'ın kendi VPN sunucusu yoktur.
