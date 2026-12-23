/**
 * What MoonBrowser sets differently from Firefox, as defaults: whatever the user changes wins. Every name is one the engine reads
 * (tests/prefs.test.mjs holds the list against it), each with its reason.
 */
export const DEFAULTS = {
  /* nothing is told about you */
  "toolkit.telemetry.unified": false,
  "toolkit.telemetry.newProfilePing.enabled": false,
  "toolkit.telemetry.shutdownPingSender.enabled": false,
  "toolkit.telemetry.updatePing.enabled": false,
  "toolkit.telemetry.bhrPing.enabled": false,
  "toolkit.telemetry.firstShutdownPing.enabled": false,
  "browser.newtabpage.activity-stream.telemetry": false,
  "browser.newtabpage.activity-stream.feeds.telemetry": false,
  "app.shield.optoutstudies.enabled": false,
  "app.normandy.enabled": false,
  "browser.discovery.enabled": false,
  "browser.tabs.crashReporting.sendReport": false,

  /* nothing is sold or announced to you */
  "browser.startup.homepage_override.mstone": "ignore",
  "browser.preferences.moreFromMozilla": false,
  "browser.uitour.enabled": false,
  // the first private window would put a shortcut of its own into Start, and that one opens the engine without MoonBrowser
  "browser.privateWindowSeparation.enabled": false,
  "browser.urlbar.trending.featureGate": false,
  "browser.newtabpage.activity-stream.showSponsored": false,
  "browser.newtabpage.activity-stream.showSponsoredTopSites": false,
  "browser.newtabpage.activity-stream.feeds.section.topstories": false,
  "browser.vpn_promo.enabled": false,
  "extensions.htmlaboutaddons.recommendations.enabled": false,
  "datareporting.policy.firstRunURL": "",
  // Mozilla's welcome card would say, under our name, that diagnostics are sent to us; nothing is sent (the policy switches it off)
  "termsofuse.bypassNotification": true,
  "datareporting.policy.dataSubmissionPolicyBypassNotification": true,

  /* the machine-learning parts stay off, and out of memory, until you turn them on */
  "browser.ml.enable": false,
  "browser.ml.chat.enabled": false,
  "browser.ml.linkPreview.enabled": false,
  "browser.tabs.groups.smart.enabled": false,

  /* safer, where sites keep working */
  "dom.security.https_only_mode": true,
  "privacy.globalprivacycontrol.enabled": true,
  /* names are asked for over an encrypted line, from a service that knows no bad ones; the PC's own way where that does not get through */
  "network.trr.mode": 2,
  "network.trr.uri": "https://dns.quad9.net/dns-query",
  "network.trr.default_provider_uri": "https://dns.quad9.net/dns-query",
  "network.trr.bootstrapAddr": "9.9.9.9",
  /* nothing is looked up or fetched for links nobody pressed */
  "network.dns.disablePrefetch": true,
  "network.dns.disablePrefetchFromHTTPS": true,
  "network.prefetch-next": false,
  /* what a site may learn from the machine and from where one came */
  "privacy.fingerprintingProtection": true,
  "network.http.referer.XOriginTrimmingPolicy": 2,
  "media.peerconnection.ice.default_address_only": true,
  "media.peerconnection.ice.proxy_only_if_behind_proxy": true,
  /* windows only for a press, few at a time, and none that moves the page beneath it */
  "dom.popup_allowed_events": "click dblclick mousedown pointerdown",
  "dom.popup_maximum": 4,
  /* a space that goes through the tunnel never falls back to going out directly, and its names are looked up at the far end */
  "network.proxy.failover_direct": false,
  "network.proxy.socks_remote_dns": true,
  "dom.disable_window_move_resize": true,
  /* certificates and old ciphers */
  "security.ssl.treat_unsafe_negotiation_as_broken": true,
  "security.tls.enable_0rtt_data": false,
  "security.cert_pinning.enforcement_level": 2,
  "security.mixed_content.block_display_content": true,
  /* a saved password goes in when its field is touched, not to whatever form is hidden in a page */
  "signon.autofillForms": false,
  "signon.formlessCapture.enabled": false,
  "network.auth.subresource-http-auth-allow": 1,
  /* a document is read, not run */
  "pdfjs.enableScripting": false,
  /* "we value your privacy": the engine presses "reject" by itself where it knows how */
  "cookiebanners.service.mode": 1,
  "cookiebanners.service.mode.privateBrowsing": 1,
  /* spaces may have cookies of their own */
  "privacy.userContext.ui.enabled": false,

  /* memory: a site's tabs share two processes instead of four, one spare process waits instead of three, fewer left pages are kept alive whole */
  "dom.ipc.processCount.webIsolated": 2,
  "dom.ipc.processPrelaunch.fission.number": 1,
  "browser.sessionhistory.max_total_viewers": 4,
  "browser.newtab.preload": false,
  /* the session is written once a minute when something changed, not every 15 seconds */
  "browser.sessionstore.interval": 60000,
  /* the pinned sites of last time wait to be opened, as the other tabs do; rest.sys.mjs wakes those that may send notifications */
  "browser.sessionstore.restore_pinned_tabs_on_demand": true,

  /* the window: tabs in a rail at the side */
  "sidebar.revamp": true,
  "sidebar.verticalTabs": true,
  "sidebar.verticalTabs.dragToPinPromo.dismissed": true,
  "sidebar.new-sidebar.has-used": true,
  "sidebar.main.tools": "history,bookmarks",
  "sidebar.animation.duration-ms": 180,
  "sidebar.animation.expand-on-hover.duration-ms": 200,
  "browser.toolbars.bookmarks.visibility": "never",
  "browser.urlbar.groupLabels.enabled": false,
  "browser.startup.preXulSkeletonUI": false,
  "browser.startup.page": 3,
  "browser.compactmode.show": true,
  /* scrolling as a body with weight: it gives way at once and settles without bouncing */
  "general.smoothScroll.msdPhysics.enabled": true,
  "general.smoothScroll.msdPhysics.motionBeginSpringConstant": 600,
  "general.smoothScroll.msdPhysics.regularSpringConstant": 650,
  "general.smoothScroll.msdPhysics.slowdownSpringConstant": 250,
  "mousewheel.default.delta_multiplier_y": 120,

  /* the engine comes from moonbrowser.exe, which checks it against Mozilla's sums and signature */
  "app.update.service.enabled": false,

  /* MoonBrowser's own */
  "moon.follow": true,
  "moon.look": "",
  "moon.bar.width": 760,
  "moon.gap": 8,
  "moon.start.sites": true,
  "moon.start.bring": true,
  "moon.start.moon": true,
  "moon.start.icons": true,
  "moon.start.layout": "shelf",
  "moon.palette": true,
  "moon.glance.external": true,
  "moon.vpn.on": false,
  "moon.vpn.way": "tor",
  "moon.spaces": "",
  "moon.guard.on": true,
  "moon.get.handoff": true,
  "moon.shield.on": true,
  "moon.shield.ads": true,
  "moon.shield.trackers": true,
  "moon.shield.danger": true,
  "moon.shield.walls": true,
  "moon.shield.popups": true,
  "moon.shield.rules": "",
  "moon.rest.on": true,
  "moon.rest.minutes": 20,
  "moon.rest.budget": 1500,
  "moon.rest.keep": "",
};

/** Taken by the engine only as a choice of the user's. */
export const ONCE = {
  "browser.contentblocking.category": "strict",
};

/** Written into the profile by MoonBrowser 0.2 and before; most did nothing, some harm. They go back to what the engine wants. */
export const FORMER = [
  "toolkit.legacyUserProfileCustomizations.stylesheets", "svg.context-properties.content.enabled", "gfx.webrender.all", "gfx.canvas.accelerated.cache-items",
  "gfx.canvas.accelerated.cache-size", "image.mem.decode_bytes_at_a_time", "network.http.max-connections", "network.http.max-persistent-connections-per-server",
  "network.dnsCacheEntries", "network.dnsCacheExpiration", "mousewheel.default.delta_multiplier_y", "dom.ipc.processCount", "dom.ipc.processCount.webIsolated",
  "dom.ipc.processCount.file", "dom.ipc.processCount.extension", "dom.ipc.processCount.privilegedabout", "dom.ipc.processPrelaunch.enabled",
  "browser.tabs.min_inactive_duration_before_unload", "browser.low_commit_space_threshold_mb", "browser.sessionstore.restore_pinned_tabs_on_demand",
  "browser.sessionhistory.max_entries", "browser.sessionhistory.max_total_viewers", "browser.cache.memory.capacity", "browser.cache.memory.max_entry_size",
  "image.mem.surfacecache.max_size_kb", "image.mem.min_expiration_ms", "media.memory_cache_max_size", "media.cache_readahead_limit", "media.cache_resume_threshold",
  "javascript.options.mem.high_water_mark", "javascript.options.mem.max", "network.prefetch-next", "network.dns.disablePrefetch", "browser.urlbar.speculativeConnect.enabled",
  "network.http.speculative-parallel-limit", "accessibility.force_disabled", "extensions.autoDisableScopes", "network.trr.mode", "dom.security.https_only_mode_send_http_background_request",
  "browser.tabs.warnOnClose", "browser.aboutConfig.showWarning", "browser.contentblocking.category", "privacy.query_stripping.enabled",
];
