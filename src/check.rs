//! That what came is what Mozilla made: its SHA-512 is the one Mozilla lists, and Windows finds Mozilla's signature on it.

use std::io::Read;
use std::path::Path;

/// The SHA-512 of a file, in lower-case hex (Windows' own CNG does the sums).
#[cfg(windows)]
pub fn sha512(path: &Path) -> std::io::Result<String> {
    use windows_sys::Win32::Security::Cryptography::*;
    let mut f = std::fs::File::open(path)?;
    let bad = |what: &str| std::io::Error::other(format!("sha-512: {what}"));
    unsafe {
        let (mut alg, mut h) = (std::ptr::null_mut(), std::ptr::null_mut());
        if BCryptOpenAlgorithmProvider(&mut alg, BCRYPT_SHA512_ALGORITHM, std::ptr::null(), 0) != 0 {
            return Err(bad("no provider"));
        }
        let done = (|| {
            if BCryptCreateHash(alg, &mut h, std::ptr::null_mut(), 0, std::ptr::null(), 0, 0) != 0 {
                return Err(bad("no hash"));
            }
            let mut buf = vec![0u8; 1 << 20];
            loop {
                let n = f.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                if BCryptHashData(h, buf.as_ptr(), n as u32, 0) != 0 {
                    return Err(bad("data"));
                }
            }
            let mut out = [0u8; 64];
            if BCryptFinishHash(h, out.as_mut_ptr(), 64, 0) != 0 {
                return Err(bad("finish"));
            }
            Ok(out.iter().map(|b| format!("{b:02x}")).collect())
        })();
        if !h.is_null() {
            BCryptDestroyHash(h);
        }
        BCryptCloseAlgorithmProvider(alg, 0);
        done
    }
}

/// The sum Mozilla lists for one file in its SHA512SUMS (lines of "sum  path").
pub fn listed<'a>(sums: &'a str, file: &str) -> Option<&'a str> {
    sums.lines().find_map(|l| {
        let (sum, name) = l.split_once(char::is_whitespace)?;
        (name.trim_start() == file && sum.len() == 128 && sum.bytes().all(|b| b.is_ascii_hexdigit())).then_some(sum)
    })
}

/// Who signed a program, when Windows finds the signature whole and trusted; None when it does not.
#[cfg(windows)]
pub fn signer(path: &Path) -> Option<String> {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::Security::Cryptography::{CERT_NAME_SIMPLE_DISPLAY_TYPE, CertGetNameStringW};
    use windows_sys::Win32::Security::WinTrust::*;
    let file: Vec<u16> = path.as_os_str().encode_wide_z();
    unsafe {
        let mut info: WINTRUST_FILE_INFO = std::mem::zeroed();
        info.cbStruct = size_of::<WINTRUST_FILE_INFO>() as u32;
        info.pcwszFilePath = file.as_ptr();
        let mut data: WINTRUST_DATA = std::mem::zeroed();
        data.cbStruct = size_of::<WINTRUST_DATA>() as u32;
        data.dwUIChoice = WTD_UI_NONE;
        // (the chain is checked against what Windows knows; a certificate taken back since shows in its own lists)
        data.fdwRevocationChecks = WTD_REVOKE_NONE;
        data.dwUnionChoice = WTD_CHOICE_FILE;
        data.Anonymous.pFile = &mut info;
        data.dwStateAction = WTD_STATEACTION_VERIFY;
        data.dwProvFlags = WTD_CACHE_ONLY_URL_RETRIEVAL;
        let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        let ok = WinVerifyTrust(-1isize as HWND, &mut action, &mut data as *mut _ as _) == 0;
        let mut name = None;
        if ok {
            let prov = WTHelperProvDataFromStateData(data.hWVTStateData);
            let sgnr = if prov.is_null() { std::ptr::null_mut() } else { WTHelperGetProvSignerFromChain(prov, 0, 0, 0) };
            if !sgnr.is_null() && (*sgnr).csCertChain > 0 {
                let cert = (*(*sgnr).pasCertChain).pCert;
                let mut buf = [0u16; 256];
                let n = CertGetNameStringW(cert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, std::ptr::null(), buf.as_mut_ptr(), buf.len() as u32);
                if n > 1 {
                    name = Some(String::from_utf16_lossy(&buf[..n as usize - 1]));
                }
            }
        }
        data.dwStateAction = WTD_STATEACTION_CLOSE;
        WinVerifyTrust(-1isize as HWND, &mut action, &mut data as *mut _ as _);
        name
    }
}

trait Wide {
    fn encode_wide_z(&self) -> Vec<u16>;
}
#[cfg(windows)]
impl Wide for std::ffi::OsStr {
    fn encode_wide_z(&self) -> Vec<u16> {
        use std::os::windows::ffi::OsStrExt;
        self.encode_wide().chain([0]).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sum_is_found_only_for_its_own_file() {
        let a = "a".repeat(128);
        let sums = format!("{a}  win64/tr/Firefox Setup 153.9.0esr.exe\n{}  win64/tr/Firefox Setup 153.9.0esr.msi\nshort  win64/en-US/x.exe\n", "b".repeat(128));
        assert_eq!(listed(&sums, "win64/tr/Firefox Setup 153.9.0esr.exe"), Some(a.as_str()));
        assert_eq!(listed(&sums, "win64/tr/Firefox Setup"), None);
        assert_eq!(listed(&sums, "win64/en-US/x.exe"), None);
    }

    #[test]
    fn sums_are_right() {
        let p = std::env::temp_dir().join(format!("mb-sum-{}", std::process::id()));
        std::fs::write(&p, b"abc").unwrap();
        // FIPS 180-2's own example
        assert_eq!(sha512(&p).unwrap(), "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f");
        std::fs::remove_file(p).unwrap();
    }

    #[test]
    fn a_program_is_known_by_its_signer() {
        let me = std::env::current_exe().unwrap();
        assert_eq!(signer(&me), None);
        if let Ok(ff) = std::env::var("MOONBROWSER_ENGINE") {
            assert_eq!(signer(&std::path::Path::new(&ff).join("firefox.exe")).as_deref(), Some("Mozilla Corporation"));
        }
    }
}
