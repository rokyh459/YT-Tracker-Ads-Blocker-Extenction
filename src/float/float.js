// === Floating player window ===
// Opened by the popup's Floating player (Alt+F). It hosts the real player:
// the background hands playback over to the YouTube frame in this window
// (and stops its own), so nothing depends on the popup or a YouTube tab.
// Chrome only lets picture-in-picture start from a click in the frame that
// owns the video, so the "Float on top" button sits inside that frame
// (player-frame.js); once the video floats, this window tucks itself away.
// Closing the floating video closes the window, and the background player
// carries on from the same spot.

(() => {
  const $ = (id) => document.getElementById(id);
  const frame = $("yt");
  const YT = "https://www.youtube.com";
  const setState = (s) => (document.body.dataset.state = s);
  const thisWindow = () => new Promise((r) => chrome.windows.getCurrent((w) => r(w)));
  let videoId = null;

  function connect() {
    const port = chrome.runtime.connect({ name: "float-page" });
    port.onMessage.addListener((msg) => {
      if (msg.type === "load") {
        // A reconnect while the same video plays here mustn't reload it.
        if (msg.video?.id === videoId && frame.src) return;
        videoId = msg.video?.id || null;
        if (msg.video?.title) document.title = msg.video.title;
        setState("loading");
        frame.src = msg.url;
      } else if (msg.type === "hosting") {
        if (msg.video?.title) document.title = msg.video.title;
      } else if (msg.type === "stop") {
        window.close(); // nothing to play, or the player was stopped
      }
    });
    // The background restarts now and then; reconnect so it knows we're here.
    port.onDisconnect.addListener(() => setTimeout(connect, 500));
  }

  // From the player frame.
  window.addEventListener("message", async (e) => {
    if (e.origin !== YT || e.source !== frame.contentWindow) return;
    const what = e.data?.yttFloat;
    if (what === "ready") {
      if (document.body.dataset.state === "loading") setState("ready");
    } else if (what === "floating") {
      setState("floating");
      const w = await thisWindow();
      if (w) chrome.windows.update(w.id, { state: "minimized" }).catch(() => {});
    } else if (what === "left") {
      // From the floating video's "back to tab" button this window comes
      // back into view, so it stays; closed with ✕, it's still tucked away,
      // so it closes too (the background takes the sound back).
      setTimeout(async () => {
        const w = await thisWindow();
        if (!w || w.state === "minimized" || document.visibilityState === "hidden") window.close();
        else setState("ready");
      }, 300);
    } else if (what === "error") {
      $("error-text").textContent = e.data.message || "Chrome didn't allow it. Click the button on the video again.";
      setState("error");
    }
  });
  frame.addEventListener("load", () => setTimeout(() => document.body.dataset.state === "loading" && setState("ready"), 4000));

  $("back").addEventListener("click", () => frame.contentWindow?.postMessage({ yttFloat: "exit" }, YT));
  $("dismiss").addEventListener("click", () => setState("ready"));

  connect();
})();
