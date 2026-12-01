// === Ad Blocker: page-context script (MAIN world) ===
// Removes ad data from YouTube's player responses before the player reads them,
// so video ads are never scheduled. Runs at document_start in every YouTube
// frame. The isolated-world side (ad-blocker.js) mirrors the on/off setting
// into localStorage, which this script can read (same origin, shared storage).

(() => {
  if (window.__yttAdblockMain) return;
  window.__yttAdblockMain = true;

  const enabled = () => {
    try {
      const s = JSON.parse(localStorage.getItem("ytt_adblock_fast_path") || "null");
      return !s || s.enabled !== false; // on unless switched off
    } catch {
      return true;
    }
  };

  const AD_KEYS = ["adPlacements", "adSlots", "playerAds", "adBreakHeartbeatParams"];

  function prune(obj) {
    if (!obj || typeof obj !== "object" || !enabled()) return obj;
    try {
      const targets = [obj, obj.playerResponse, obj.response?.playerResponse];
      if (Array.isArray(obj)) obj.forEach((o) => targets.push(o?.playerResponse));
      for (const t of targets) {
        if (!t || typeof t !== "object") continue;
        for (const k of AD_KEYS) if (k in t) delete t[k];
      }
    } catch {}
    return obj;
  }

  // 1. Initial page load: the player response is assigned to a global.
  let initial;
  try {
    Object.defineProperty(window, "ytInitialPlayerResponse", {
      configurable: true,
      get: () => initial,
      set: (v) => { initial = prune(v); },
    });
  } catch {}

  // 2. SPA navigations: the player response arrives as JSON.
  const parse = JSON.parse;
  JSON.parse = function (...args) {
    const out = parse.apply(this, args);
    return out && typeof out === "object" && ("adPlacements" in out || "playerAds" in out || out.playerResponse) ? prune(out) : out;
  };
  const json = Response.prototype.json;
  Response.prototype.json = function (...args) {
    return json.apply(this, args).then((out) => {
      if (/\/youtubei\/v1\/(player|next|reel)/.test(this.url || "")) prune(out);
      return out;
    });
  };
})();
