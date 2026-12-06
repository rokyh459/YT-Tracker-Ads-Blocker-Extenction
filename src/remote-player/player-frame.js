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
  // While the video floats (picture-in-picture), the next video loads in
  // place (load-video): a reload would close the floating video. These then
  // replace what the page's URL and headings say.
  let loadedId = null;
  let loadedMeta = null;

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
    /* The rest of the watch page: in a large frame YouTube draws it over
       the player: the title and its buttons,
       the suggestions column, comments, chat. Only the player shows. */
    ytd-watch-flexy #secondary, ytd-watch-flexy #below, ytd-watch-metadata,
    ytd-watch-flexy #related, ytd-comments, ytd-live-chat-frame, #chat-container,
    ytd-watch-flexy #panels, ytd-engagement-panel-section-list-renderer,
    ytd-watch-next-secondary-results-renderer, #guide, tp-yt-app-drawer,
    .ytp-fullscreen-grid, .ytp-fullscreen-quick-actions { display: none !important; }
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
      videoId: loadedId || params.get("v"),
      title:
        loadedMeta?.title ||
        document.querySelector("ytd-watch-metadata h1")?.textContent?.trim() ||
        document.title.replace(/ - YouTube$/, ""),
      channel:
        loadedMeta?.channel ||
        document.querySelector("ytd-video-owner-renderer #channel-name a")?.textContent?.trim() ||
        document.querySelector('span[itemprop="author"] link[itemprop="name"]')?.getAttribute("content") ||
        document.querySelector(".ytp-title-channel-name, .ytp-ce-channel-title")?.textContent?.trim() ||
        "",
      paused: v ? v.paused : true,
      pip: !!document.pictureInPictureElement,
      // Also in every heartbeat, so a missed "ended" message still counts.
      ended: !!v && !ad && v.ended,
      currentTime: contentTime,
      duration: v && !ad && isFinite(v.duration) ? v.duration : 0,
      // YouTube's own volume setting when known: the element's is that times
      // the video's loudness normalisation, so it differs from video to video.
      volume: ytVolume != null ? ytVolume / 100 : v ? v.volume : 1,
      muted: ytMuted != null ? ytMuted : v ? v.muted : false,
      options,
      // playback.js, in this same frame: the most replayed moment ahead, and
      // what it last did (skipped a promotion...).
      jump: window.yttPlayback?.jumpAt() ?? null,
      notice: window.yttPlayback?.notice || null,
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
      setTimeout(() => [...streams.keys()].forEach(startStream), 1200);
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
  // Sends the status (worked out now, or the one just worked out).
  const push = (s = status()) => {
    try { port.postMessage({ type: "status", status: s }); } catch {}
  };

  // The picture, streamed over local WebRTC connections, so the popup shows
  // the playing video at once instead of
  // loading YouTube again. One connection per viewer, by its stream id. Only
  // the background frame sends; no audio goes (it plays here).
  const streams = new Map(); // sid -> RTCPeerConnection
  const iceDone = (conn) =>
    conn.iceGatheringState === "complete"
      ? Promise.resolve()
      : new Promise((r) => {
          const t = setTimeout(r, 1500);
          conn.addEventListener("icegatheringstatechange", () => conn.iceGatheringState === "complete" && (clearTimeout(t), r()));
        });
  // Stop one viewer's stream, or all of them.
  function stopStream(sid) {
    for (const [id, conn] of streams) {
      if (sid && id !== sid) continue;
      try { conn.close?.(); } catch {}
      streams.delete(id);
    }
  }
  // A new frame is asked for its picture as soon as it connects, before
  // YouTube has made its <video>: wait for it (up to 15s) rather than fail,
  // which would send the popup to its fallback frame.
  async function startStream(sid) {
    stopStream(sid);
    const claim = {};
    streams.set(sid, claim); // a newer request for this viewer replaces it
    let v = getVideo();
    for (let i = 0; !v?.captureStream && i < 60 && streams.get(sid) === claim; i++) {
      await new Promise((r) => setTimeout(r, 250));
      v = getVideo();
    }
    if (streams.get(sid) !== claim) return;
    streams.delete(sid);
    if (!v?.captureStream) return port.postMessage({ type: "stream-error", sid });
    const conn = new RTCPeerConnection();
    streams.set(sid, conn);
    const live = () => streams.get(sid) === conn;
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
    const watchTrack = () => sender.track?.addEventListener("ended", () => live() && setTimeout(() => live() && startStream(sid), 500), { once: true });
    watchTrack();
    stream.addEventListener("addtrack", watchTrack);
    try {
      await conn.setLocalDescription(await conn.createOffer());
      await iceDone(conn);
      if (live()) port.postMessage({ type: "stream-offer", sid, sdp: conn.localDescription.sdp });
    } catch {
      port.postMessage({ type: "stream-error", sid });
    }
  }

  port.onMessage.addListener((msg) => {
    const v = getVideo();
    if (role === "bg") {
      if (msg.cmd === "stream-start") return void startStream(msg.sid);
      if (msg.cmd === "stream-answer") {
        const conn = streams.get(msg.sid);
        if (conn instanceof RTCPeerConnection) conn.setRemoteDescription({ type: "answer", sdp: msg.sdp }).catch(() => {});
        return;
      }
      if (msg.cmd === "stream-stop") return void stopStream(msg.sid);
      if (msg.cmd === "exit-pip") return void document.exitPictureInPicture().catch(() => {});
      if (msg.cmd === "load-video") {
        // Next video without reloading the frame (a floating video survives).
        loadedId = msg.id;
        loadedMeta = msg.video || null;
        startAt = 0;
        holdPaused = false;
        callPlayer("loadVideoById", { videoId: msg.id, startSeconds: Math.floor(msg.start || 0) });
        return void push();
      }
      if (/^set-(rate|quality|captions)$/.test(msg.cmd)) return void setOption(msg).then(() => push());
    }
    switch (msg.cmd) {
      case "toggle": holdPaused = false; if (v) { wantPlay = v.paused; v.paused ? v.play() : v.pause(); } break;
      case "play": holdPaused = false; wantPlay = true; v?.play().catch(() => {}); break;
      case "pause": wantPlay = false; v?.pause(); break;
      case "seek": if (v) v.currentTime = msg.time; break;
      case "skip": if (v) v.currentTime = Math.max(0, v.currentTime + msg.seconds); break;
      case "volume": if (role !== "popup") setVolume(msg.volume); break;
      case "jump": window.yttPlayback?.jump(); break;
      case "next": document.querySelector(".ytp-next-button")?.click(); break;
    }
    push();
  });

  // ─── Volume ───
  // Set and read through YouTube's player (0-100) so its loudness
  // normalisation stays in place: writing the element's volume directly
  // skipped it (louder than YouTube plays it), and reading it showed the
  // normalised level, lower than what was chosen. The chosen level comes
  // with every new frame (ytt_vol) so the next video plays at it too.
  let ytVolume = null;
  let ytMuted = null;
  async function setVolume(level) {
    const pct = Math.round(Math.min(1, Math.max(0, +level || 0)) * 100);
    ytVolume = pct;
    ytMuted = pct === 0;
    // Is YouTube's player there? (mute/unMute/setVolume return nothing even
    // when they work, so ask for something that has an answer.)
    const ready = typeof (await callPlayer("getVolume")) === "number";
    const v = getVideo();
    if (ready) {
      await callPlayer(pct === 0 ? "mute" : "unMute");
      if (pct > 0) await callPlayer("setVolume", pct);
      // The element follows the player; only its mute flag is ours to match.
      if (v) v.muted = pct === 0;
    } else if (v) {
      // No player to ask: the element is all there is. Never above its
      // current level, so YouTube's normalisation isn't undone (no boost).
      v.muted = pct === 0;
      if (pct / 100 < v.volume) v.volume = pct / 100;
    }
    push();
  }
  if (role !== "popup") {
    setInterval(async () => {
      const [vol, muted] = await Promise.all([callPlayer("getVolume"), callPlayer("isMuted")]);
      if (typeof vol === "number") ytVolume = vol;
      if (typeof muted === "boolean") ytMuted = muted;
    }, 1000);
    const wanted = params.get("ytt_vol");
    if (wanted !== null) {
      // Once the player exists; YouTube may apply its own remembered level
      // as the video starts, so set it again a moment later.
      let applied = 0;
      document.addEventListener("loadedmetadata", (e) => {
        if (e.target.tagName !== "VIDEO" || applied > 1) return;
        applied++;
        setVolume(+wanted / 100);
        setTimeout(() => setVolume(+wanted / 100), 1200);
      }, true);
    }
  }

  // Status heartbeat; also counts the time toward the tracker's history.
  setInterval(() => {
    const s = status(); // once per beat: the same status is sent and counted
    push(s);
    if (role !== "popup" && !s.paused && !s.adShowing && s.videoId) {
      chrome.runtime.sendMessage({
        action: "REPORT_WATCH_TIME",
        delta: 1,
        videoId: s.videoId,
        videoTitle: s.title,
        channelName: s.channel,
        currentPosition: s.currentTime,
        totalDuration: s.duration,
        isPlaying: true,
        music: !!window.yttPlayback?.isMusic(s.videoId),
      }).catch(() => {});
    }
  }, 1000);

  document.addEventListener("ended", (e) => {
    // An ad ending (or skipped to its end by the ad blocker) isn't the video.
    if (e.target.tagName !== "VIDEO" || adShowing()) return;
    port.postMessage({ type: "ended", videoId: status().videoId });
    // What plays next is the extension's choice (its queue and Autoplay
    // setting), not YouTube's own autoplay countdown in this frame.
    if (role !== "popup") {
      const cancel = () => document.querySelector(".ytp-autonav-endscreen-upnext-cancel-button")?.click();
      setTimeout(cancel, 300);
      setTimeout(cancel, 1500);
    }
  }, true);

  // Autoplay can be held back until something asks for it. A frame opened
  // paused stays paused until it's told to play (YouTube autoplays anyway).
  document.addEventListener("loadedmetadata", (e) => {
    if (e.target.tagName !== "VIDEO") return;
    // The picture frame is silent. YouTube may remember that mute for the
    // whole site, so the background player undoes it.
    e.target.muted = role === "popup" || (role !== "popup" && ytMuted === true);
    if (!holdPaused) e.target.play().catch(() => {});
  }, true);
  document.addEventListener("playing", (e) => {
    if (e.target.tagName !== "VIDEO" || !holdPaused || adShowing()) return;
    e.target.pause();
    holdPaused = false;
  }, true);
  // Seek as soon as the video can, not on the next heartbeat.
  document.addEventListener("loadeddata", () => push(), true); // status() seeks as it reads

  // ─── Lost connection ───
  // While the network is gone the video stalls (or YouTube shows its error
  // screen). When it's back, carry on from the same spot: play again, and
  // if that doesn't get it moving, load the video again at that time. Only
  // when it was meant to be playing: a pause from the user stays a pause.
  let wantPlay = !holdPaused;
  let hasPlayed = false;
  let lastT = -1;
  let stuckSince = 0;
  let lastFix = 0;
  const ytError = () => {
    const e = document.querySelector("#movie_player .ytp-error");
    return !!e && getComputedStyle(e).display !== "none";
  };
  document.addEventListener("playing", (e) => {
    if (e.target.tagName !== "VIDEO") return;
    hasPlayed = true;
    if (!holdPaused) wantPlay = true;
  }, true);
  // A pause while the video had data and the network was up is the user's
  // (e.g. from the floating video's own button, or closing it). Network stalls aren't.
  document.addEventListener("pause", (e) => {
    const v = e.target;
    if (v.tagName === "VIDEO" && !v.ended && navigator.onLine && v.readyState >= 3 && !v.error && !ytError() && !adShowing()) wantPlay = false;
  }, true);
  document.addEventListener("ended", (e) => e.target.tagName === "VIDEO" && (wantPlay = false), true);
  function reloadHere() {
    lastFix = Date.now();
    stuckSince = 0;
    const id = loadedId || params.get("v");
    if (id) callPlayer("loadVideoById", { videoId: id, startSeconds: Math.floor(contentTime || 0) });
  }
  function recover(force = false) {
    if (!wantPlay || holdPaused || !navigator.onLine || adShowing()) return void (stuckSince = 0);
    const v = getVideo();
    const broken = !v || !!v.error || ytError();
    if (!broken && v.paused && !v.ended) v.play().catch(() => {});
    const moving = v && !v.paused && v.currentTime !== lastT;
    lastT = v ? v.currentTime : -1;
    if (moving && !broken) return void (stuckSince = 0);
    const now = Date.now();
    stuckSince ||= now;
    // Stuck after it had been playing, or YouTube gave up with an error.
    const stuck = (hasPlayed || broken) && (broken || force || now - stuckSince > 8000);
    if (stuck && now - lastFix > 15000) reloadHere();
  }
  if (role !== "popup") {
    setInterval(recover, 2000);
    window.addEventListener("online", () => {
      lastFix = 0;
      setTimeout(recover, 1000);
      // Still not moving a few seconds later: load it again.
      setTimeout(() => recover(true), 5000);
    });
  }

  // ─── Floating video (picture-in-picture) ───
  // The background opens it on this frame's video (Chrome wants a click for
  // that, so it goes through chrome.debugger: see togglePip in player-bg.js).
  // Here: say when it opens and closes, and let its next / previous buttons
  // step through our queue (also Chrome's media controls).
  if (role === "bg") {
    document.addEventListener("enterpictureinpicture", () => push(), true);
    document.addEventListener("leavepictureinpicture", () => push(), true);
    const media = () => {
      try {
        navigator.mediaSession.setActionHandler("nexttrack", () => chrome.runtime.sendMessage({ action: "PLAYER_NEXT" }).catch(() => {}));
        navigator.mediaSession.setActionHandler("previoustrack", () => chrome.runtime.sendMessage({ action: "PLAYER_PREV" }).catch(() => {}));
      } catch {}
    };
    document.addEventListener("playing", (e) => e.target.tagName === "VIDEO" && setTimeout(media, 500), true);
  }
})();
