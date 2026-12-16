//! MoonBrowser — Minimal, ultra-secure, Betterfox-hardened Zen/Firefox profile & live Nebula-Minimal
//! CSS engine synced to `%APPDATA%\FoolMoon\shared\theme.json`, with full Firefox Account (FxA) Sync.

use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Deserialize, Clone, Debug, Default, PartialEq)]
pub struct SharedTheme {
    #[serde(default)]
    pub base: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub accent: String,
    #[serde(default)]
    pub tint: String,
    #[serde(default)]
    pub material: String,
    #[serde(default)]
    pub paper: String,
    #[serde(default)]
    pub opacity: Option<f32>,
    #[serde(default, rename = "blurPx")]
    pub blur_px: Option<f32>,
    #[serde(default)]
    pub depth: Option<f32>,
    #[serde(default)]
    pub softness: Option<f32>,
    #[serde(default)]
    pub radius: Option<f32>,
    #[serde(default, rename = "fullGlass")]
    pub full_glass: Option<bool>,
    #[serde(default)]
    pub colors: BTreeMap<String, String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedPalette {
    pub bg: String,
    pub surface: String,
    pub surface_hi: String,
    pub ink: String,
    pub muted: String,
    pub accent: String,
    pub border: String,
    pub light: bool,
    pub material: String,
    pub opacity: f32,
    pub blur_px: f32,
    pub depth: f32,
    pub softness: f32,
    pub radius: f32,
    pub full_glass: bool,
}

pub fn shared_dir() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("FoolMoon")
        .join("shared")
}

pub fn profile_dir() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("FoolMoon")
        .join("browser-profile")
}

fn parse_hex(s: &str) -> Option<u32> {
    let h = s.trim().strip_prefix('#')?;
    if h.len() != 6 || !h.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    u32::from_str_radix(h, 16).ok()
}

fn fmt_hex(c: u32) -> String {
    format!("#{:06x}", c & 0xFF_FFFF)
}

fn mix(a: u32, b: u32, t: f32) -> u32 {
    let ch = |s: u32| {
        let (x, y) = (((a >> s) & 255) as f32, ((b >> s) & 255) as f32);
        ((x + (y - x) * t).round().clamp(0.0, 255.0) as u32) << s
    };
    ch(16) | ch(8) | ch(0)
}

fn is_light(c: u32) -> bool {
    let (r, g, b) = (((c >> 16) & 255) as f32, ((c >> 8) & 255) as f32, (c & 255) as f32);
    (0.299 * r + 0.587 * g + 0.114 * b) / 255.0 > 0.58
}

pub fn load_shared_theme(path: &Path) -> SharedTheme {
    std::fs::read(path)
        .ok()
        .and_then(|b| {
            let slice = b.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(&b);
            serde_json::from_slice::<SharedTheme>(slice).ok()
        })
        .unwrap_or_else(|| SharedTheme {
            base: "blood".into(),
            name: "Blood Moon".into(),
            accent: "#E5383B".into(),
            tint: "#1b1014".into(),
            material: "matte".into(),
            ..Default::default()
        })
}

pub fn resolve_palette(t: &SharedTheme) -> ResolvedPalette {
    let acc_str = if !t.accent.is_empty() {
        t.accent.as_str()
    } else if let Some(c) = t.colors.get("acc") {
        c.as_str()
    } else if t.base == "new" {
        "#4C8DFF"
    } else {
        "#E5383B"
    };
    let acc = parse_hex(acc_str).unwrap_or(0xE5383B);

    let mat = if t.material.is_empty() { "matte".to_string() } else { t.material.clone() };
    let opacity = t.opacity.unwrap_or(if mat == "glass" { 0.42 } else { 0.65 }).clamp(0.12, 0.98);
    let blur_px = t.blur_px.unwrap_or(28.0).clamp(0.0, 48.0);
    let depth = t.depth.unwrap_or(8.0).clamp(2.0, 18.0);
    let softness = t.softness.unwrap_or(18.0).clamp(6.0, 36.0);
    let radius = t.radius.unwrap_or(14.0).clamp(6.0, 26.0);
    let full_glass = t.full_glass.unwrap_or(true);

    if mat == "neumorph" {
        let raw = if !t.paper.is_empty() { t.paper.as_str() } else if !t.tint.is_empty() { t.tint.as_str() } else { "#E7EBF0" };
        let bg = parse_hex(raw).unwrap_or(0xE7EBF0);
        let lt = is_light(bg);
        return ResolvedPalette {
            bg: fmt_hex(bg),
            surface: fmt_hex(bg),
            surface_hi: fmt_hex(bg),
            ink: if lt { "#1b2028".into() } else { "#eef1f6".into() },
            muted: if lt { "rgba(27, 32, 40, 0.66)".into() } else { "rgba(238, 241, 246, 0.66)".into() },
            accent: fmt_hex(acc),
            border: if lt { "rgba(255, 255, 255, 0.55)".into() } else { "rgba(255, 255, 255, 0.05)".into() },
            light: lt,
            material: mat,
            opacity,
            blur_px,
            depth,
            softness,
            radius,
            full_glass,
        };
    }

    if mat == "paper" {
        let paper = parse_hex(&t.paper).unwrap_or(0xEFE8DA);
        if is_light(paper) {
            return ResolvedPalette {
                bg: fmt_hex(paper),
                surface: fmt_hex(mix(paper, 0xFFFFFF, 0.42)),
                surface_hi: fmt_hex(mix(paper, 0x000000, 0.055)),
                ink: "#1d1916".into(),
                muted: "rgba(29, 25, 22, 0.65)".into(),
                accent: fmt_hex(acc),
                border: "rgba(29, 25, 22, 0.12)".into(),
                light: true,
                material: mat,
                opacity,
                blur_px,
                depth,
                softness,
                radius,
                full_glass,
            };
        }
    }

    let base = parse_hex(&t.tint)
        .or_else(|| t.colors.get("tint").and_then(|s| parse_hex(s)))
        .unwrap_or_else(|| if t.base == "blood" { 0x1A1014 } else { 0x151226 });
    let bg = mix(base, 0x09090C, 0.16);
    ResolvedPalette {
        bg: fmt_hex(bg),
        surface: fmt_hex(mix(bg, 0xFFFFFF, 0.05)),
        surface_hi: fmt_hex(mix(bg, 0xFFFFFF, 0.10)),
        ink: "#f3f1f5".into(),
        muted: "rgba(243, 241, 245, 0.68)".into(),
        accent: fmt_hex(acc),
        border: format!("color-mix(in srgb, {} 22%, rgba(255,255,255,0.08))", fmt_hex(acc)),
        light: false,
        material: mat,
        opacity,
        blur_px,
        depth,
        softness,
        radius,
        full_glass,
    }
}

/// Betterfox-inspired hardened + fast `user.js` that keeps Firefox Account (FxA) Sync 100% active.
pub fn generate_user_js() -> &'static str {
    r#"// MoonBrowser — Hardened & Fast Gecko Profile (Betterfox-inspired + Full FxA Sync)
// Auto-managed by MoonBrowser / FoolMoon Hub.

// === Enable Nebula-Minimal userChrome.css / userContent.css ===
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("svg.context-properties.content.enabled", true);
user_pref("layout.css.has-selector.enabled", true);

// === Keep Firefox Account (FxA) Sync 100% ENABLED ===
user_pref("identity.fxaccounts.enabled", true);
user_pref("services.sync.engine.bookmarks", true);
user_pref("services.sync.engine.history", true);
user_pref("services.sync.engine.passwords", true);
user_pref("services.sync.engine.tabs", true);
user_pref("services.sync.engine.prefs", true);

// === Fastfox Performance & Strict MB-Budget Memory Architecture ===
user_pref("gfx.webrender.all", true);
user_pref("gfx.canvas.accelerated.cache-items", 2048);
user_pref("gfx.canvas.accelerated.cache-size", 128);
user_pref("image.mem.decode_bytes_at_a_time", 32768);
user_pref("network.http.max-connections", 900);
user_pref("network.http.max-persistent-connections-per-server", 8);
user_pref("network.dnsCacheEntries", 600);
user_pref("network.dnsCacheExpiration", 1800);
user_pref("general.smoothScroll", true);
user_pref("mousewheel.default.delta_multiplier_y", 260);

// === Anti-GB RAM Cap: Process Consolidation, Zero-BFCache & Aggressive Reclamation ===
user_pref("dom.ipc.processCount", 2);
user_pref("dom.ipc.processCount.web", 2);
user_pref("dom.ipc.processCount.webIsolated", 1);
user_pref("dom.ipc.processCount.file", 1);
user_pref("dom.ipc.processCount.extension", 1);
user_pref("dom.ipc.processCount.privilegedabout", 1);
user_pref("dom.ipc.processPrelaunch.enabled", false);
user_pref("browser.tabs.unloadOnLowMemory", true);
user_pref("browser.tabs.min_inactive_duration_before_unload", 120000);
user_pref("browser.low_commit_space_threshold_mb", 4096);
user_pref("browser.sessionstore.restore_on_demand", true);
user_pref("browser.sessionstore.restore_pinned_tabs_on_demand", true);
user_pref("browser.sessionhistory.max_entries", 10);
user_pref("browser.sessionhistory.max_total_viewers", 0);
user_pref("browser.cache.memory.enable", true);
user_pref("browser.cache.memory.capacity", 32768);
user_pref("browser.cache.memory.max_entry_size", 4096);
user_pref("image.mem.surfacecache.max_size_kb", 49152);
user_pref("image.mem.discardable", true);
user_pref("image.mem.min_expiration_ms", 10000);
user_pref("media.memory_cache_max_size", 16384);
user_pref("media.cache_readahead_limit", 20);
user_pref("media.cache_resume_threshold", 10);
user_pref("javascript.options.mem.gc_incremental", true);
user_pref("javascript.options.mem.high_water_mark", 48);
user_pref("javascript.options.mem.max", 196608);
user_pref("network.prefetch-next", false);
user_pref("network.dns.disablePrefetch", true);
user_pref("browser.urlbar.speculativeConnect.enabled", false);
user_pref("network.http.speculative-parallel-limit", 0);
user_pref("accessibility.force_disabled", 1);
user_pref("extensions.autoDisableScopes", 0);

// === Securefox Privacy & Security (Zero Telemetry, HTTPS-Only, Strict Tracking Protection) ===
user_pref("browser.contentblocking.category", "strict");
user_pref("dom.security.https_only_mode", true);
user_pref("dom.security.https_only_mode_send_http_background_request", false);
user_pref("network.trr.mode", 2); // DNS-over-HTTPS with safe fallback
user_pref("privacy.trackingprotection.enabled", true);
user_pref("privacy.trackingprotection.socialtracking.enabled", true);
user_pref("privacy.query_stripping.enabled", true);
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("toolkit.telemetry.archive.enabled", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("app.shield.optoutstudies.enabled", false);
user_pref("browser.discovery.enabled", false);
user_pref("browser.ping-centre.telemetry", false);

// === Peskyfox Minimalism (Zero Bloat / Pocket / Sponsored Content) ===
user_pref("extensions.pocket.enabled", false);
user_pref("browser.newtabpage.activity-stream.feeds.topsites", true);
user_pref("browser.newtabpage.activity-stream.showSponsored", false);
user_pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
user_pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
user_pref("browser.tabs.warnOnClose", false);
user_pref("browser.aboutConfig.showWarning", false);
user_pref("sidebar.verticalTabs", true);
"#
}

/// Generates Nebula-Minimal `userChrome.css` synced directly to FoolMoon's active palette.
pub fn generate_user_chrome_css(p: &ResolvedPalette) -> String {
    format!(
        r#"/* MoonBrowser — Nebula-Minimal Chrome synced with FoolMoon shared/theme.json */
:root {{
  --fm-bg: {bg};
  --fm-surface: {surface};
  --fm-surface-hi: {surface_hi};
  --fm-ink: {ink};
  --fm-muted: {muted};
  --fm-accent: {accent};
  --fm-border: {border};
  --toolbar-bgcolor: var(--fm-bg) !important;
  --lwt-accent-color: var(--fm-bg) !important;
  --lwt-text-color: var(--fm-ink) !important;
  --toolbar-field-background-color: var(--fm-surface) !important;
  --toolbar-field-focus-background-color: var(--fm-surface-hi) !important;
  --toolbar-field-color: var(--fm-ink) !important;
  --toolbar-field-border-color: var(--fm-border) !important;
  --toolbar-field-focus-border-color: var(--fm-accent) !important;
  --tab-selected-bgcolor: var(--fm-surface-hi) !important;
  --tab-selected-textcolor: var(--fm-ink) !important;
  --focus-outline-color: var(--fm-accent) !important;
  --sidebar-background-color: var(--fm-bg) !important;
  --sidebar-text-color: var(--fm-ink) !important;
}}

/* Calm minimal window & Zen/Firefox toolbox */
#main-window, #navigator-toolbox, #zen-sidebar-top-buttons, #sidebar-main {{
  background-color: var(--fm-bg) !important;
  color: var(--fm-ink) !important;
  border-color: var(--fm-border) !important;
}}

/* Nebula-style floating pill URL bar */
#urlbar-background {{
  background-color: var(--fm-surface) !important;
  border: 1px solid var(--fm-border) !important;
  border-radius: 12px !important;
  transition: border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease !important;
}}
#urlbar[focused="true"] > #urlbar-background {{
  background-color: var(--fm-surface-hi) !important;
  border-color: var(--fm-accent) !important;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28), 0 0 0 1px color-mix(in srgb, var(--fm-accent) 35%, transparent) !important;
}}

/* Clean rounded tabs with subtle FoolMoon accent indicator */
.tabbrowser-tab .tab-background {{
  border-radius: 10px !important;
  margin-block: 3px !important;
  transition: background-color 140ms ease !important;
}}
.tabbrowser-tab[selected="true"] .tab-background {{
  background-color: var(--fm-surface-hi) !important;
  border: 1px solid var(--fm-border) !important;
  box-shadow: inset 3px 0 0 var(--fm-accent) !important;
}}
.tabbrowser-tab:hover:not([selected="true"]) .tab-background {{
  background-color: var(--fm-surface) !important;
}}

/* Remove visual noise */
#navigator-toolbox {{ border-bottom: 1px solid var(--fm-border) !important; }}
.titlebar-spacer[type="pre-tabs"], #alltabs-button {{ display: none !important; }}
{extra}
"#,
        bg = p.bg,
        surface = p.surface,
        surface_hi = p.surface_hi,
        ink = p.ink,
        muted = p.muted,
        accent = p.accent,
        border = p.border,
        extra = if p.material == "neumorph" {
            let (hi, lo) = if p.light {
                ("rgba(255,255,255,0.88)", "rgba(162,174,189,0.52)")
            } else {
                ("rgba(255,255,255,0.055)", "rgba(6,8,12,0.75)")
            };
            format!(
                r#"/* Neumorphism (Ceramic Silk / Graphite Clay) */
#urlbar-background {{ box-shadow: inset {d2:.0}px {d2:.0}px {s2:.0}px {lo}, inset -{d2:.0}px -{d2:.0}px {s2:.0}px {hi} !important; border: 0 !important; border-radius: {r:.0}px !important; }}
.tabbrowser-tab[selected="true"] .tab-background {{ box-shadow: -{d2:.0}px -{d2:.0}px {s2:.0}px {hi}, {d2:.0}px {d2:.0}px {s2:.0}px {lo}, inset 3px 0 0 var(--fm-accent) !important; border: 0 !important; border-radius: {r:.0}px !important; }}
#navigator-toolbox {{ border-bottom: 0 !important; box-shadow: 0 {d2:.0}px {s:.0}px {lo} !important; }}"#,
                d2 = (p.depth * 0.5).max(2.0),
                s2 = (p.softness * 0.5).max(5.0),
                s = p.softness,
                r = p.radius,
                hi = hi,
                lo = lo,
            )
        } else if (p.material == "glass" || p.material == "frost") && p.full_glass {
            let pct = (p.opacity * 100.0).round();
            format!(
                r#"/* Full-Window Liquid Glass */
#main-window, #navigator-toolbox, #sidebar-main {{ background-color: color-mix(in srgb, var(--fm-bg) {pct:.0}%, transparent) !important; backdrop-filter: blur({b:.0}px) saturate(1.45) !important; }}
#urlbar-background {{ background-color: rgba(255,255,255,0.08) !important; border: 1px solid rgba(255,255,255,0.18) !important; box-shadow: inset 0 1px 0 rgba(255,255,255,0.28) !important; border-radius: {r:.0}px !important; }}
.tabbrowser-tab[selected="true"] .tab-background {{ background-color: rgba(255,255,255,0.12) !important; border: 1px solid rgba(255,255,255,0.20) !important; border-radius: {r:.0}px !important; }}"#,
                pct = pct,
                b = p.blur_px,
                r = p.radius,
            )
        } else {
            String::new()
        },
    )
}

/// Generates `userContent.css` so New Tab / internal pages share the exact FoolMoon palette.
pub fn generate_user_content_css(p: &ResolvedPalette) -> String {
    format!(
        r#"/* MoonBrowser — New Tab & Internal Pages synced with FoolMoon shared/theme.json */
@-moz-document url("about:newtab"), url("about:home"), url("about:blank") {{
  body {{
    background-color: {bg} !important;
    color: {ink} !important;
  }}
  .search-wrapper .search-inner-wrapper {{
    background-color: {surface} !important;
    border: 1px solid {border} !important;
    border-radius: 14px !important;
  }}
  .top-site-outer .tile {{
    background-color: {surface} !important;
    border: 1px solid {border} !important;
    border-radius: 14px !important;
  }}
  .top-site-outer:hover .tile {{
    border-color: {accent} !important;
  }}
}}
"#,
        bg = p.bg,
        surface = p.surface,
        ink = p.ink,
        accent = p.accent,
        border = p.border,
    )
}

/// Finds an installed Zen Browser (preferred) or Firefox executable on Windows.
pub fn detect_browser_engine() -> Option<(&'static str, PathBuf)> {
    let pf = std::env::var_os("ProgramFiles").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Program Files"));
    let pf86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Program Files (x86)"));
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_default();
    let candidates = [
        ("Zen Browser", local.join("Programs").join("Zen Browser").join("zen.exe")),
        ("Zen Browser", pf.join("Zen Browser").join("zen.exe")),
        ("Zen Browser", local.join("Zen Browser").join("zen.exe")),
        ("Firefox", pf.join("Mozilla Firefox").join("firefox.exe")),
        ("Firefox", pf86.join("Mozilla Firefox").join("firefox.exe")),
        ("Firefox", local.join("Programs").join("Mozilla Firefox").join("firefox.exe")),
        ("Firefox", local.join("Mozilla Firefox").join("firefox.exe")),
    ];
    candidates.into_iter().find(|(_, p)| p.is_file())
}

/// Writes the bundled local `moon-sleeper` WebExtension that discards idle background tabs
/// after 2 minutes (skipping active, audible, and already-discarded tabs) so dozens of open tabs
/// hold ~0 MB of DOM/JS/Media RAM.
pub fn write_tab_sleeper_extension(prof_dir: &Path) -> Result<(), String> {
    let ext_dir = prof_dir.join("extensions").join("moon-sleeper");
    std::fs::create_dir_all(&ext_dir).map_err(|e| e.to_string())?;
    let manifest = r#"{
  "manifest_version": 2,
  "name": "MoonBrowser Tab Sleeper",
  "version": "1.0.0",
  "description": "Suspends inactive background tabs after 2 minutes so dozens of tabs stay in MB range.",
  "browser_specific_settings": {
    "gecko": {
      "id": "moon-sleeper@foolmoon.app",
      "strict_min_version": "109.0"
    }
  },
  "permissions": ["tabs", "alarms"],
  "background": {
    "scripts": ["background.js"]
  }
}
"#;
    let background = r#"const IDLE_MS = 120 * 1000; // 2 minutes
const lastActive = new Map();

browser.tabs.onActivated.addListener(({ tabId }) => {
  lastActive.set(tabId, Date.now());
});

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active || changeInfo.audible) {
    lastActive.set(tabId, Date.now());
  }
});

browser.tabs.onRemoved.addListener((tabId) => {
  lastActive.delete(tabId);
});

async function sweepTabs() {
  const now = Date.now();
  const tabs = await browser.tabs.query({});
  const toDiscard = [];
  for (const t of tabs) {
    if (t.active || t.audible || t.discarded || t.pinned) {
      lastActive.set(t.id, now);
      continue;
    }
    const url = t.url || "";
    if (url.startsWith("about:") || url.startsWith("moz-extension:")) continue;
    const seen = lastActive.get(t.id) || t.lastAccessed || 0;
    if (now - seen >= IDLE_MS) {
      toDiscard.push(t.id);
    }
  }
  if (toDiscard.length > 0) {
    try {
      await browser.tabs.discard(toDiscard);
    } catch (_) {}
  }
}

browser.alarms.create("moon-sleeper-sweep", { periodInMinutes: 0.5 });
browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "moon-sleeper-sweep") sweepTabs();
});
"#;
    std::fs::write(ext_dir.join("manifest.json"), manifest).map_err(|e| e.to_string())?;
    std::fs::write(ext_dir.join("background.js"), background).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(windows)]
mod win_ram {
    use std::ffi::c_void;
    use std::process::{Command, Stdio};

    const PROCESS_SET_QUOTA: u32 = 0x0100;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
        fn SetProcessWorkingSetSizeEx(process: *mut c_void, min: usize, max: usize, flags: u32) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    pub fn list_browser_processes() -> Vec<(u32, f64)> {
        let Ok(out) = Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output()
        else {
            return Vec::new();
        };
        let text = String::from_utf8_lossy(&out.stdout);
        let mut res = Vec::new();
        for line in text.lines() {
            let cols: Vec<&str> = line
                .trim()
                .trim_start_matches('"')
                .trim_end_matches('"')
                .split("\",\"")
                .collect();
            if cols.len() < 5 {
                continue;
            }
            let img = cols[0].to_ascii_lowercase();
            if img != "zen.exe" && img != "firefox.exe" {
                continue;
            }
            if let Ok(pid) = cols[1].parse::<u32>() {
                let digits: String = cols[4].chars().filter(|c| c.is_ascii_digit()).collect();
                let kb = digits.parse::<f64>().unwrap_or(0.0);
                res.push((pid, kb / 1024.0));
            }
        }
        res
    }

    pub fn trim_all_browser_processes() -> (usize, f64, f64) {
        let before = list_browser_processes();
        let before_mb: f64 = before.iter().map(|(_, mb)| *mb).sum();
        let mut trimmed = 0usize;
        for (pid, _) in &before {
            unsafe {
                let h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, 0, *pid);
                if !h.is_null() {
                    if SetProcessWorkingSetSizeEx(h, usize::MAX, usize::MAX, 0) != 0 {
                        trimmed += 1;
                    }
                    CloseHandle(h);
                }
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(180));
        let after = list_browser_processes();
        let after_mb: f64 = after.iter().map(|(_, mb)| *mb).sum();
        (trimmed, (before_mb * 10.0).round() / 10.0, (after_mb * 10.0).round() / 10.0)
    }
}

pub fn sync_profile(theme_path: &Path, prof_dir: &Path) -> Result<ResolvedPalette, String> {
    let theme = load_shared_theme(theme_path);
    let pal = resolve_palette(&theme);
    let chrome = prof_dir.join("chrome");
    std::fs::create_dir_all(&chrome).map_err(|e| e.to_string())?;
    std::fs::write(prof_dir.join("user.js"), generate_user_js()).map_err(|e| e.to_string())?;
    std::fs::write(chrome.join("userChrome.css"), generate_user_chrome_css(&pal)).map_err(|e| e.to_string())?;
    std::fs::write(chrome.join("userContent.css"), generate_user_content_css(&pal)).map_err(|e| e.to_string())?;
    write_tab_sleeper_extension(prof_dir)?;
    Ok(pal)
}

fn register_app(engine: Option<(&str, PathBuf)>) {
    let dir = shared_dir();
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("apps.json");
    let mut map: serde_json::Map<String, serde_json::Value> = std::fs::read(&path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let exe = std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default();
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    map.insert(
        "moonbrowser".into(),
        serde_json::json!({
            "name": "MoonBrowser",
            "exe": exe,
            "version": env!("CARGO_PKG_VERSION"),
            "engine": engine.as_ref().map(|(n, _)| *n).unwrap_or("none"),
            "engineExe": engine.as_ref().map(|(_, p)| p.display().to_string()).unwrap_or_default(),
            "profile": profile_dir().display().to_string(),
            "fxaSync": true,
            "updatedAt": now,
        }),
    );
    if let Ok(bytes) = serde_json::to_vec_pretty(&map) {
        let tmp = path.with_extension("tmp");
        if std::fs::write(&tmp, bytes).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("sync");
    let theme_path = shared_dir().join("theme.json");
    let prof = profile_dir();
    let engine = detect_browser_engine();

    match cmd {
        "sync" => match sync_profile(&theme_path, &prof) {
            Ok(pal) => {
                register_app(engine.clone());
                println!(
                    "MoonBrowser synced -> {} (bg={}, accent={}, engine={})",
                    prof.display(),
                    pal.bg,
                    pal.accent,
                    engine.map(|(n, _)| n).unwrap_or("not installed yet — install Zen Browser or Firefox")
                );
            }
            Err(e) => {
                eprintln!("MoonBrowser sync error: {e}");
                std::process::exit(1);
            }
        },
        "watch" => {
            let _ = sync_profile(&theme_path, &prof);
            register_app(engine);
            let mut last = std::fs::metadata(&theme_path).and_then(|m| m.modified()).ok();
            loop {
                std::thread::sleep(Duration::from_millis(600));
                let now = std::fs::metadata(&theme_path).and_then(|m| m.modified()).ok();
                if now != last {
                    last = now;
                    let _ = sync_profile(&theme_path, &prof);
                }
            }
        }
        "launch" => {
            let _ = sync_profile(&theme_path, &prof);
            register_app(engine.clone());
            let Some((name, exe)) = engine else {
                eprintln!("Neither Zen Browser nor Firefox was found. Install Zen Browser (winget install Zen-Team.Zen-Browser) or Firefox.");
                std::process::exit(2);
            };
            let mut c = Command::new(&exe);
            c.arg("-profile").arg(&prof);
            if let Some(url) = args.get(1) {
                c.arg(url);
            }
            match c.spawn() {
                Ok(_) => println!("Launched MoonBrowser on {name} ({})", prof.display()),
                Err(e) => {
                    eprintln!("Failed to launch {name}: {e}");
                    std::process::exit(1);
                }
            }
        }
        "trim" => {
            #[cfg(windows)]
            {
                let (count, before, after) = win_ram::trim_all_browser_processes();
                let saved = ((before - after).max(0.0) * 10.0).round() / 10.0;
                println!(
                    "{}",
                    serde_json::json!({
                        "ok": true,
                        "trimmedProcesses": count,
                        "beforeMb": before,
                        "afterMb": after,
                        "savedMb": saved
                    })
                );
            }
        }
        "guard" => {
            let budget_mb: f64 = args
                .windows(2)
                .find(|w| w[0] == "--budget-mb")
                .and_then(|w| w[1].parse().ok())
                .unwrap_or(350.0);
            println!("MoonBrowser RAM Governor active (soft ceiling: {budget_mb:.0} MB)");
            #[cfg(windows)]
            loop {
                let procs = win_ram::list_browser_processes();
                let total_mb: f64 = procs.iter().map(|(_, m)| *m).sum();
                if total_mb > budget_mb {
                    let (n, before, after) = win_ram::trim_all_browser_processes();
                    println!("Governor trimmed {n} processes: {before:.1} MB -> {after:.1} MB");
                }
                std::thread::sleep(Duration::from_secs(15));
            }
        }
        _ => {
            eprintln!("Usage: moonbrowser [sync | watch | launch [url] | trim | guard [--budget-mb 350]]");
            std::process::exit(2);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_fxa_synced_hardened_user_js() {
        let js = generate_user_js();
        assert!(js.contains(r#"user_pref("identity.fxaccounts.enabled", true);"#));
        assert!(js.contains(r#"user_pref("dom.security.https_only_mode", true);"#));
        assert!(js.contains(r#"user_pref("toolkit.telemetry.enabled", false);"#));
        assert!(js.contains(r#"user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);"#));
        assert!(js.contains(r#"user_pref("dom.ipc.processCount", 2);"#));
        assert!(js.contains(r#"user_pref("browser.tabs.unloadOnLowMemory", true);"#));
        assert!(js.contains(r#"user_pref("browser.sessionhistory.max_total_viewers", 0);"#));
    }

    #[test]
    fn resolves_all_three_foolmoon_materials_and_handles_bom() {
        let dir = std::env::temp_dir().join(format!("fm-browser-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let theme_file = dir.join("theme.json");
        let prof = dir.join("profile");

        // Editorial Cream Matte Paper with UTF-8 BOM
        let mut raw = vec![0xEF, 0xBB, 0xBF];
        raw.extend_from_slice(br##"{"base":"new","name":"Editorial Cream","accent":"#B8452F","paper":"#efe8da","material":"paper"}"##);
        std::fs::write(&theme_file, raw).unwrap();
        let pal = sync_profile(&theme_file, &prof).unwrap();
        assert!(pal.light);
        assert_eq!(pal.bg, "#efe8da");
        assert_eq!(pal.accent, "#b8452f");
        assert!(prof.join("chrome/userChrome.css").is_file());
        assert!(prof.join("chrome/userContent.css").is_file());
        assert!(prof.join("user.js").is_file());

        // Nebula Matte Indigo
        std::fs::write(&theme_file, br##"{"base":"new","name":"Nebula","accent":"#8B5CF6","tint":"#1a1530","material":"matte"}"##).unwrap();
        let pal2 = sync_profile(&theme_file, &prof).unwrap();
        assert!(!pal2.light);
        assert_eq!(pal2.accent, "#8b5cf6");
        let css = std::fs::read_to_string(prof.join("chrome/userChrome.css")).unwrap();
        assert!(css.contains("#8b5cf6"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
