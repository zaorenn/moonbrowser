//! The one window MoonBrowser draws itself: while the engine is fetched the first time. A stone with a groove in it, and in the groove
//! the moon waxing from new to full as the engine comes: the download is the night going by. Painted into pixels with the look every
//! FoolMoon app wears (foolmoon-core's paint), so it is there at once and gone without a trace.

use foolmoon_core::paint::{Mask, Pic, Rect};
use foolmoon_core::theme::{Color, Look, Theme};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

/// What the work tells the window.
pub struct Say {
    state: Mutex<(f32, String, bool)>,
    stop: AtomicBool,
}
impl Say {
    pub fn set(&self, k: f32, text: impl Into<String>) {
        *self.state.lock().unwrap() = (k.clamp(0., 1.), text.into(), false);
        poke();
    }
    pub fn stopped(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }
}

/// The moon on a night `k` of the way from new (0) to full (1): how much of each pixel of a disc of radius `r` at (cx, cy) is lit.
pub fn lit(k: f32, nx: f32, ny: f32, aa: f32) -> f32 {
    let half = (1. - ny * ny).max(0.).sqrt();
    // the terminator is half an ellipse that sweeps from the right edge to the left one
    let t = half * (1. - 2. * k);
    let inside = ((1. - (nx * nx + ny * ny).sqrt()) / aa + 0.5).clamp(0., 1.);
    ((nx - t) / aa + 0.5).clamp(0., 1.) * inside
}

/// The picture of the window: `s` is the size of a pixel (1 at 96 dpi).
pub fn picture(look: &Look, s: f32, k: f32, title: &Mask, line: &Mask, bad: bool) -> Pic {
    let (w, h) = ((300. * s) as i32, (330. * s) as i32);
    let mut pic = Pic::new(w, h);
    let t = &look.tokens;
    {
        let mut c = pic.canvas();
        let card = Rect { x: 22. * s, y: 18. * s, w: w as f32 - 44. * s, h: h as f32 - 48. * s };
        let rad = (look.finish.radius as f32 * 1.6).max(14.) * s;
        c.relief(&card, rad, &look.relief.float, s);
        c.fill(&card, rad, t.stone);
        c.relief(&card, rad, &look.relief.raise1, s);
        let d = 124. * s;
        let groove = Rect { x: (w as f32 - d) / 2., y: card.y + 36. * s, w: d, h: d };
        c.fill(&groove, d / 2., t.sunk);
        c.relief(&groove, d / 2., &look.relief.sink2, s);
        // the moon, a little smaller than its groove
        let r = d / 2. - 13. * s;
        let (cx, cy) = groove.mid();
        // moonlight is the same on every stone; the night around it is the groove's own, a shade deeper
        let ink = Color::parse("#EFEBE8").unwrap();
        let disc = Rect { x: cx - r, y: cy - r, w: 2. * r, h: 2. * r };
        c.fill(&disc, r, t.sunk.toward(Color::BLACK, if t.light { 0.6 } else { 0.12 }));
        let (rgb, a) = (ink.rgb(), ink.alpha());
        let aa = 1.2 / r;
        for y in disc.y as i32..(disc.bottom() as i32 + 1) {
            for x in disc.x as i32..(disc.right() as i32 + 1) {
                let (nx, ny) = ((x as f32 + 0.5 - cx) / r, (y as f32 + 0.5 - cy) / r);
                let l = lit(k, nx, ny, aa) * a;
                if l > 0. && x >= 0 && y >= 0 && x < w && y < h {
                    // (lighter where the light comes from: the moon is a ball, not a coin)
                    let shade = 0.82 + 0.18 * (1. - (nx * 0.5 + ny * 0.7 + 0.6).clamp(0., 1.2));
                    let p = &mut c.px[(y * w + x) as usize];
                    *p = over(*p, scale(rgb, shade), l);
                }
            }
        }
        let text_y = groove.bottom() + 26. * s;
        c.mask(title, (w - title.w) as f32 / 2., text_y, t.ink1);
        c.mask(line, (w - line.w) as f32 / 2., text_y + title.h as f32 + 4. * s, if bad { t.bad } else { t.ink2 });
        // the accent: one red line under it all, as long as the night is far gone
        let bar = Rect { x: card.x + 40. * s, y: card.bottom() - 26. * s, w: card.w - 80. * s, h: 3. * s };
        c.fill(&bar, 1.5 * s, t.line);
        c.fill(&Rect { w: (bar.w * k).max(3. * s), ..bar }, 1.5 * s, t.accent);
    }
    pic
}
fn scale(rgb: u32, k: f32) -> u32 {
    let f = |v: u32| ((v as f32 * k).min(255.)) as u32;
    f(rgb >> 16 & 255) << 16 | f(rgb >> 8 & 255) << 8 | f(rgb & 255)
}
/// `rgb` at `a` over a premultiplied pixel.
fn over(p: u32, rgb: u32, a: f32) -> u32 {
    let b = |s: u32| (s & 255) as f32;
    let (pa, pr, pg, pb) = (b(p >> 24), b(p >> 16), b(p >> 8), b(p));
    let (r, g, bl) = (b(rgb >> 16), b(rgb >> 8), b(rgb));
    let k = 1. - a;
    let (na, nr, ng, nb) = (255. * a + pa * k, r * a + pr * k, g * a + pg * k, bl * a + pb * k);
    (na as u32) << 24 | (nr as u32) << 16 | (ng as u32) << 8 | nb as u32
}

pub fn look() -> Look {
    Theme::load().map(|t| t.choice).unwrap_or_default().resolve()
}

/* ── the window ── */

#[cfg(windows)]
mod win {
    use super::*;
    use windows_sys::Win32::Foundation::*;
    use windows_sys::Win32::Graphics::Gdi::*;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE;
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    pub struct Here {
        pub hwnd: HWND,
        pub scale: f32,
        pub look: Look,
        pub title: Mask,
        pub said: Arc<Say>,
        pub shown_k: f32,
        pub failed: bool,
    }
    // (one window, on the thread that made it; others only post to it)
    unsafe impl Send for Here {}
    pub static HERE: Mutex<Option<Here>> = Mutex::new(None);
    pub const POKE: u32 = WM_APP + 1;

    fn w(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }

    /// Words as coverage, drawn by Windows in grey (no colour fringes: the colour comes after).
    pub fn words(text: &str, px: f32, bold: bool, most: i32) -> Mask {
        unsafe {
            let dc = CreateCompatibleDC(std::ptr::null_mut());
            let font = CreateFontW(-(px.round() as i32), 0, 0, 0, if bold { 600 } else { 400 }, 0, 0, 0, 1, 0, 0, 4, 0, w("Segoe UI Variable Text").as_ptr());
            let old = SelectObject(dc, font);
            let t = w(text);
            let mut r = RECT { left: 0, top: 0, right: most, bottom: 0 };
            DrawTextW(dc, t.as_ptr(), -1, &mut r, DT_CALCRECT | DT_SINGLELINE | DT_NOPREFIX);
            let (mw, mh) = ((r.right - r.left).min(most).max(1), (r.bottom - r.top).max(1));
            let mut bi: BITMAPINFO = std::mem::zeroed();
            bi.bmiHeader = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: mw, biHeight: -mh, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB, ..std::mem::zeroed() };
            let mut bits = std::ptr::null_mut();
            let bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
            let ob = SelectObject(dc, bmp);
            SetTextColor(dc, 0x00FF_FFFF);
            SetBkMode(dc, TRANSPARENT as _);
            let mut box_ = RECT { left: 0, top: 0, right: mw, bottom: mh };
            DrawTextW(dc, t.as_ptr(), -1, &mut box_, DT_SINGLELINE | DT_NOPREFIX | DT_END_ELLIPSIS);
            GdiFlush();
            let px = std::slice::from_raw_parts(bits as *const u32, (mw * mh) as usize);
            let a = px.iter().map(|p| ((p >> 16 & 255).max(p >> 8 & 255).max(p & 255)) as u8).collect();
            SelectObject(dc, ob);
            DeleteObject(bmp);
            SelectObject(dc, old);
            DeleteObject(font);
            DeleteDC(dc);
            Mask { w: mw, h: mh, a }
        }
    }

    pub fn show(h: &Here) {
        let (k, text, _) = h.said.state.lock().unwrap().clone();
        let line = words(&text, 13. * h.scale, false, (250. * h.scale) as i32);
        let pic = picture(&h.look, h.scale, h.shown_k.max(if h.failed { k } else { 0. }), &h.title, &line, h.failed);
        unsafe {
            let screen = GetDC(std::ptr::null_mut());
            let dc = CreateCompatibleDC(screen);
            let mut bi: BITMAPINFO = std::mem::zeroed();
            let (pw, ph) = (pic.w, pic.h);
            bi.bmiHeader = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: pw, biHeight: -ph, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB, ..std::mem::zeroed() };
            let mut bits = std::ptr::null_mut();
            let bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
            std::ptr::copy_nonoverlapping(pic.px.as_ptr(), bits as *mut u32, (pw * ph) as usize);
            let ob = SelectObject(dc, bmp);
            let mut r: RECT = std::mem::zeroed();
            GetWindowRect(h.hwnd, &mut r);
            let (at, size, src) = (POINT { x: r.left, y: r.top }, SIZE { cx: pw, cy: ph }, POINT { x: 0, y: 0 });
            let blend = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, BlendFlags: 0, SourceConstantAlpha: 255, AlphaFormat: AC_SRC_ALPHA as u8 };
            UpdateLayeredWindow(h.hwnd, screen, &at, &size, dc, &src, 0, &blend, ULW_ALPHA);
            SelectObject(dc, ob);
            DeleteObject(bmp);
            DeleteDC(dc);
            ReleaseDC(std::ptr::null_mut(), screen);
        }
    }

    unsafe extern "system" fn proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
        match msg {
            WM_NCHITTEST => return HTCAPTION as LRESULT,
            WM_TIMER | POKE => {
                if let Some(h) = HERE.lock().unwrap().as_mut() {
                    let k = h.said.state.lock().unwrap().0;
                    // (the moon follows the download smoothly instead of in jumps)
                    h.shown_k += (k - h.shown_k) * 0.18;
                    show(h);
                }
                return 0;
            }
            WM_KEYDOWN if wp == VK_ESCAPE as usize => {
                unsafe { DestroyWindow(hwnd) };
                return 0;
            }
            WM_CLOSE => {
                unsafe { DestroyWindow(hwnd) };
                return 0;
            }
            WM_DESTROY => {
                if let Some(h) = HERE.lock().unwrap().as_ref() {
                    h.said.stop.store(true, Ordering::Relaxed);
                }
                unsafe { PostQuitMessage(0) };
                return 0;
            }
            _ => {}
        }
        unsafe { DefWindowProcW(hwnd, msg, wp, lp) }
    }

    pub fn open(title: &str, said: Arc<Say>) -> HWND {
        unsafe {
            let inst = GetModuleHandleW(std::ptr::null());
            let class = w("MoonBrowserWait");
            let wc = WNDCLASSW { lpfnWndProc: Some(proc), hInstance: inst, lpszClassName: class.as_ptr(), hCursor: LoadCursorW(std::ptr::null_mut(), IDC_ARROW), hIcon: LoadIconW(inst, 1 as _), ..std::mem::zeroed() };
            RegisterClassW(&wc);
            let screen = GetDC(std::ptr::null_mut());
            let scale = GetDeviceCaps(screen, LOGPIXELSX as _) as f32 / 96.;
            ReleaseDC(std::ptr::null_mut(), screen);
            let (pw, ph) = ((300. * scale) as i32, (330. * scale) as i32);
            let (sw, sh) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));
            let hwnd = CreateWindowExW(WS_EX_LAYERED | WS_EX_APPWINDOW, class.as_ptr(), w("MoonBrowser").as_ptr(), WS_POPUP, (sw - pw) / 2, (sh - ph) / 2 - ph / 8, pw, ph, std::ptr::null_mut(), std::ptr::null_mut(), inst, std::ptr::null());
            let here = Here { hwnd, scale, look: look(), title: words(title, 17. * scale, true, (250. * scale) as i32), said, shown_k: 0., failed: false };
            show(&here);
            *HERE.lock().unwrap() = Some(here);
            ShowWindow(hwnd, SW_SHOW);
            SetForegroundWindow(hwnd);
            SetTimer(hwnd, 1, 33, None);
            hwnd
        }
    }

    pub fn pump() {
        unsafe {
            let mut m: MSG = std::mem::zeroed();
            while GetMessageW(&mut m, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&m);
                DispatchMessageW(&m);
            }
        }
    }
    pub fn close() {
        if let Some(h) = HERE.lock().unwrap().as_ref() {
            unsafe { PostMessageW(h.hwnd, WM_CLOSE, 0, 0) };
        }
    }
    pub fn poke() {
        if let Some(h) = HERE.try_lock().ok().as_ref().and_then(|x| x.as_ref()) {
            unsafe { PostMessageW(h.hwnd, POKE, 0, 0) };
        }
    }
    pub fn fail(text: String) {
        if let Some(h) = HERE.lock().unwrap().as_mut() {
            h.failed = true;
            *h.said.state.lock().unwrap() = (h.shown_k, text, true);
            unsafe { KillTimer(h.hwnd, 1) };
            show(h);
        }
    }
}

#[cfg(windows)]
fn poke() {
    win::poke();
}
#[cfg(not(windows))]
fn poke() {}

/// Runs `work` on its own thread with the window up; the window goes when it is done. A failure stays on the window until it is closed.
#[cfg(windows)]
pub fn during<T: Send + 'static>(title: &str, work: impl FnOnce(&Say) -> Result<T, String> + Send + 'static) -> Option<T> {
    let said = Arc::new(Say { state: Mutex::new((0., String::new(), false)), stop: AtomicBool::new(false) });
    win::open(title, said.clone());
    let out = Arc::new(Mutex::new(None));
    let (o, s) = (out.clone(), said.clone());
    std::thread::spawn(move || {
        match work(&s) {
            Ok(v) => {
                *o.lock().unwrap() = Some(v);
                win::close();
            }
            Err(e) if s.stopped() => drop(e),
            Err(e) => win::fail(e),
        }
    });
    win::pump();
    *win::HERE.lock().unwrap() = None;
    out.lock().unwrap().take()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_moon_waxes_from_the_right() {
        // new: nothing lit; full: all of it; first quarter: the right half
        assert_eq!(lit(0., 0.5, 0., 0.01), 0.);
        assert_eq!(lit(1., -0.5, 0.2, 0.01), 1.);
        assert_eq!(lit(0.5, 0.3, 0.1, 0.01), 1.);
        assert_eq!(lit(0.5, -0.3, 0.1, 0.01), 0.);
        // nothing outside the disc
        assert_eq!(lit(1., 0., 1.2, 0.01), 0.);
    }

    /// With MOONBROWSER_PICTURES set to a folder, the window is drawn there as BMP files, in every material and a few nights.
    #[test]
    fn pictures() {
        let Some(dir) = std::env::var_os("MOONBROWSER_PICTURES") else { return };
        for (i, m) in foolmoon_core::theme::Material::ALL.into_iter().enumerate() {
            let look = foolmoon_core::theme::Choice { material: m, ..Default::default() }.resolve();
            #[cfg(windows)]
            let (t, l) = (win::words("MoonBrowser hazırlanıyor", 17. * 1.5, true, 375), win::words("Firefox motoru Mozilla’dan alınıyor · %42", 13. * 1.5, false, 375));
            #[cfg(not(windows))]
            let (t, l) = (Mask::default(), Mask::default());
            let p = picture(&look, 1.5, [0.08, 0.3, 0.5, 0.42, 0.75, 0.92, 1.][i], &t, &l, false);
            let mut b = Vec::new();
            let size = 54 + p.px.len() * 4;
            b.extend(b"BM");
            b.extend((size as u32).to_le_bytes());
            b.extend([0u8; 4]);
            b.extend(54u32.to_le_bytes());
            b.extend(40u32.to_le_bytes());
            b.extend(p.w.to_le_bytes());
            b.extend((-p.h).to_le_bytes());
            b.extend(1u16.to_le_bytes());
            b.extend(32u16.to_le_bytes());
            b.extend([0u8; 24]);
            for px in &p.px {
                // (on a dark grey, as on a desktop)
                let a = (px >> 24) as f32 / 255.;
                let ch = |s: u32| ((px >> s & 255) as f32 + 40. * (1. - a)) as u8;
                b.extend([ch(0), ch(8), ch(16), 255]);
            }
            std::fs::write(std::path::Path::new(&dir).join(format!("wait-{}.bmp", m.id())), b).unwrap();
        }
    }

    #[test]
    fn the_picture_is_drawn_whole_in_every_material() {
        for m in foolmoon_core::theme::Material::ALL {
            let look = foolmoon_core::theme::Choice { material: m, ..Default::default() }.resolve();
            let none = Mask { w: 1, h: 1, a: vec![0] };
            let p = picture(&look, 1.5, 0.6, &none, &none, false);
            assert_eq!((p.w, p.h), (450, 495));
            // the corners are see-through, the middle is stone
            assert_eq!(p.at(0, 0) >> 24, 0);
            assert_eq!(p.at(225, 400) >> 24, 255, "{m:?}");
        }
    }
}
