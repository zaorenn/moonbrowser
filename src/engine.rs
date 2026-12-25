//! The engine: Firefox exactly as Mozilla builds it, fetched by this PC from Mozilla, checked, unpacked beside MoonBrowser, and
//! MoonBrowser's interface laid over it. Nothing of Mozilla's is changed or passed on: the engine reads MoonBrowser's files the way it
//! reads any organisation's settings (a config file, policies), and draws MoonBrowser's own windows with them.
//!
//! ```text
//! <MoonBrowser>\moonbrowser.exe
//!              \moon\…                       the interface, as it came with this version
//!              \engine\162.0.2-tr\            one engine, firefox.exe and all, with the interface laid over it
//!              \engine\.fetch\                where the next one is fetched to
//! ```

use crate::check;
use crate::net::{self, Failed};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

const VERSIONS: &str = "https://product-details.mozilla.org/1.0/";
const ARCHIVE: &str = "https://archive.mozilla.org/pub/firefox/releases/";
/// The one signer an engine is taken from.
pub const MOZILLA: &str = "Mozilla Corporation";
/// What the interface was laid with: an engine laid by another MoonBrowser gets it again.
const LAID: &str = "moon.laid";

#[derive(Clone, Debug, PartialEq)]
pub struct Engine {
    pub dir: PathBuf,
    pub version: String,
    pub locale: String,
}
impl Engine {
    pub fn exe(&self) -> PathBuf {
        self.dir.join("firefox.exe")
    }
}

/// "162.0.2" (or "153.9.0esr", as MoonBrowser had before) as numbers that order the way versions do.
pub fn rank(v: &str) -> Vec<u32> {
    v.trim_end_matches("esr").split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

/// The engines that are here and whole, newest first.
pub fn here(root: &Path) -> Vec<Engine> {
    let mut l: Vec<Engine> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let (version, locale) = name.split_once('-')?;
            let dir = e.path();
            (!name.starts_with('.') && dir.join("firefox.exe").is_file() && dir.join(LAID).is_file()).then(|| Engine { dir, version: version.into(), locale: locale.into() })
        })
        .collect();
    l.sort_by_key(|e| std::cmp::Reverse(rank(&e.version)));
    l
}

/// The newest Firefox this MoonBrowser was tried with, whole; a later one waits, see [`choose`].
const TRIED: u32 = 162;
/// A later Firefox may be found to go well with the MoonBrowsers already out there: its number is then put here, signed, and what it
/// mends does not wait for an update of MoonBrowser (made by scripts/sign-tried.mjs of zaorenn/foolmoon-launcher, where the key is).
const SAID: &str = "https://raw.githubusercontent.com/zaorenn/moonbrowser/main/tried.json";
/// The public half of the key FoolMoon's releases are signed with.
const KEY: &str = "dddaa1007d26ed9b8606584f2d61b883423fa2689a315d41f5609485fc9895fb";
/// How long a Firefox that came after this MoonBrowser waits for one that knows it, in days.
const WAIT: u64 = 28;

/// The Firefox to use now, from Mozilla's own lists.
pub fn latest() -> Result<String, Failed> {
    let list = |name: &str| -> Result<serde_json::Value, Failed> {
        let url = format!("{VERSIONS}{name}.json");
        serde_json::from_str(&net::text(&url)?).map_err(|e| Failed(format!("{url}: {e}")))
    };
    let v = list("firefox_versions")?;
    let newest = v["LATEST_FIREFOX_VERSION"].as_str().filter(|v| rank(v).len() >= 2 && rank(v)[0] > 0).ok_or_else(|| Failed(format!("{VERSIONS}: no Firefox")))?;
    if rank(newest)[0] <= TRIED {
        return Ok(newest.into());
    }
    let tried = net::text(SAID).ok().and_then(|t| said(&t, KEY)).unwrap_or(0).max(TRIED);
    if rank(newest)[0] <= tried {
        return Ok(newest.into());
    }
    let dates: Vec<(String, String)> = [list("firefox_history_major_releases")?, list("firefox_history_stability_releases")?]
        .iter()
        .filter_map(|l| l.as_object())
        .flatten()
        .filter_map(|(v, d)| Some((v.clone(), d.as_str()?.to_owned())))
        .collect();
    Ok(choose(newest, tried, &dates, &day(crate::now().saturating_sub(WAIT * 86400))))
}

/// The number in `{"firefox":163,"sig":"<128 hex digits>"}`, if the signature is of this key and for this number of MoonBrowser's.
fn said(text: &str, key: &str) -> Option<u32> {
    use ed25519_dalek::{Signature, VerifyingKey};
    fn unhex<const N: usize>(s: &str) -> Option<[u8; N]> {
        let mut out = [0u8; N];
        if s.len() != N * 2 || !s.bytes().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        for (i, b) in out.iter_mut().enumerate() {
            *b = u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).ok()?;
        }
        Some(out)
    }
    let v: serde_json::Value = serde_json::from_str(text).ok()?;
    let n = u32::try_from(v["firefox"].as_u64()?).ok()?;
    let key = VerifyingKey::from_bytes(&unhex::<32>(key)?).ok()?;
    let sig = Signature::from_bytes(&unhex::<64>(v["sig"].as_str()?)?);
    key.verify_strict(format!("MoonBrowser tried\nfirefox {n}\n").as_bytes(), &sig).ok().map(|()| n)
}

/// A new Firefox changes its windows, and MoonBrowser's lie over them. So one with a number this MoonBrowser has not been tried with waits
/// for an update of MoonBrowser, with the last one it knows, mended as far as Mozilla did; but not longer than until `since`: a browser
/// that is not mended any more is worse than one with a crooked button.
fn choose(newest: &str, tried: u32, dates: &[(String, String)], since: &str) -> String {
    let major = rank(newest)[0];
    let old = dates.iter().any(|(v, d)| rank(v)[0] > tried && rank(v)[0] <= major && d.as_str() <= since);
    let known = dates.iter().filter(|(v, _)| rank(v)[0] == tried).max_by_key(|(v, _)| rank(v));
    match known {
        Some((v, _)) if !old => v.clone(),
        _ => newest.into(),
    }
}

/// A day as Mozilla writes it, "2026-12-21".
fn day(secs: u64) -> String {
    let z = (secs / 86400) as i64 + 719_468;
    let (era, doe) = (z / 146_097, z % 146_097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    format!("{:04}-{m:02}-{d:02}", yoe + era * 400 + i64::from(m <= 2))
}

/// The language of the engine: the first of the user's own Windows languages Mozilla builds it in.
pub fn locale(sums: &str, version: &str, wanted: &[String]) -> String {
    let has = |l: &str| check::listed(sums, &setup_path(version, l)).is_some();
    for w in wanted {
        if has(w) {
            return w.clone();
        }
        let lang = w.split('-').next().unwrap_or(w);
        if has(lang) {
            return lang.into();
        }
    }
    "en-US".into()
}
pub fn setup_path(version: &str, locale: &str) -> String {
    format!("win64/{locale}/Firefox Setup {version}.exe")
}

/// The languages the user has Windows in, best first ("tr-TR", "en-US").
#[cfg(windows)]
pub fn languages() -> Vec<String> {
    use windows_sys::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
    let (mut n, mut len) = (0u32, 0u32);
    unsafe {
        if GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut n, std::ptr::null_mut(), &mut len) == 0 {
            return vec![];
        }
        let mut buf = vec![0u16; len as usize];
        if GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut n, buf.as_mut_ptr(), &mut len) == 0 {
            return vec![];
        }
        // (Windows says "tr-TR"; Mozilla has "tr", but "pt-BR" and "en-GB" as they are)
        String::from_utf16_lossy(&buf).split('\0').filter(|s| !s.is_empty()).map(String::from).collect()
    }
}

/// Fetches, checks and unpacks one engine; `said` hears how far it has come, from 0 to 1, and may stop it.
pub fn fetch(root: &Path, version: &str, wanted: &[String], said: &mut dyn FnMut(Step) -> bool) -> Result<Engine, Failed> {
    let io = |e: io::Error| Failed(e.to_string());
    let at = root.join(".fetch");
    fs::create_dir_all(&at).map_err(io)?;
    let _lock = Lock::take(&at.join("lock")).ok_or_else(|| Failed("another MoonBrowser is fetching the engine".into()))?;
    let sums = net::text(&format!("{ARCHIVE}{version}/SHA512SUMS"))?;
    let locale = locale(&sums, version, wanted);
    let name = setup_path(version, &locale);
    let sum = check::listed(&sums, &name).ok_or_else(|| Failed(format!("{name}: not in Mozilla's list")))?.to_owned();
    let setup = at.join(format!("setup-{version}-{locale}.exe"));
    // (one fetched before and stopped halfway is fetched again; one that is whole is checked again)
    if check::sha512(&setup).ok().as_deref() != Some(sum.as_str()) {
        // a test, or a PC without the internet that was handed the file: it is checked all the same
        if let Some(own) = std::env::var_os("MOONBROWSER_SETUP") {
            fs::copy(own, &setup).map_err(io)?;
        } else {
            let mut f = io::BufWriter::new(fs::File::create(&setup).map_err(io)?);
            net::get(&format!("{ARCHIVE}{version}/{}", name.replace(' ', "%20")), &mut f, &mut |d, a| said(Step::Fetch(if a == 0 { 0.5 } else { d as f32 / a as f32 })))?;
            io::Write::flush(&mut f).map_err(io)?;
        }
    }
    if !said(Step::Check) {
        return Err(Failed("stopped".into()));
    }
    let got = check::sha512(&setup).map_err(io)?;
    if got != sum {
        let _ = fs::remove_file(&setup);
        return Err(Failed(format!("{name}: its SHA-512 is not the one Mozilla lists")));
    }
    match check::signer(&setup) {
        Some(s) if s == MOZILLA => {}
        other => {
            let _ = fs::remove_file(&setup);
            return Err(Failed(format!("{name}: signed by {}, not by {MOZILLA}", other.as_deref().unwrap_or("nobody"))));
        }
    }
    if !said(Step::Unpack) {
        return Err(Failed("stopped".into()));
    }
    let out = at.join("out");
    let _ = fs::remove_dir_all(&out);
    unpack(&setup, &out)?;
    let core = out.join("core");
    if check::signer(&core.join("firefox.exe")).as_deref() != Some(MOZILLA) {
        return Err(Failed("the unpacked firefox.exe is not Mozilla's".into()));
    }
    let dir = root.join(format!("{version}-{locale}"));
    let _ = fs::remove_dir_all(&dir);
    fs::rename(&core, &dir).map_err(io)?;
    let _ = fs::remove_dir_all(&out);
    let _ = fs::remove_file(&setup);
    Ok(Engine { dir, version: version.into(), locale })
}

pub enum Step {
    Fetch(f32),
    Check,
    Unpack,
}

/// Mozilla's installer unpacks itself into a folder when asked to (its own switch), installing nothing.
fn unpack(setup: &Path, out: &Path) -> Result<(), Failed> {
    let mut c = std::process::Command::new(setup);
    c.arg(format!("/ExtractDir={}", out.display()));
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    let s = c.status().map_err(|e| Failed(format!("unpack: {e}")))?;
    if !s.success() || !out.join("core").join("firefox.exe").is_file() {
        return Err(Failed(format!("unpack: {s}")));
    }
    Ok(())
}

/// Lays the interface over an engine, as it came with this MoonBrowser; an engine already laid by it is left as it is.
pub fn lay(engine: &Path, moon: &Path, stamp: &str) -> io::Result<bool> {
    let mark = engine.join(LAID);
    if fs::read_to_string(&mark).ok().as_deref() == Some(stamp) && std::env::var_os("MOONBROWSER_LAY").is_none() {
        return Ok(false);
    }
    let put = |to: &str, from: &str| -> io::Result<()> {
        let to = engine.join(to);
        fs::create_dir_all(to.parent().unwrap())?;
        fs::copy(moon.join(from), to).map(|_| ())
    };
    put("defaults/pref/moon-loader.js", "engine/moon-loader.js")?;
    put("moon.cfg", "engine/moon.cfg")?;
    put("distribution/policies.json", "engine/policies.json")?;
    // (the window's own icon, where the engine looks for it before its own)
    put("browser/chrome/icons/default/main-window.ico", "engine/main-window.ico")?;
    put("browser/chrome/icons/default/default.ico", "engine/main-window.ico")?;
    // (beside the engine: the processes that pages run in may read nothing else)
    let inner = engine.join("moon");
    let _ = fs::remove_dir_all(&inner);
    fs::create_dir_all(&inner)?;
    let parts: &[&str] = if moon.join("moon.jar").is_file() {
        &["chrome.manifest", "moon.jar", "l10n"]
    } else {
        &["chrome.manifest", "modules", "content", "l10n"]
    };
    for d in parts {
        copy(&moon.join(d), &inner.join(d))?;
    }
    fs::write(mark, stamp)?;
    Ok(true)
}

fn copy(from: &Path, to: &Path) -> io::Result<()> {
    if from.is_dir() {
        fs::create_dir_all(to)?;
        for e in fs::read_dir(from)? {
            let e = e?;
            copy(&e.path(), &to.join(e.file_name()))?;
        }
        Ok(())
    } else {
        fs::copy(from, to).map(|_| ())
    }
}

/// Engines older than the one in use go, each only if nothing of it is open (a folder in use cannot be renamed).
pub fn tidy(root: &Path, keep: &Engine) {
    for e in here(root).into_iter().filter(|e| e.dir != keep.dir) {
        let gone = root.join(format!(".old-{}", e.dir.file_name().unwrap().to_string_lossy()));
        if fs::rename(&e.dir, &gone).is_ok() {
            let _ = fs::remove_dir_all(&gone);
        }
    }
    for e in fs::read_dir(root).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().starts_with(".old-") {
            let _ = fs::remove_dir_all(e.path());
        }
    }
}

/// When the last look for a newer engine was: once a day is enough.
pub fn due(root: &Path) -> bool {
    let at = root.join("checked");
    fs::metadata(&at).and_then(|m| m.modified()).map(|t| t.elapsed().map(|d| d.as_secs() > 20 * 3600).unwrap_or(true)).unwrap_or(true)
}
pub fn looked(root: &Path) {
    let _ = fs::create_dir_all(root);
    let _ = fs::write(root.join("checked"), crate::now().to_string());
}

/// A file only one may hold; left behind by a program that ended, it is taken after an hour.
pub struct Lock(PathBuf);
impl Lock {
    pub fn take(p: &Path) -> Option<Lock> {
        for _ in 0..2 {
            match fs::OpenOptions::new().write(true).create_new(true).open(p) {
                Ok(_) => return Some(Lock(p.to_path_buf())),
                Err(_) => {
                    let old = fs::metadata(p).and_then(|m| m.modified()).map(|t| t.elapsed().map(|d| d.as_secs() > 3600).unwrap_or(false)).unwrap_or(false);
                    if !old {
                        return None;
                    }
                    let _ = fs::remove_file(p);
                }
            }
        }
        None
    }
}
impl Drop for Lock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("mb-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn versions_order_as_numbers() {
        assert!(rank("153.10.0esr") > rank("153.9.0esr"));
        assert!(rank("160.0esr") > rank("153.9.1esr"));
        assert!(rank("162.0.2") > rank("153.9.0esr"));
    }

    #[test]
    fn a_firefox_not_tried_yet_waits_but_not_for_ever() {
        let l = |v: &[(&str, &str)]| v.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect::<Vec<_>>();
        let (t, n) = (TRIED, TRIED + 1);
        let dates = l(&[("115.47.0", "2027-01-08"), (&format!("{t}.0"), "2026-12-08"), (&format!("{t}.0.10"), "2026-12-28"), (&format!("{t}.0.9"), "2026-12-21"), (&format!("{n}.0"), "2027-01-08")]);
        let newest = format!("{n}.0");
        assert_eq!(choose(&newest, TRIED, &dates, "2026-12-20"), format!("{t}.0.10"));
        assert_eq!(choose(&newest, TRIED, &dates, "2027-01-08"), newest);
        assert_eq!(choose(&newest, TRIED, &[], "2026-12-20"), newest);
    }

    #[test]
    fn days_are_written_as_mozilla_does() {
        assert_eq!(day(0), "1970-01-01");
        assert_eq!(day(1_798_000_000), "2026-12-23");
        assert_eq!(day(1_709_164_800), "2024-02-29");
    }

    #[test]
    fn the_language_is_the_users_where_mozilla_has_it() {
        let s = |l: &str| format!("{}  {}\n", "a".repeat(128), setup_path("153.9.0esr", l));
        let sums = [s("tr"), s("en-US"), s("en-GB"), s("pt-BR"), s("de")].concat();
        let l = |w: &[&str]| locale(&sums, "153.9.0esr", &w.iter().map(|x| x.to_string()).collect::<Vec<_>>());
        assert_eq!(l(&["tr-TR"]), "tr");
        assert_eq!(l(&["en-GB", "tr-TR"]), "en-GB");
        assert_eq!(l(&["pt-BR"]), "pt-BR");
        assert_eq!(l(&["de-AT", "en-US"]), "de");
        assert_eq!(l(&["ja-JP"]), "en-US");
        assert_eq!(l(&[]), "en-US");
    }

    #[test]
    fn engines_that_are_whole_newest_first() {
        let root = temp("here");
        for (n, whole) in [("153.9.0esr-tr", true), ("153.10.0esr-tr", true), ("154.0esr-tr", false), (".fetch", true)] {
            let d = root.join(n);
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("firefox.exe"), "").unwrap();
            if whole {
                fs::write(d.join(LAID), "x").unwrap();
            }
        }
        let h = here(&root);
        assert_eq!(h.iter().map(|e| e.version.as_str()).collect::<Vec<_>>(), ["153.10.0esr", "153.9.0esr"]);
        assert_eq!(h[0].locale, "tr");
        tidy(&root, &h[0]);
        assert_eq!(here(&root).len(), 1);
        assert!(root.join("154.0esr-tr").exists(), "one that is not whole is not ours to judge");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_interface_is_laid_once_per_version() {
        let (engine, moon) = (temp("engine"), std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("moon"));
        assert!(lay(&engine, &moon, "0.3.0").unwrap());
        for f in ["moon.cfg", "defaults/pref/moon-loader.js", "distribution/policies.json", "moon/chrome.manifest", "moon/modules/boot.sys.mjs", "moon/content/start.html", "browser/chrome/icons/default/main-window.ico"] {
            assert!(engine.join(f).is_file(), "{f}");
        }
        assert!(!lay(&engine, &moon, "0.3.0").unwrap());
        assert!(lay(&engine, &moon, "0.3.1").unwrap());
        fs::remove_dir_all(engine).unwrap();
    }

    #[test]
    fn the_interface_is_laid_from_a_jar() {
        let (engine, moon) = (temp("engine-jar"), temp("moon-jar"));
        fs::create_dir_all(moon.join("engine")).unwrap();
        for f in ["moon-loader.js", "moon.cfg", "policies.json", "main-window.ico"] {
            fs::write(moon.join("engine").join(f), f).unwrap();
        }
        fs::write(moon.join("chrome.manifest"), "content moon jar:moon.jar!/content/\n").unwrap();
        fs::write(moon.join("moon.jar"), "PK").unwrap();
        fs::create_dir_all(moon.join("l10n/tr")).unwrap();
        fs::write(moon.join("l10n/tr/a.ftl"), "a = b\n").unwrap();
        assert!(lay(&engine, &moon, "0.3.0").unwrap());
        for f in ["moon/chrome.manifest", "moon/moon.jar", "moon/l10n/tr/a.ftl"] {
            assert!(engine.join(f).is_file(), "{f}");
        }
        assert!(!engine.join("moon/modules").exists());
        assert!(!engine.join("moon/content").exists());
        fs::remove_dir_all(engine).unwrap();
        fs::remove_dir_all(moon).unwrap();
    }

    #[test]
    fn a_later_firefox_is_taken_early_only_on_a_signed_word() {
        use ed25519_dalek::{Signer, SigningKey};
        let hex = |b: &[u8]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
        let k = SigningKey::from_bytes(&[7; 32]);
        let (key, sig) = (hex(k.verifying_key().as_bytes()), hex(&k.sign(b"MoonBrowser tried\nfirefox 163\n").to_bytes()));
        let text = |n: u32, sig: &str| format!(r#"{{"firefox":{n},"sig":"{sig}"}}"#);
        assert_eq!(said(&text(163, &sig), &key), Some(163));
        assert_eq!(said(&text(164, &sig), &key), None, "the word is for one number");
        assert_eq!(said(&text(163, &sig), KEY), None, "and of one key");
        for bad in ["", "404: Not Found", "{}", r#"{"firefox":163}"#, r#"{"firefox":163,"sig":"zz"}"#] {
            assert_eq!(said(bad, &key), None, "{bad}");
        }
    }

    #[test]
    fn one_lock_at_a_time() {
        let d = temp("lock");
        let a = Lock::take(&d.join("lock"));
        assert!(a.is_some());
        assert!(Lock::take(&d.join("lock")).is_none());
        drop(a);
        assert!(Lock::take(&d.join("lock")).is_some());
    }

    /// The real thing, from Mozilla: `MOONBROWSER_SETUP` may name an installer fetched before (it is checked all the same).
    #[test]
    #[ignore = "fetches about 70 MB from Mozilla"]
    fn an_engine_comes_from_mozilla() {
        let root = temp("fetch");
        let v = latest().unwrap();
        let mut last = 0.0;
        let e = fetch(&root, &v, &["tr-TR".into()], &mut |s| {
            if let Step::Fetch(k) = s {
                assert!(k >= last);
                last = k;
            }
            true
        })
        .unwrap();
        assert_eq!(check::signer(&e.exe()).as_deref(), Some(MOZILLA));
        assert_eq!(e.locale, "tr");
        fs::remove_dir_all(root).unwrap();
    }
}
