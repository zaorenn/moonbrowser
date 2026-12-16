# MoonBrowser

Nebula-Minimal, ultra-secure, fast Gecko browser layer for the **FoolMoon Ecosystem** (built on **Zen Browser** or **Firefox** with full **Firefox Account (FxA) Sync**).

## Features
- **Zero-CVE Maintenance:** Runs directly on upstream Zen Browser / Firefox so security patches arrive automatically.
- **Full Firefox Account (FxA) Sync:** Bookmarks, tabs, history, passwords, and settings sync natively.
- **Betterfox Hardening (`user.js`):** Strict Tracking Protection, HTTPS-Only, DNS-over-HTTPS, zero telemetry, zero Pocket/sponsored bloat, GPU WebRender & fast networking.
- **Live Shared Theme Sync (`%APPDATA%\FoolMoon\shared\theme.json`):** Auto-generates Nebula-Minimal `userChrome.css` & `userContent.css` matching your active FoolMoon Studio material (Blood Moon Matte Velvet, Editorial Cream Matte Paper, Nebula Matte Indigo).

## Usage
```powershell
moonbrowser sync           # Sync theme.json -> userChrome.css / userContent.css / user.js
moonbrowser watch          # Live-watch shared/theme.json in background
moonbrowser launch [url]   # Launch Zen Browser / Firefox with the hardened FoolMoon profile
```
