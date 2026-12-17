//! Fetching over HTTPS with what Windows has (WinHTTP): the PC's own proxy, certificates and TLS, nothing brought along.

use std::io::Write;

#[derive(Debug)]
pub struct Failed(pub String);
impl std::fmt::Display for Failed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

/// `https://host/path` into its two halves; nothing but https is taken.
pub fn split(url: &str) -> Result<(&str, &str), Failed> {
    let rest = url.strip_prefix("https://").ok_or_else(|| Failed(format!("not https: {url}")))?;
    Ok(match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/"),
    })
}

/// Whole, into memory: for small answers (a version, a list of sums).
pub fn text(url: &str) -> Result<String, Failed> {
    let mut v = Vec::new();
    get(url, &mut v, &mut |_, _| true)?;
    String::from_utf8(v).map_err(|_| Failed(format!("{url}: not text")))
}

/// Into `to`, saying how far it has come (`done`, `all` or 0 when unknown); `go` answering false stops it.
#[cfg(windows)]
pub fn get(url: &str, to: &mut dyn Write, go: &mut dyn FnMut(u64, u64) -> bool) -> Result<u64, Failed> {
    use windows_sys::Win32::Networking::WinHttp::*;
    let (host, path) = split(url)?;
    let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let fail = |what: &str| Failed(format!("{url}: {what} ({})", std::io::Error::last_os_error()));
    struct H(*mut core::ffi::c_void);
    impl Drop for H {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe { WinHttpCloseHandle(self.0) };
            }
        }
    }
    unsafe {
        let s = H(WinHttpOpen(w(concat!("MoonBrowser/", env!("CARGO_PKG_VERSION"))).as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, std::ptr::null(), std::ptr::null(), 0));
        if s.0.is_null() {
            return Err(fail("no WinHTTP"));
        }
        // (a stalled line is given up rather than waited on for ever)
        WinHttpSetTimeouts(s.0, 15000, 15000, 30000, 60000);
        let protocols: u32 = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
        WinHttpSetOption(s.0, WINHTTP_OPTION_SECURE_PROTOCOLS, &protocols as *const u32 as _, 4);
        let c = H(WinHttpConnect(s.0, w(host).as_ptr(), INTERNET_DEFAULT_HTTPS_PORT, 0));
        if c.0.is_null() {
            return Err(fail("cannot reach"));
        }
        let r = H(WinHttpOpenRequest(c.0, w("GET").as_ptr(), w(path).as_ptr(), std::ptr::null(), std::ptr::null(), std::ptr::null(), WINHTTP_FLAG_SECURE));
        if r.0.is_null() || WinHttpSendRequest(r.0, std::ptr::null(), 0, std::ptr::null(), 0, 0, 0) == 0 || WinHttpReceiveResponse(r.0, std::ptr::null_mut()) == 0 {
            return Err(fail("no answer"));
        }
        let number = |what: u32| {
            let (mut v, mut n) = (0u32, 4u32);
            let ok = WinHttpQueryHeaders(r.0, what | WINHTTP_QUERY_FLAG_NUMBER, std::ptr::null(), &mut v as *mut u32 as _, &mut n, std::ptr::null_mut()) != 0;
            ok.then_some(v)
        };
        let status = number(WINHTTP_QUERY_STATUS_CODE).unwrap_or(0);
        if status != 200 {
            return Err(Failed(format!("{url}: {status}")));
        }
        let all = number(WINHTTP_QUERY_CONTENT_LENGTH).unwrap_or(0) as u64;
        let (mut done, mut buf) = (0u64, vec![0u8; 256 * 1024]);
        loop {
            let mut got = 0u32;
            if WinHttpReadData(r.0, buf.as_mut_ptr() as _, buf.len() as u32, &mut got) == 0 {
                return Err(fail("broken off"));
            }
            if got == 0 {
                break;
            }
            to.write_all(&buf[..got as usize]).map_err(|e| Failed(format!("{url}: {e}")))?;
            done += got as u64;
            if !go(done, all) {
                return Err(Failed("stopped".into()));
            }
        }
        if all != 0 && done != all {
            return Err(Failed(format!("{url}: {done} of {all} bytes")));
        }
        Ok(done)
    }
}

#[cfg(not(windows))]
pub fn get(url: &str, _: &mut dyn Write, _: &mut dyn FnMut(u64, u64) -> bool) -> Result<u64, Failed> {
    Err(Failed(format!("{url}: only on Windows")))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_https_is_taken() {
        assert_eq!(split("https://archive.mozilla.org/pub/x").unwrap(), ("archive.mozilla.org", "/pub/x"));
        assert_eq!(split("https://a.b").unwrap(), ("a.b", "/"));
        assert!(split("http://archive.mozilla.org/").is_err());
        assert!(split("file:///c:/x").is_err());
    }
}
