// === Playback (background): what the pages can't look up themselves ===

let playbackSettings = { ...yttPlaybackCore.DEFAULTS };
chrome.storage.local.get("ytt_playback_settings").then((d) => {
  playbackSettings = { ...yttPlaybackCore.DEFAULTS, ...d.ytt_playback_settings };
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.ytt_playback_settings)
    playbackSettings = { ...yttPlaybackCore.DEFAULTS, ...changes.ytt_playback_settings.newValue };
});

// Where a video was left, if it should start there.
const resumePoint = (id) => (playbackSettings.resume ? yttPlaybackCore.resumeFromHistory(allHistory, id) : 0);

// Promotions inside a video, marked by SponsorBlock's community. Only the
// first 4 characters of the id's hash are sent, and the answer holds every
// video that shares them: the service never learns which one is being watched.
const sponsorCache = new Map(); // videoId -> [[start, end]]
async function sponsorSegments(id) {
  if (sponsorCache.has(id)) return sponsorCache.get(id);
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  const prefix = [...new Uint8Array(buf)].slice(0, 2).map((b) => b.toString(16).padStart(2, "0")).join("");
  const query = new URLSearchParams({ categories: '["sponsor","selfpromo"]', actionTypes: '["skip"]' });
  const res = await fetch(`https://sponsor.ajay.app/api/skipSegments/${prefix}?${query}`, { credentials: "omit" });
  // 404: nothing marked for any of them.
  if (!res.ok && res.status !== 404) throw new Error(`SponsorBlock: ${res.status}`);
  const list = res.ok ? await res.json() : [];
  const segments = (list.find((v) => v.videoID === id)?.segments || [])
    .filter((s) => s.segment[1] - s.segment[0] > 1)
    .map((s) => s.segment)
    .sort((a, b) => a[0] - b[0]);
  if (sponsorCache.size > 100) sponsorCache.delete(sponsorCache.keys().next().value);
  sponsorCache.set(id, segments);
  return segments;
}

async function handlePlaybackMessage(request) {
  switch (request.action) {
    case "PLAYBACK_RESUME":
      return { time: resumePoint(request.id) };
    case "PLAYBACK_SPONSORS":
      return { segments: await sponsorSegments(request.id) };
    case "PLAYBACK_HEAT":
      return { markers: await ytData.fetchHeat(request.id) };
    default:
      return { error: "Unknown playback action" };
  }
}
