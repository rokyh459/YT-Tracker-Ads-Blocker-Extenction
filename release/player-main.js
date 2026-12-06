// === Page-side helper: YouTube's player object, for the content scripts ===
// Quality, speed and captions are only reachable through YouTube's player
// object, which lives in the page's own JavaScript (content scripts can't see
// it). This runs in the page and answers a short list of player calls that
// player-frame.js (the extension's own frames) and playback.js ask for. It
// does nothing in other frames, such as embedded videos.
(() => {
  if (window.top !== window && !new URLSearchParams(location.search).has("ytt_frame")) return;

  // What's playing. (The page's own details lag behind when the video
  // changes; the player's don't.)
  function info() {
    const r = document.getElementById("movie_player")?.getPlayerResponse?.();
    const d = r?.videoDetails;
    if (!d?.videoId) return null;
    return {
      id: d.videoId,
      channelId: d.channelId || "",
      channel: d.author || "",
      live: !!d.isLive,
      music: r.microformat?.playerMicroformatRenderer?.category === "Music",
    };
  }

  // The replay graph ("most replayed") comes with the page's data; a video
  // without one is passed on with an empty list.
  window.addEventListener("yt-page-data-fetched", (e) => {
    const page = e.detail?.pageData;
    const id = page?.playerResponse?.videoDetails?.videoId || page?.endpoint?.watchEndpoint?.videoId;
    if (!id) return;
    const list = (page.response?.frameworkUpdates?.entityBatchUpdate?.mutations || [])
      .map((m) => m.payload?.macroMarkersListEntity)
      .find((m) => m?.markersList?.markerType === "MARKER_TYPE_HEATMAP" && m.externalVideoId === id);
    const markers = (list?.markersList.markers || []).map((m) => ({ start: m.startMillis / 1000, score: m.intensityScoreNormalized }));
    window.postMessage({ yttHeat: { id, markers } }, location.origin);
  });

  const ALLOWED = new Set([
    "getAvailableQualityLevels", "getPlaybackQuality", "setPlaybackQualityRange",
    "getAvailablePlaybackRates", "getPlaybackRate", "setPlaybackRate",
    "getOption", "setOption", "loadModule", "unloadModule",
    // While the video floats (picture-in-picture) the next one loads in
    // place: reloading the frame would close the floating video.
    "loadVideoById",
    "seekTo",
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
      const p = document.getElementById("movie_player");
      if (call.method === "ytt:info") result = info();
      else {
        if (!ALLOWED.has(call.method)) throw new Error("not allowed");
        if (typeof p?.[call.method] !== "function") throw new Error("player not ready");
        result = p[call.method](...(call.args || []));
        result = result === undefined ? null : JSON.parse(JSON.stringify(result));
      }
    } catch (err) {
      error = String(err?.message || err);
    }
    window.postMessage({ yttPlayerReply: { id: call.id, result, error } }, location.origin);
  });
})();
