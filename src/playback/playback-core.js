// === Playback: settings and decisions ===
// Shared by the YouTube pages, the popup and the background: what the
// playback settings are, and the choices made from them. No DOM and no
// Chrome APIs here, so tests/test_playback.js can run it.
// (Loaded twice on a YouTube page, in playback.js and in content.js: it only
// sets one property, so that's harmless.)

(() => {
  const DEFAULTS = {
    resume: true,        // start a video where it was left
    sponsors: true,      // skip promotions inside videos (SponsorBlock)
    autoPip: true,       // float the video when its tab is left
    audioOnly: false,    // lowest quality, thumbnail instead of the picture
    quality: "auto",     // "auto" leaves it to YouTube
    speed: 1,
    channelSpeed: false, // remember a speed per channel
    channels: {},        // channel id -> { name, rate }
  };

  const QUALITIES = { hd2160: "2160p", hd1440: "1440p", hd1080: "1080p", hd720: "720p", large: "480p", medium: "360p", small: "240p", tiny: "144p" };
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  // Where to start a video again, in seconds. 0: from the beginning (barely
  // started, or watched to about the end). Songs start over, long mixes don't.
  function resumeAt(position, duration, music = false) {
    if (!(position >= 10) || !(duration > 0)) return 0;
    if (music && duration < 15 * 60) return 0;
    const ending = Math.min(120, Math.max(10, duration * 0.05));
    return duration - position <= ending ? 0 : Math.floor(position);
  }

  // The same, from the watch history: the last place this video was left.
  function resumeFromHistory(history, id) {
    for (const day of Object.keys(history || {}).sort().reverse()) {
      const v = (history[day]?.videos || []).find((x) => x.id === id);
      if (v?.currentPosition > 0) return resumeAt(v.currentPosition, v.totalDuration, v.music);
    }
    return 0;
  }

  // The replay graph's peaks. Its start is always high (everyone starts
  // there), so the first few percent don't count.
  function peaks(markers) {
    const m = markers || [];
    const out = [];
    for (let i = Math.max(2, Math.ceil(m.length * 0.04)); i < m.length; i++) {
      const score = m[i].score;
      if (score < 0.25 || score < (m[i - 1]?.score ?? 0) || score <= (m[i + 1]?.score ?? 0)) continue;
      out.push({ time: m[i].start, score });
    }
    return out;
  }
  // The most replayed moment still ahead of `now`, or null.
  function jumpTarget(markers, now) {
    const ahead = peaks(markers).filter((p) => p.time > now + 5);
    return ahead.length ? ahead.reduce((a, b) => (b.score > a.score ? b : a)).time : null;
  }

  // The best available quality that isn't above the wanted one; when they're
  // all above it, the lowest. null: leave it alone.
  function pickQuality(wanted, available) {
    const order = Object.keys(QUALITIES);
    const at = order.indexOf(wanted);
    if (at < 0) return null;
    const have = order.filter((q) => (available || []).includes(q));
    return have.find((q) => order.indexOf(q) >= at) || have.at(-1) || null;
  }

  // The speed for a video. A channel's own speed wins; otherwise music and
  // live streams play as they are.
  function speedFor(settings, { channelId, music, live } = {}) {
    if (live) return 1;
    const own = settings.channelSpeed && settings.channels?.[channelId]?.rate;
    return own || (music ? 1 : settings.speed || 1);
  }

  const core = { DEFAULTS, QUALITIES, SPEEDS, resumeAt, resumeFromHistory, peaks, jumpTarget, pickQuality, speedFor };
  if (typeof module !== "undefined") module.exports = core;
  else self.yttPlaybackCore = core;
})();
