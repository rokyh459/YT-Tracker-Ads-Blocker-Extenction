// === Remote Player: page-side helper in the extension's own YouTube frames ===
// Quality and captions are only reachable through YouTube's player object,
// which lives in the page's own JavaScript (player-frame.js, a content
// script, can't see it). This runs in the page and answers a short list of
// player calls that player-frame.js asks for. It does nothing in normal
// YouTube tabs: only in a frame this extension loaded (ytt_frame=…).
(() => {
  if (window.top === window || !new URLSearchParams(location.search).has("ytt_frame")) return;
  const ALLOWED = new Set([
    "getAvailableQualityLevels", "getPlaybackQuality", "setPlaybackQualityRange",
    "getAvailablePlaybackRates", "getPlaybackRate", "setPlaybackRate",
    "getOption", "setOption", "loadModule", "unloadModule",
    // While the video floats (picture-in-picture) the next one loads in
    // place: reloading the frame would close the floating video.
    "loadVideoById",
    // Volume through the player (0-100), not the <video>: YouTube lowers the
    // element's volume per video for loudness normalisation.
    "getVolume", "setVolume", "isMuted", "mute", "unMute",
  ]);
  window.addEventListener("message", (e) => {
    const call = e.source === window && e.data?.yttPlayerCall;
    if (!call) return;
    let result = null;
    let error = null;
    try {
      if (!ALLOWED.has(call.method)) throw new Error("not allowed");
      const p = document.getElementById("movie_player");
      if (typeof p?.[call.method] !== "function") throw new Error("player not ready");
      result = p[call.method](...(call.args || []));
      result = result === undefined ? null : JSON.parse(JSON.stringify(result));
    } catch (err) {
      error = String(err?.message || err);
    }
    window.postMessage({ yttPlayerReply: { id: call.id, result, error } }, location.origin);
  });
})();
