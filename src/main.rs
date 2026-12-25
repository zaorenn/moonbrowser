//! MoonBrowser: FoolMoon's browser. This program is what is started; it keeps the engine (Firefox, fetched from Mozilla and checked)
//! beside itself with MoonBrowser's interface laid over it, gives Windows a browser to choose, and hands every start on to the engine.
//!
//! ```text
//! moonbrowser.exe [address…]     opens them (in the running browser, when there is one)
//! moonbrowser.exe --leave        takes back what it set in Windows and the engine it fetched (the uninstaller says it)
//! moonbrowser.exe --update       looks for a newer engine now
//! ```
#![cfg_attr(not(test), windows_subsystem = "windows")]

mod check;
mod engine;
mod net;
mod seat;
mod wait;

use std::ffi::OsString;
use std::path::PathBuf;

pub const ID: &str = "moonbrowser";
pub const PIPE: &str = r"\\.\pipe\FoolMoon.Browser";
const VERSION: &str = env!("CARGO_PKG_VERSION");

pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub struct Place {
    pub exe: PathBuf,
    pub moon: PathBuf,
    pub engines: PathBuf,
    pub profile: PathBuf,
}
pub fn place() -> Place {
    let exe = std::env::current_exe().unwrap_or_default();
    let home = std::env::var_os("MOONBROWSER_HOME").map(PathBuf::from).unwrap_or_else(|| exe.parent().map(PathBuf::from).unwrap_or_default());
    let mut moon = home.join("moon");
    // (started by cargo: the interface is the one being worked on)
    if !moon.is_dir() {
        moon = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("moon");
    }
    let appdata = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    let profile = std::env::var_os("MOONBROWSER_PROFILE").map(PathBuf::from).unwrap_or_else(|| appdata.join("FoolMoon").join("MoonBrowser").join("profile"));
    Place { exe, moon, engines: home.join("engine"), profile }
}

fn tr() -> bool {
    #[cfg(windows)]
    return engine::languages().first().is_some_and(|l| l.starts_with("tr"));
    #[cfg(not(windows))]
    false
}
fn say(en: &str, tr_: &str) -> String {
    if tr() { tr_.into() } else { en.into() }
}

/// MoonBrowser 0.2 kept its profile elsewhere; it moves, whole, the first time.
fn migrate(p: &Place) {
    let old = p.profile.parent().and_then(|d| d.parent()).map(|f| f.join("browser-profile"));
    if let Some(old) = old.filter(|o| o.is_dir())
        && !p.profile.exists() {
            let _ = std::fs::create_dir_all(p.profile.parent().unwrap());
            let _ = std::fs::rename(&old, &p.profile);
        }
}

/// The first start: no engine yet. It is fetched with the window up.
fn first(p: &Place) -> Option<engine::Engine> {
    let root = p.engines.clone();
    let title = say("Getting MoonBrowser ready", "MoonBrowser hazırlanıyor");
    #[cfg(windows)]
    return wait::during(&title, move |s| {
        s.set(0., say("Asking Mozilla for the engine", "Motor için Mozilla’ya soruluyor"));
        let v = engine::latest().map_err(|e| failed(&e.0))?;
        let e = engine::fetch(&root, &v, &engine::languages(), &mut |step| {
            match step {
                engine::Step::Fetch(k) => s.set(k * 0.9, format!("{} · {}", say("Firefox engine from Mozilla", "Firefox motoru Mozilla’dan alınıyor"), pc((k * 100.) as u32))),
                engine::Step::Check => s.set(0.92, say("Checking Mozilla’s signature", "Mozilla’nın imzası doğrulanıyor")),
                engine::Step::Unpack => s.set(0.96, say("Unpacking", "Açılıyor")),
            }
            !s.stopped()
        })
        .map_err(|e| failed(&e.0))?;
        engine::looked(&root);
        s.set(1., say("Ready", "Hazır"));
        Ok(e)
    });
    #[cfg(not(windows))]
    {
        let _ = (root, title);
        None
    }
}
fn pc(n: u32) -> String {
    if tr() { format!("%{n}") } else { format!("{n} %") }
}
fn failed(why: &str) -> String {
    if why.contains("cannot reach") || why.contains("no answer") || why.contains("broken off") {
        say("No internet. Open MoonBrowser again once you are online.", "İnternete ulaşılamadı. Bağlanınca MoonBrowser’ı yeniden aç.")
    } else if why.contains("SHA-512") || why.contains("signed by") || why.contains("not Mozilla") {
        say("What came was not Mozilla’s engine, so it was thrown away.", "Gelen dosya Mozilla’nın motoru değildi, silindi.")
    } else {
        format!("{}: {why}", say("Could not get the engine", "Motor alınamadı"))
    }
}

/// What Windows hands over after `-osint`: `-url` and one address or file, no switch, and nothing after it.
fn outside(args: &[OsString]) -> (Vec<OsString>, Vec<String>, bool) {
    let one = match args {
        [flag, one] if flag.eq_ignore_ascii_case("-url") || flag.eq_ignore_ascii_case("--url") => one,
        _ => return (vec![], vec![], false),
    };
    let s = one.to_string_lossy();
    let low = s.to_ascii_lowercase();
    if low.starts_with("http://") || low.starts_with("https://") {
        return (vec![one.clone()], vec![s.into_owned()], true);
    }
    let whole = std::path::Path::new(one).is_absolute() || low.starts_with("file:///");
    (if whole { vec![one.clone()] } else { vec![] }, vec![], false)
}

/// Splits what MoonBrowser is started with into web addresses and what is handed on to the engine, without Firefox's `-osint`/`-url`
/// (they do not go together with `-profile`: Firefox would end without a word). What `-osint` is there for is kept here: Windows
/// starts it with `-osint -url <address>`, the address comes from any program or page, and nothing in it may be taken for another
/// switch of Firefox. So after `-osint` only the one address counts, and only if it is one.
fn split_args(args: &[OsString]) -> (Vec<OsString>, Vec<String>, bool) {
    if args.first().is_some_and(|a| a.eq_ignore_ascii_case("-osint")) {
        return outside(&args[1..]);
    }
    let mut clean = Vec::with_capacity(args.len());
    let mut urls = Vec::new();
    let mut only_urls = true;
    let mut i = 0;
    while i < args.len() {
        let s = args[i].to_string_lossy();
        let low = s.to_ascii_lowercase();
        if low == "-url" || low == "--url" {
            if let Some(next) = args.get(i + 1) {
                let u = next.to_string_lossy().into_owned();
                let ul = u.to_ascii_lowercase();
                if ul.starts_with("http://") || ul.starts_with("https://") {
                    urls.push(u);
                } else {
                    only_urls = false;
                }
                clean.push(next.clone());
                i += 2;
                continue;
            }
            i += 1;
            continue;
        }
        if low.starts_with("http://") || low.starts_with("https://") {
            urls.push(s.into_owned());
        } else {
            only_urls = false;
        }
        clean.push(args[i].clone());
        i += 1;
    }
    let has_only_urls = only_urls && !urls.is_empty();
    (clean, urls, has_only_urls)
}

/// Forwards URLs to an already-running MoonBrowser over its bridge pipe. Returns true when every URL was accepted.
fn forward_urls(urls: &[String]) -> bool {
    let timeout = std::time::Duration::from_millis(300);
    for u in urls {
        let safe = u.replace(['\t', '\r', '\n'], " ");
        let Ok(ans) = foolmoon_core::pipe::ask(PIPE, &format!("open\t{safe}"), timeout) else {
            return false;
        };
        let ok = serde_json::from_str::<serde_json::Value>(&ans)
            .is_ok_and(|v| v.as_bool().unwrap_or(false) || v.get("ok").and_then(|x| x.as_bool()).unwrap_or(false));
        if !ok {
            return false;
        }
    }
    !urls.is_empty()
}

/// Hands the start on to the engine: with the profile, the addresses, and nothing of Mozilla's own reporting.
fn open(p: &Place, e: &engine::Engine, args: &[OsString]) -> std::io::Result<()> {
    let _ = std::fs::create_dir_all(&p.profile);
    let mut c = std::process::Command::new(e.exe());
    c.arg("-profile").arg(&p.profile).args(args);
    c.env("MOZ_CRASHREPORTER_DISABLE", "1").env_remove("MOZ_NO_REMOTE");
    c.spawn().map(drop)
}

/// Once a day, after the browser is up and at the lowest priority: a newer Firefox is fetched and laid, and used from the next start.
fn later(p: &Place, now: &engine::Engine, force: bool) {
    // (the ESR of older MoonBrowsers makes room at once)
    if !force && !engine::due(&p.engines) && !now.version.ends_with("esr") {
        return;
    }
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::Threading::{GetCurrentProcess, PROCESS_MODE_BACKGROUND_BEGIN, SetPriorityClass};
        SetPriorityClass(GetCurrentProcess(), PROCESS_MODE_BACKGROUND_BEGIN);
    }
    engine::looked(&p.engines);
    let Ok(v) = engine::latest() else { return };
    if engine::rank(&v) <= engine::rank(&now.version) {
        engine::tidy(&p.engines, now);
        return;
    }
    #[cfg(windows)]
    let wanted = vec![now.locale.clone()];
    #[cfg(not(windows))]
    let wanted: Vec<String> = vec![];
    if let Ok(e) = engine::fetch(&p.engines, &v, &wanted, &mut |_| true) {
        let _ = engine::lay(&e.dir, &p.moon, &stamp(&p.moon));
    }
}

/// What the interface is, as far as laying it again is concerned: this program's version and when its files last changed.
fn stamp(moon: &std::path::Path) -> String {
    fn newest(d: &std::path::Path) -> u64 {
        std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| {
            let m = e.metadata().ok();
            if e.path().is_dir() { newest(&e.path()) } else { m.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs()) }
        }).max().unwrap_or(0)
    }
    format!("{VERSION} {}", newest(moon))
}

fn main() {
    let args: Vec<OsString> = std::env::args_os().skip(1).collect();
    let p = place();
    match args.first().and_then(|a| a.to_str()) {
        Some("--version") => return println!("MoonBrowser {VERSION}"),
        Some("--leave") => {
            #[cfg(windows)]
            if std::env::var_os("MOONBROWSER_HOME").is_none() {
                seat::leave(&p.engines);
            }
            let _ = foolmoon_core::apps::forget(ID);
            // the browser is asked to close first (its session is kept); an engine in use cannot be moved, so that is how it is known
            let _ = foolmoon_core::call::tell(ID, "quit");
            let gone = p.engines.with_extension("leaving");
            for _ in 0..40 {
                if !p.engines.exists() || std::fs::rename(&p.engines, &gone).is_ok() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
            let _ = std::fs::remove_dir_all(&gone);
            return;
        }
        _ => {}
    }
    migrate(&p);
    let force = args.first().is_some_and(|a| a == "--update");
    let raw: Vec<OsString> = args.into_iter().filter(|a| a != "--update").collect();
    let (rest, urls, only_urls) = split_args(&raw);
    if only_urls && !force && forward_urls(&urls) {
        return;
    }
    let e = match engine::here(&p.engines).into_iter().next() {
        Some(e) => e,
        None => match first(&p) {
            Some(e) => e,
            None => return,
        },
    };
    if let Err(err) = engine::lay(&e.dir, &p.moon, &stamp(&p.moon)) {
        eprintln!("moonbrowser: the interface could not be laid over the engine: {err}");
    }
    // (a MoonBrowser tried out in a folder of its own, as the tests do, leaves Windows alone)
    #[cfg(windows)]
    if std::env::var_os("MOONBROWSER_HOME").is_none() {
        seat::take(&p.exe, &e.dir);
    }
    let _ = foolmoon_core::apps::register(ID, "MoonBrowser", VERSION, PIPE);
    if let Err(err) = open(&p, &e, &rest) {
        eprintln!("moonbrowser: {err}");
        return;
    }
    later(&p, &e, force);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_args_strips_osint_and_url_flags() {
        let a = |s: &str| OsString::from(s);
        let (clean, urls, only) = split_args(&[a("-osint"), a("-url"), a("https://example.com/a")]);
        assert_eq!(clean, vec![a("https://example.com/a")]);
        assert_eq!(urls, vec!["https://example.com/a"]);
        assert!(only);

        // nothing an address brings along becomes a switch of Firefox
        for bad in [&["-osint", "-url", "-profile"][..], &["-osint", "-url", "http://a.test", "-new-instance"], &["-osint", "-url", "--remote-debugging-port"], &["-osint", "-P", "x"], &["-OSINT", "http://a.test"]] {
            let (clean, urls, only) = split_args(&bad.iter().map(|s| a(s)).collect::<Vec<_>>());
            assert!(clean.is_empty() && urls.is_empty() && !only, "{bad:?}");
        }
        assert_eq!(split_args(&[a("-osint"), a("-url"), a(r"C:\doc.pdf")]).0, vec![a(r"C:\doc.pdf")]);

        let (clean, urls, only) = split_args(&[a("http://a.test"), a("-new-window")]);
        assert_eq!(clean, vec![a("http://a.test"), a("-new-window")]);
        assert_eq!(urls, vec!["http://a.test"]);
        assert!(!only);

        let (clean, urls, only) = split_args(&[a(r"C:\doc.pdf")]);
        assert_eq!(clean, vec![a(r"C:\doc.pdf")]);
        assert!(urls.is_empty());
        assert!(!only);
    }
}
