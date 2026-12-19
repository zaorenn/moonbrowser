//! MoonBrowser's seat in Windows, for this user only: a browser one can pick as the default, links and pages it opens, and the
//! taskbar showing its windows under its own name and icon. `--leave` takes all of it back.

use std::path::Path;

const CLIENT: &str = r"Software\Clients\StartMenuInternet\MoonBrowser";
const URL: &str = "MoonBrowserURL";
const PAGE: &str = "MoonBrowserHTML";
pub const AUMID: &str = "FoolMoon.MoonBrowser";
/// Where the engine looks for the name its windows go under on the taskbar, per folder it was started from.
const TASKBAR: &str = r"Software\Mozilla\Firefox\TaskBarIDs";

/// Every value written, as (key, name, data); `None` is the key's own value.
pub fn values(exe: &Path) -> Vec<(String, Option<&'static str>, String)> {
    let x = exe.display().to_string();
    let open = format!("\"{x}\" \"%1\"");
    let icon = format!("{x},0");
    let mut v = vec![
        (CLIENT.into(), None, "MoonBrowser".into()),
        (format!(r"{CLIENT}\DefaultIcon"), None, icon.clone()),
        (format!(r"{CLIENT}\shell\open\command"), None, format!("\"{x}\"")),
        (format!(r"{CLIENT}\Capabilities"), Some("ApplicationName"), "MoonBrowser".into()),
        (format!(r"{CLIENT}\Capabilities"), Some("ApplicationDescription"), "FoolMoon's browser".into()),
        (format!(r"{CLIENT}\Capabilities"), Some("ApplicationIcon"), icon.clone()),
        (format!(r"{CLIENT}\Capabilities\StartMenu"), Some("StartMenuInternet"), "MoonBrowser".into()),
        (r"Software\RegisteredApplications".into(), Some("MoonBrowser"), format!(r"{CLIENT}\Capabilities")),
    ];
    for (k, name) in [(URL, "MoonBrowser URL"), (PAGE, "MoonBrowser HTML Document")] {
        let c = format!(r"Software\Classes\{k}");
        v.push((c.clone(), None, name.into()));
        v.push((c.clone(), Some("AppUserModelId"), AUMID.into()));
        v.push((format!(r"{c}\DefaultIcon"), None, icon.clone()));
        v.push((format!(r"{c}\shell\open\command"), None, open.clone()));
        if k == URL {
            v.push((c, Some("URL Protocol"), String::new()));
        }
    }
    for s in ["http", "https", "mailto"].iter().filter(|s| **s != "mailto") {
        v.push((format!(r"{CLIENT}\Capabilities\URLAssociations"), Some(s), URL.into()));
    }
    for e in [".htm", ".html", ".shtml", ".xht", ".xhtml", ".svg", ".webp", ".avif", ".pdf"] {
        v.push((format!(r"{CLIENT}\Capabilities\FileAssociations"), Some(e), PAGE.into()));
    }
    v
}

/// Writes what is not there yet: a start costs one look into the registry.
#[cfg(windows)]
pub fn take(exe: &Path, engine: &Path) {
    let want = values(exe);
    let want_open = format!("\"{}\" \"%1\"", exe.display());
    if reg::get(CLIENT, Some("")).as_deref() != Some("MoonBrowser")
        || reg::get(&format!(r"{CLIENT}\shell\open\command"), None) != Some(format!("\"{}\"", exe.display()))
        || reg::get(&format!(r"Software\Classes\{URL}\shell\open\command"), None).as_deref() != Some(want_open.as_str())
        || reg::get(&format!(r"Software\Classes\{PAGE}\shell\open\command"), None).as_deref() != Some(want_open.as_str())
    {
        for (k, n, d) in &want {
            reg::set(k, *n, d);
        }
        unsafe { windows_sys::Win32::UI::Shell::SHChangeNotify(0x0800_0000, 0, std::ptr::null(), std::ptr::null()) };
    }
    let dir = engine.display().to_string();
    if reg::get(TASKBAR, Some(&dir)).as_deref() != Some(AUMID) {
        reg::set(TASKBAR, Some(leak(dir)), AUMID);
    }
}
fn leak(s: String) -> &'static str {
    Box::leak(s.into_boxed_str())
}

/// Takes back everything `take` wrote, and the taskbar names of every engine under `root`.
#[cfg(windows)]
pub fn leave(root: &Path) {
    for k in [CLIENT.to_string(), format!(r"Software\Classes\{URL}"), format!(r"Software\Classes\{PAGE}")] {
        reg::delete_tree(&k);
    }
    reg::delete_value(r"Software\RegisteredApplications", "MoonBrowser");
    let r = root.display().to_string().to_lowercase();
    for n in reg::names(TASKBAR) {
        if n.to_lowercase().starts_with(&r) {
            reg::delete_value(TASKBAR, &n);
        }
    }
}

#[cfg(windows)]
pub mod reg {
    use windows_sys::Win32::System::Registry::*;
    fn w(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }
    pub fn set(key: &str, name: Option<&str>, data: &str) {
        let d = w(data);
        let n = name.map(w);
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, w(key).as_ptr(), n.as_ref().map_or(std::ptr::null(), |n| n.as_ptr()), REG_SZ, d.as_ptr() as _, (d.len() * 2) as u32) };
    }
    /// A text value; `Some("")` and `None` both ask for the key's own.
    pub fn get(key: &str, name: Option<&str>) -> Option<String> {
        let n = name.filter(|n| !n.is_empty()).map(w);
        let mut buf = vec![0u16; 2048];
        let mut len = (buf.len() * 2) as u32;
        let ok = unsafe { RegGetValueW(HKEY_CURRENT_USER, w(key).as_ptr(), n.as_ref().map_or(std::ptr::null(), |n| n.as_ptr()), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr() as _, &mut len) } == 0;
        ok.then(|| String::from_utf16_lossy(&buf[..(len as usize / 2).saturating_sub(1)]))
    }
    pub fn delete_tree(key: &str) {
        unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, w(key).as_ptr()) };
        unsafe { RegDeleteKeyW(HKEY_CURRENT_USER, w(key).as_ptr()) };
    }
    pub fn delete_value(key: &str, name: &str) {
        unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, w(key).as_ptr(), w(name).as_ptr()) };
    }
    pub fn names(key: &str) -> Vec<String> {
        let mut out = vec![];
        unsafe {
            let mut h = std::ptr::null_mut();
            if RegOpenKeyExW(HKEY_CURRENT_USER, w(key).as_ptr(), 0, KEY_READ, &mut h) != 0 {
                return out;
            }
            for i in 0.. {
                let mut buf = [0u16; 1024];
                let mut len = buf.len() as u32;
                if RegEnumValueW(h, i, buf.as_mut_ptr(), &mut len, std::ptr::null(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut()) != 0 {
                    break;
                }
                out.push(String::from_utf16_lossy(&buf[..len as usize]));
            }
            RegCloseKey(h);
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_browser_windows_can_offer() {
        let v = values(Path::new(r"C:\Users\x\AppData\Local\FoolMoon\MoonBrowser\moonbrowser.exe"));
        let has = |k: &str, n: Option<&str>| v.iter().find(|(a, b, _)| a == k && *b == n).map(|x| x.2.clone());
        assert_eq!(has(r"Software\RegisteredApplications", Some("MoonBrowser")).unwrap(), format!(r"{CLIENT}\Capabilities"));
        assert_eq!(has(&format!(r"{CLIENT}\Capabilities\URLAssociations"), Some("https")).as_deref(), Some(URL));
        assert_eq!(has(&format!(r"{CLIENT}\Capabilities\FileAssociations"), Some(".pdf")).as_deref(), Some(PAGE));
        assert!(has(&format!(r"Software\Classes\{URL}\shell\open\command"), None).unwrap().ends_with(r#"moonbrowser.exe" "%1""#));
        assert!(v.iter().all(|(k, _, _)| !k.starts_with(r"Software\Classes\http") && !k.contains("FileExts")), "the user's own choice is never written");
    }

    /// Into a key of its own, which it takes away again.
    #[cfg(windows)]
    #[test]
    fn written_read_and_taken_back() {
        let k = format!(r"Software\FoolMoon\test-{}", std::process::id());
        reg::set(&k, Some(r"C:\a\engine\1-tr"), AUMID);
        reg::set(&k, Some(r"C:\b\firefox"), "other");
        assert_eq!(reg::get(&k, Some(r"C:\a\engine\1-tr")).as_deref(), Some(AUMID));
        assert_eq!(reg::names(&k).len(), 2);
        reg::delete_value(&k, r"C:\a\engine\1-tr");
        assert_eq!(reg::names(&k), [r"C:\b\firefox"]);
        reg::delete_tree(&k);
        assert!(reg::names(&k).is_empty());
    }
}
