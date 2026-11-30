// Offscreen document: hosts the YouTube watch page that plays background audio.
// The background tells it which URL to load; everything else goes through the
// frame's own content script (player-frame.js).
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== "offscreen") return;
  if (msg.type === "load") document.getElementById("yt").src = msg.url;
  sendResponse({ ok: true });
});
