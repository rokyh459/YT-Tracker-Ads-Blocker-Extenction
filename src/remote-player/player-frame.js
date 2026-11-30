// === Remote Player: script inside the extension's own YouTube frames ===
// Runs only when youtube.com is framed by this extension (the offscreen
// background player, or the popup's inline player). Reports status to the
// background over a port and executes playback commands from it.

(() => {
  const anc = location.ancestorOrigins;
  if (window.top === window || !anc || anc[0] !== `chrome-extension://${chrome.runtime.id}`) return;

  const role = new URLSearchParams(location.search).get("ytt_frame") || "bg";

  // Make the player fill the frame; hide the rest of the page.
  const style = document.createElement("style");
  style.textContent = `
    html, body { overflow: hidden !important; background: #000 !important; }
    #movie_player, #movie_player.ytp-fullscreen, ytd-player #container {
      position: fixed !important; inset: 0 !important;
      width: 100vw !important; height: 100vh !important; z-index: 2147483647 !important;
    }
    #movie_player video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; object-fit: contain; }
    #masthead-container, ytd-popup-container, tp-yt-iron-overlay-backdrop { display: none !important; }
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
    if (v && !ad) contentTime = v.currentTime;
    return {
      adShowing: ad,
      role,
      videoId: new URLSearchParams(location.search).get("v"),
      title:
        document.querySelector("ytd-watch-metadata h1")?.textContent?.trim() ||
        document.title.replace(/ - YouTube$/, ""),
      channel: document.querySelector("ytd-video-owner-renderer #channel-name a")?.textContent?.trim() || "",
      paused: v ? v.paused : true,
      currentTime: contentTime,
      duration: v && !ad && isFinite(v.duration) ? v.duration : 0,
      volume: v ? v.volume : 1,
      muted: v ? v.muted : false,
    };
  }

  const port = chrome.runtime.connect({ name: `player-frame:${role}` });
  const push = () => {
    try { port.postMessage({ type: "status", status: status() }); } catch {}
  };

  port.onMessage.addListener((msg) => {
    const v = getVideo();
    switch (msg.cmd) {
      case "toggle": if (v) v.paused ? v.play() : v.pause(); break;
      case "play": v?.play().catch(() => {}); break;
      case "pause": v?.pause(); break;
      case "seek": if (v) v.currentTime = msg.time; break;
      case "skip": if (v) v.currentTime = Math.max(0, v.currentTime + msg.seconds); break;
      case "volume": if (v) { v.volume = msg.volume; v.muted = msg.volume === 0; } break;
      case "next": document.querySelector(".ytp-next-button")?.click(); break;
    }
    push();
  });

  // Status heartbeat; also counts the time toward the tracker's history.
  setInterval(() => {
    push();
    const s = status();
    if (!s.paused && s.videoId) {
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

  // Autoplay can be held back until something asks for it.
  document.addEventListener("loadedmetadata", (e) => {
    if (e.target.tagName === "VIDEO") e.target.play().catch(() => {});
  }, true);
})();
