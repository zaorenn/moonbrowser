//! MoonBrowser: FoolMoon's browser. This program is what is started; it keeps the engine (Firefox ESR, fetched from Mozilla and checked)
//! beside itself with MoonBrowser's interface laid over it, gives Windows a browser to choose, and hands every start on to the engine.
//!
//! ```text
//! moonbrowser.exe [address…]     opens them (in the running browser, when there is one)
//! moonbrowser.exe --leave        takes back what it set in Windows and the engine it fetched (the uninstaller says it)
//! moonbrowser.exe --update       looks for a newer engine now
//! moonbrowser.exe --tunnel …     the way out for spaces that go through a tunnel (the browser starts it)
//! ```
#![cfg_attr(not(test), windows_subsystem = "windows")]

mod check;
mod engine;
mod net;
mod seat;
mod tunnel;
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

/// Hands the start on to the engine: with the profile, the addresses, and nothing of Mozilla's own reporting.
fn open(p: &Place, e: &engine::Engine, args: &[OsString]) -> std::io::Result<()> {
    let _ = std::fs::create_dir_all(&p.profile);
    let mut c = std::process::Command::new(e.exe());
    c.arg("-profile").arg(&p.profile).args(args);
    c.env("MOZ_CRASHREPORTER_DISABLE", "1").env_remove("MOZ_NO_REMOTE");
    c.spawn().map(drop)
}

/// Once a day, after the browser is up and at the lowest priority: a newer ESR is fetched and laid, and used from the next start.
fn later(p: &Place, now: &engine::Engine, force: bool) {
    if !force && !engine::due(&p.engines) {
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
        Some("--tunnel") => return tunnel::main(&args[1..]),
        _ => {}
    }
    migrate(&p);
    let force = args.first().is_some_and(|a| a == "--update");
    let rest: Vec<OsString> = args.into_iter().filter(|a| a != "--update").collect();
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
