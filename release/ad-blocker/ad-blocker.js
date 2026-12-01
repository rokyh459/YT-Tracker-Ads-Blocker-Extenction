// === Ad Blocker: content script (isolated world) ===
// Runs in every YouTube frame, including the popup / background player frames.
//  - Mirrors the setting into localStorage for adblock-main.js (page context),
//    which strips ads from the player data before they can play.
//  - Hides ad slots in feeds, search, the watch page and the player with CSS.
//  - Fallback: if a video ad still starts, mute it, jump to its end and skip.

(() => {
  if (window.__yttAdblock) return;
  window.__yttAdblock = true;

  const STYLE_ID = "ytt-adblock-style";
  const FAST_PATH = "ytt_adblock_fast_path";
  let enabled = true;

  // Before the storage read resolves, use the last known setting.
  try {
    const cached = JSON.parse(localStorage.getItem(FAST_PATH) || "null");
    if (cached) enabled = cached.enabled !== false;
  } catch {}

  const CSS = `
    /* Feed, search and sidebar ad slots */
    ytd-ad-slot-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer),
    ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    ytd-promoted-sparkles-web-renderer,
    ytd-promoted-video-renderer,
    ytd-display-ad-renderer,
    ytd-compact-promoted-video-renderer,
    ytd-search-pyv-renderer,
    ytd-banner-promo-renderer,
    ytd-statement-banner-renderer,
    ytd-primetime-promo-renderer,
    ytd-brand-video-singleton-renderer,
    ytd-brand-video-shelf-renderer,
    ytd-video-masthead-ad-v3-renderer,
    #masthead-ad,
    /* Watch page */
    #player-ads,
    #panels > ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    ytd-merch-shelf-renderer,
    ytd-companion-slot-renderer,
    ytd-action-companion-ad-renderer,
    ytd-player-legacy-desktop-watch-ads-renderer,
    /* In-player overlays */
    .ytp-ad-overlay-container,
    .ytp-ad-overlay-slot,
    .ytp-ad-image-overlay,
    .ytp-suggested-action-badge,
    /* Shorts ads */
    ytd-reel-video-renderer:has(ytd-ad-slot-renderer),
    ytd-reel-video-renderer:has(.ytd-ad-slot-renderer),
    /* Mobile site (m.youtube.com) */
    ytm-promoted-sparkles-web-renderer,
    ytm-promoted-video-renderer,
    ytm-companion-ad-renderer,
    ytm-companion-slot,
    ytm-rich-item-renderer:has(ad-slot-renderer),
    ytm-item-section-renderer:has(ad-slot-renderer),
    ad-slot-renderer,
    /* YouTube Music */
    ytmusic-mealbar-promo-renderer,
    ytmusic-statement-banner-renderer,
    /* Embeds */
    .ytp-ad-module .ytp-ad-overlay-container,
    /* Anti-adblock popup (the video is resumed by the skipper) */
    ytd-enforcement-message-view-model,
    tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
    tp-yt-iron-overlay-backdrop:has(~ tp-yt-paper-dialog ytd-enforcement-message-view-model) {
      display: none !important;
    }
  `;

  function applyStyle() {
    let el = document.getElementById(STYLE_ID);
    if (!enabled) return el?.remove();
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      el.textContent = CSS;
      (document.head || document.documentElement).appendChild(el);
    }
  }

  // ─── Fallback video-ad skipper ───
  let mutedByUs = false;
  function dismissEnforcement() {
    const msg = document.querySelector("ytd-enforcement-message-view-model");
    if (!msg) return;
    msg.closest("tp-yt-paper-dialog")?.remove();
    document.querySelectorAll("tp-yt-iron-overlay-backdrop").forEach((b) => b.remove());
    msg.remove();
    // The popup pauses the video; carry on.
    const video = document.querySelector("#movie_player video, .html5-video-player video");
    if (video?.paused) video.play().catch(() => {});
  }
  function skipAds() {
    if (!enabled) return;
    dismissEnforcement();
    const player = document.querySelector("#movie_player, .html5-video-player");
    const video = player?.querySelector("video");
    if (!player || !video) return;

    if (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting")) {
      if (!video.muted) { video.muted = true; mutedByUs = true; }
      document
        .querySelectorAll(".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot button")
        .forEach((b) => b.click());
      if (isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.1) {
        video.currentTime = video.duration;
      }
    } else if (mutedByUs) {
      video.muted = false;
      mutedByUs = false;
    }
  }

  function setEnabled(value) {
    enabled = value !== false;
    try { localStorage.setItem(FAST_PATH, JSON.stringify({ enabled })); } catch {}
    applyStyle();
    if (!enabled && mutedByUs) {
      const video = document.querySelector("#movie_player video");
      if (video) video.muted = false;
      mutedByUs = false;
    }
  }

  applyStyle();
  chrome.storage.local.get("ytt_adblock_settings", (data) => setEnabled(data?.ytt_adblock_settings?.enabled));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.ytt_adblock_settings) setEnabled(changes.ytt_adblock_settings.newValue?.enabled);
  });

  // A cheap poll instead of a MutationObserver: YouTube mutates the DOM
  // constantly, and an ad only needs catching within a fraction of a second.
  setInterval(() => {
    if (!enabled) return;
    if (!document.getElementById(STYLE_ID)) applyStyle(); // <head> can be rebuilt
    skipAds();
  }, 250);
})();
