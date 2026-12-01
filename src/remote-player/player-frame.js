// === Remote Player: script inside the extension's own YouTube frames ===
// Runs only when youtube.com is framed by this extension (the offscreen
// background player, or the popup's inline player). Reports status to the
// background over a port and executes playback commands from it.

(() => {
  const anc = location.ancestorOrigins;
  if (window.top === window || !anc || anc[0] !== `chrome-extension://${chrome.runtime.id}`) return;

  const params = new URLSearchParams(location.search);
  const role = params.get("ytt_frame") || "bg";
  // Where to start, and whether to stay paused: set when playback moves
  // between the popup and the background.
  let startAt = +params.get("ytt_start") || 0;
  let holdPaused = params.has("ytt_paused");

  // Make the player fill the frame; hide the rest of the page.
  const style = document.createElement("style");
  style.textContent = `
    html, body { overflow: hidden !important; background: #000 !important; }
    #movie_player, #movie_player.ytp-fullscreen, ytd-player #container {
      position: fixed !important; inset: 0 !important;
      width: 100vw !important; height: 100vh !important; z-index: 2147483647 !important;
    }
    /* YouTube sizes the video container for its own layout; in a small frame
       it collapses to 0px tall, leaving audio and captions with no picture. */
    #movie_player .html5-video-container {
      position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important;
    }
    #movie_player video.html5-main-video {
      position: absolute !important; inset: 0 !important;
      width: 100% !important; height: 100% !important; object-fit: contain !important;
    }
    #masthead-container, ytd-masthead, #frosted-glass,
    ytd-popup-container, tp-yt-iron-overlay-backdrop { display: none !important; }
  `;
  // The popup's frame is only the picture (the sound plays in the background,
  // driven by the popup's own controls): no YouTube controls on it.
  if (role === "popup") style.textContent += `
    .ytp-chrome-top, .ytp-chrome-bottom, .ytp-gradient-top, .ytp-gradient-bottom,
    .ytp-pause-overlay, .ytp-ce-element, .ytp-cards-teaser, .ytp-paid-content-overlay,
    .ytp-large-play-button, .ytp-autonav-endscreen-countdown-overlay, .html5-endscreen { display: none !important; }
  `;
  (document.head || document.documentElement).appendChild(style);
  setTimeout(() => window.dispatchEvent(new Event("resize")), 1500);

  const getVideo = () => document.querySelector("#movie_player video") || document.querySelector("video");

  // During an ad the <video> holds the ad, so its time isn't the video's.
  let contentTime = 0;
  const adShowing = () => !!document.querySelector("#movie_player.ad-showing");

  function status() {
    const v = getVideo();
    const ad = adShowing();
    if (v && !ad && startAt && v.duration > 0) {
      if (Math.abs(v.currentTime - startAt) > 3) v.currentTime = startAt;
      startAt = 0;
    }
    if (v && !ad) contentTime = startAt || v.currentTime;
    if (v && role === "popup" && !v.muted) v.muted = true;
    return {
      adShowing: ad,
      role,
      videoId: params.get("v"),
      title:
        document.querySelector("ytd-watch-metadata h1")?.textContent?.trim() ||
        document.title.replace(/ - YouTube$/, ""),
      channel:
        document.querySelector("ytd-video-owner-renderer #channel-name a")?.textContent?.trim() ||
        document.querySelector('span[itemprop="author"] link[itemprop="name"]')?.getAttribute("content") ||
        document.querySelector(".ytp-title-channel-name, .ytp-ce-channel-title")?.textContent?.trim() ||
        "",
      paused: v ? v.paused : true,
      currentTime: contentTime,
      duration: v && !ad && isFinite(v.duration) ? v.duration : 0,
      volume: v ? v.volume : 1,
      muted: v ? v.muted : false,
      options,
    };
  }

  // Calls into YouTube's player object, through player-main.js in the page.
  let callId = 0;
  const waiting = new Map();
  window.addEventListener("message", (e) => {
    const r = e.source === window && e.data?.yttPlayerReply;
    if (!r || !waiting.has(r.id)) return;
    waiting.get(r.id)(r.error ? null : r.result);
    waiting.delete(r.id);
  });
  const callPlayer = (method, ...args) =>
    new Promise((resolve) => {
      const id = ++callId;
      waiting.set(id, resolve);
      window.postMessage({ yttPlayerCall: { id, method, args } }, location.origin);
      setTimeout(() => waiting.has(id) && (waiting.delete(id), resolve(null)), 1000);
    });

  // Speed, quality and captions, for the popup's settings menu.
  let options = null;
  let captionTracks = []; // the player's own track objects, to hand back when choosing one
  const trackKey = (t) => t?.vss_id || (t?.languageCode ? `${t.languageCode}|${t.kind || ""}` : "");
  async function readOptions() {
    const v = getVideo();
    const [qualities, quality, rates, tracks, track, translations] = await Promise.all([
      callPlayer("getAvailableQualityLevels"),
      callPlayer("getPlaybackQuality"),
      callPlayer("getAvailablePlaybackRates"),
      // includeAsr: without it the auto-generated tracks are left out.
      callPlayer("getOption", "captions", "tracklist", { includeAsr: true }),
      callPlayer("getOption", "captions", "track"),
      callPlayer("getOption", "captions", "translationLanguages"),
    ]);
    captionTracks = Array.isArray(tracks) ? tracks : [];
    options = {
      rate: v?.playbackRate || 1,
      rates: Array.isArray(rates) && rates.length ? rates : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
      quality: quality || "auto",
      qualities: Array.isArray(qualities) ? qualities : [],
      captions: captionTracks.map((t) => ({
        key: trackKey(t),
        name: t.displayName || t.languageName || t.languageCode,
        auto: t.kind === "asr",
      })),
      caption: track && track.languageCode ? trackKey(track) : "",
      translations: (Array.isArray(translations) ? translations : []).map((l) => ({ code: l.languageCode, name: l.languageName })),
      translation: track?.translationLanguage?.languageCode || "",
    };
  }
  async function setOption(msg) {
    const v = getVideo();
    if (msg.cmd === "set-rate") {
      const ok = await callPlayer("setPlaybackRate", msg.rate);
      if (ok === null && v) v.playbackRate = msg.rate; // the player didn't answer: set it on the video
    } else if (msg.cmd === "set-quality") {
      await callPlayer("setPlaybackQualityRange", msg.quality, msg.quality);
      // The video's source changes underneath: give the popup a fresh picture.
      if (streamSid) setTimeout(() => streamSid && startStream(streamSid), 1200);
    } else if (msg.cmd === "set-captions") {
      const base = captionTracks.find((t) => trackKey(t) === msg.key);
      if (base) {
        await callPlayer("loadModule", "captions");
        const lang = msg.translate && options?.translations?.find((l) => l.code === msg.translate);
        await callPlayer("setOption", "captions", "track", lang ? { ...base, translationLanguage: { languageCode: lang.code, languageName: lang.name } } : base);
      } else {
        // Off, but keep the module so the list stays available.
        await callPlayer("setOption", "captions", "track", {});
      }
    }
    await readOptions();
  }
  if (role === "bg") {
    // The captions list appears once the captions module has loaded once.
    setTimeout(() => callPlayer("loadModule", "captions").then(readOptions), 2500);
    setInterval(readOptions, 3000);
  }

  const port = chrome.runtime.connect({ name: `player-frame:${role}` });
  const push = () => {
    try { port.postMessage({ type: "status", status: status() }); } catch {}
  };

  // The picture, streamed to the popup over a local WebRTC connection, so
  // opening the popup shows the playing video at once instead of loading
  // YouTube again. Only the background frame sends; no audio goes (it plays here).
  let pc = null;
  let streamSid = null;
  const iceDone = (conn) =>
    conn.iceGatheringState === "complete"
      ? Promise.resolve()
      : new Promise((r) => {
          const t = setTimeout(r, 1500);
          conn.addEventListener("icegatheringstatechange", () => conn.iceGatheringState === "complete" && (clearTimeout(t), r()));
        });
  function stopStream() {
    try { pc?.close(); } catch {}
    pc = null;
    streamSid = null;
  }
  async function startStream(sid) {
    stopStream();
    const v = getVideo();
    if (!v?.captureStream) return port.postMessage({ type: "stream-error", sid });
    streamSid = sid;
    const conn = (pc = new RTCPeerConnection());
    const stream = v.captureStream();
    const sender = conn.addTransceiver("video", { direction: "sendonly", streams: [stream] }).sender;
    // The track changes when the source does (an ad, then the video).
    const attach = () => {
      const track = stream.getVideoTracks().find((t) => t.readyState === "live");
      if (track && sender.track !== track) sender.replaceTrack(track).catch(() => {});
    };
    attach();
    stream.addEventListener("addtrack", attach);
    v.addEventListener("loadeddata", attach);
    // If the picture's track ends (the player swapped its source), start over.
    const watchTrack = () => sender.track?.addEventListener("ended", () => pc === conn && setTimeout(() => pc === conn && startStream(sid), 500), { once: true });
    watchTrack();
    stream.addEventListener("addtrack", watchTrack);
    try {
      await conn.setLocalDescription(await conn.createOffer());
      await iceDone(conn);
      if (pc === conn) port.postMessage({ type: "stream-offer", sid, sdp: conn.localDescription.sdp });
    } catch {
      port.postMessage({ type: "stream-error", sid });
    }
  }

  port.onMessage.addListener((msg) => {
    const v = getVideo();
    if (role === "bg") {
      if (msg.cmd === "stream-start") return void startStream(msg.sid);
      if (msg.cmd === "stream-answer") {
        if (pc && msg.sid === streamSid) pc.setRemoteDescription({ type: "answer", sdp: msg.sdp }).catch(() => {});
        return;
      }
      if (msg.cmd === "stream-stop") return void stopStream();
      if (/^set-(rate|quality|captions)$/.test(msg.cmd)) return void setOption(msg).then(push);
    }
    switch (msg.cmd) {
      case "toggle": holdPaused = false; if (v) v.paused ? v.play() : v.pause(); break;
      case "play": holdPaused = false; v?.play().catch(() => {}); break;
      case "pause": v?.pause(); break;
      case "seek": if (v) v.currentTime = msg.time; break;
      case "skip": if (v) v.currentTime = Math.max(0, v.currentTime + msg.seconds); break;
      case "volume": if (v && role !== "popup") { v.volume = msg.volume; v.muted = msg.volume === 0; } break;
      case "next": document.querySelector(".ytp-next-button")?.click(); break;
    }
    push();
  });

  // Status heartbeat; also counts the time toward the tracker's history.
  setInterval(() => {
    push();
    const s = status();
    if (role !== "popup" && !s.paused && s.videoId) {
      chrome.runtime.sendMessage({
        action: "REPORT_WATCH_TIME",
        delta: 1,
        videoId: s.videoId,
        videoTitle: s.title,
        channelName: s.channel,
        currentPosition: s.currentTime,
        totalDuration: s.duration,
        isPlaying: true,
      }).catch(() => {});
    }
  }, 1000);

  document.addEventListener("ended", (e) => {
    if (e.target.tagName === "VIDEO") port.postMessage({ type: "ended" });
  }, true);

  // Autoplay can be held back until something asks for it. A frame opened
  // paused stays paused until it's told to play (YouTube autoplays anyway).
  document.addEventListener("loadedmetadata", (e) => {
    if (e.target.tagName !== "VIDEO") return;
    // The picture frame is silent. YouTube may remember that mute for the
    // whole site, so the background player undoes it.
    e.target.muted = role === "popup";
    if (!holdPaused) e.target.play().catch(() => {});
  }, true);
  document.addEventListener("playing", (e) => {
    if (e.target.tagName !== "VIDEO" || adShowing()) return;
    if (role === "bg" && e.target.volume > 0) e.target.muted = false;
    if (!holdPaused) return;
    e.target.pause();
    holdPaused = false;
  }, true);
  // Seek as soon as the video can, not on the next heartbeat.
  document.addEventListener("loadeddata", () => { status(); push(); }, true);
})();
