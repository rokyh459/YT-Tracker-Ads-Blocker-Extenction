// Offscreen document: hosts the YouTube watch page that plays background audio.
// The background tells it which URL to load; everything else goes through the
// frame's own content script (player-frame.js).
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== "offscreen") return;
  if (msg.type === "load") document.getElementById("yt").src = msg.url;
  sendResponse({ ok: true });
});

// The network came back. If the frame never got to load YouTube (it was
// opened while offline), load it again; the background says whether it
// did connect (then the frame carries on by itself, see player-frame.js).
window.addEventListener("online", () =>
  setTimeout(async () => {
    const frame = document.getElementById("yt");
    if (!frame.src || frame.src === "about:blank") return;
    const r = await chrome.runtime.sendMessage({ action: "PLAYER_NET_BACK" }).catch(() => null);
    if (r?.reload) frame.src = frame.src;
  }, 1000),
);
