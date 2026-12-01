// === Remote Player (background) ===
// The player always lives here, in an offscreen document, so opening and
// closing the popup never interrupts it. The popup's Player view shows a
// muted copy of the same video kept in step with this one: the picture.
// Both frames load the real YouTube watch page; player-frame.js inside them
// reports here.

const PLAYER_STATE_KEY = "ytt_player_state"; // { queue: [video], index, lastTime, source }
// source: { type: "playlist", id, name } when the queue came from a playlist.
const OFFSCREEN_URL = "offscreen/player.html";

let bgPort = null;          // port from the offscreen frame's content script
let bgStatus = null;        // its latest status
let bgStatusAt = 0;         // when it arrived
let bgLoading = false;      // an offscreen load is in flight
let popupPage = null;       // port from the popup page: set while it's open
let popupFrame = null;      // port from the popup's picture frame
let mirrorId = null;        // video the picture frame was last told to load
let streamSid = null;       // the picture stream being set up for the open popup
let playingVideo = null;    // { id, title, channel } of what the background plays

// Ask the background frame to stream its picture to the open popup.
function requestStream() {
  if (!popupPage || !bgPort) return;
  streamSid = Math.random().toString(36).slice(2);
  bgPort.postMessage({ cmd: "stream-start", sid: streamSid });
}

async function getPlayerState() {
  const data = await chrome.storage.session.get(PLAYER_STATE_KEY);
  return data[PLAYER_STATE_KEY] || { queue: [], index: -1, lastTime: 0 };
}
async function setPlayerState(state) {
  await chrome.storage.session.set({ [PLAYER_STATE_KEY]: state });
}

let creatingOffscreen = null;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: ["AUDIO_PLAYBACK", "IFRAME_SCRIPTING"],
        justification: "Plays YouTube audio in the background",
      })
      .finally(() => { creatingOffscreen = null; });
  }
  await creatingOffscreen;
}

// Watch-page URL for a player frame. The frame seeks to ytt_start itself
// (YouTube's &t= isn't reliable) and stays paused with ytt_paused.
function frameUrl(role, id, startAt = 0, paused = false) {
  let url = `https://www.youtube.com/watch?v=${id}&ytt_frame=${role}`;
  if (startAt > 2) url += `&ytt_start=${Math.floor(startAt)}`;
  if (paused) url += "&ytt_paused=1";
  return url;
}

async function bgOpen(video, startAt = 0) {
  playingVideo = video;
  // Same video already loaded: just seek, no reload.
  if (bgPort && bgStatus?.videoId === video.id) {
    bgPort.postMessage({ cmd: "seek", time: startAt });
    bgPort.postMessage({ cmd: "play" });
    return;
  }
  bgLoading = true;
  bgStatus = null;
  await ensureOffscreen();
  await chrome.runtime.sendMessage({ target: "offscreen", type: "load", url: frameUrl("bg", video.id, startAt) }).catch(() => {});
}

// Play a video; the popup's picture follows.
async function playerOpen(video, startAt = 0) {
  await bgOpen(video, startAt);
  showInPopup(video, startAt, false, false);
}

async function playerPlay(video, startAt = 0) {
  const state = await getPlayerState();
  const existing = state.queue.findIndex((v) => v.id === video.id);
  if (existing >= 0) {
    state.index = existing;
  } else {
    state.queue.splice(state.index + 1, 0, video);
    state.index += 1;
  }
  state.lastTime = startAt;
  await setPlayerState(state);
  return playerOpen(video, startAt);
}

async function playerStep(dir) {
  const state = await getPlayerState();
  const next = state.index + dir;
  if (next < 0 || next >= state.queue.length) {
    if (dir > 0) playerCommand({ cmd: "next" }); // let YouTube pick
    else playerCommand({ cmd: "seek", time: 0 });
    return;
  }
  state.index = next;
  state.lastTime = 0;
  await setPlayerState(state);
  return playerOpen(state.queue[next]);
}

async function playerCommand(command) {
  if (bgPort) {
    bgPort.postMessage(command);
    return;
  }
  // No frame (Chrome closes a silent offscreen document after a while):
  // resuming reloads the current video where it stopped.
  if (command.cmd === "play" || command.cmd === "toggle") {
    const state = await getPlayerState();
    const current = state.queue[state.index];
    if (current) await playerOpen(current, state.lastTime);
  }
}

async function playerStop() {
  bgPort = null;
  bgStatus = null;
  bgLoading = false;
  mirrorId = null;
  popupPage?.postMessage({ type: "stop" });
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
  await setPlayerState({ queue: [], index: -1, lastTime: 0 });
}

// Remember where the player is, to resume there later.
async function savePosition(status) {
  const state = await getPlayerState();
  if (state.queue[state.index]?.id !== status.videoId) return;
  if (Math.abs((state.lastTime || 0) - status.currentTime) > 2) {
    state.lastTime = status.currentTime;
    await setPlayerState(state);
  }
}
async function onEnded() {
  const state = await getPlayerState();
  if (state.index < state.queue.length - 1) playerStep(1);
}

// Keep the popup's muted picture in step with the player: same video, same
// play/pause, within a second.
function syncPicture(pic) {
  const bg = bgStatus;
  if (!popupFrame || !pic || !bg?.videoId || bg.adShowing || pic.adShowing) return;
  if (pic.videoId !== bg.videoId) {
    if (mirrorId !== bg.videoId) showInPopup({ id: bg.videoId, title: bg.title, channel: bg.channel }, bg.currentTime, bg.paused, true);
    return;
  }
  if (pic.paused !== bg.paused) popupFrame.postMessage({ cmd: bg.paused ? "pause" : "play" });
  if (!pic.duration) return;
  const now = bg.paused ? bg.currentTime : bg.currentTime + (Date.now() - bgStatusAt) / 1000;
  if (Math.abs(pic.currentTime - now) > 1) popupFrame.postMessage({ cmd: "seek", time: now + (bg.paused ? 0 : 0.3) });
}
let pictureStatus = null;

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "player-frame:bg") {
    bgPort = port;
    bgLoading = false;
    port.onMessage.addListener((msg) => {
      if (msg.type === "status") {
        bgStatus = msg.status;
        bgStatusAt = Date.now();
        savePosition(msg.status);
        syncPicture(pictureStatus);
      } else if (msg.type === "ended") onEnded();
      else if (msg.type === "stream-offer" && msg.sid === streamSid) popupPage?.postMessage({ type: "stream-offer", sdp: msg.sdp, sid: msg.sid });
      else if (msg.type === "stream-error" && msg.sid === streamSid) popupPage?.postMessage({ type: "stream-failed" });
    });
    // A new video loads a new frame: stream that one.
    requestStream();
    port.onDisconnect.addListener(() => {
      if (bgPort === port) { bgPort = null; bgStatus = null; }
    });
  } else if (port.name === "player-frame:popup") {
    popupFrame = port;
    pictureStatus = null;
    port.onMessage.addListener((msg) => {
      if (msg.type !== "status") return;
      pictureStatus = msg.status;
      syncPicture(msg.status);
    });
    port.onDisconnect.addListener(() => { if (popupFrame === port) { popupFrame = null; pictureStatus = null; } });
  } else if (port.name === "popup-page") {
    popupPage = port;
    mirrorId = null;
    showCurrentInPopup()
      .then(requestStream)
      .catch((error) => console.error("Could not initialize popup player picture.", error));
    port.onMessage.addListener((msg) => {
      if (msg.type === "stream-answer" && msg.sid === streamSid) bgPort?.postMessage({ cmd: "stream-answer", sdp: msg.sdp, sid: msg.sid });
    });
    port.onDisconnect.addListener(() => {
      if (popupPage !== port) return;
      bgPort?.postMessage({ cmd: "stream-stop" });
      streamSid = null;
      popupPage = null;
      popupFrame = null;
      pictureStatus = null;
      mirrorId = null;
    });
  }
});

// Tell the popup which video to show (muted, at this spot). `sync` loads it
// quietly; otherwise the popup switches to its Player view.
function showInPopup(video, time, paused, sync) {
  if (!popupPage) return;
  mirrorId = video.id;
  popupPage.postMessage({ type: "load", sync, video, url: frameUrl("popup", video.id, time, paused) });
}
// Popup opened: show what's playing (or paused) in the background.
async function showCurrentInPopup() {
  const state = await getPlayerState();
  const current = state.queue[state.index];
  if (!current) return;
  const live = bgStatus?.videoId === current.id ? bgStatus : null;
  showInPopup(current, live ? live.currentTime : state.lastTime || 0, live ? live.paused : true, true);
}

async function handlePlayerMessage(request) {
  const state = await getPlayerState();
  switch (request.action) {
    case "PLAYER_PLAY":
      await playerPlay(request.video, request.startAt);
      return { success: true };
    case "PLAYER_ENQUEUE": {
      const current = state.queue[state.index];
      if (current && current.id === request.video.id) return { success: true, result: "playing" };
      // Already in the queue (played or upcoming): move it to the end.
      const i = state.queue.findIndex((v) => v.id === request.video.id);
      if (i >= 0) {
        state.queue.splice(i, 1);
        if (i < state.index) state.index -= 1;
      }
      state.queue.push(request.video);
      await setPlayerState(state);
      // Nothing playing yet: start with it.
      if (!current && !bgPort && !bgLoading) {
        await playerStep(1);
        return { success: true, result: "started" };
      }
      return { success: true, result: "queued" };
    }
    case "PLAYER_PLAY_LIST": {
      // A playlist replaces Up Next and starts at `index`.
      const videos = (request.videos || []).filter((v) => v?.id);
      if (!videos.length) return { success: false };
      const index = Math.min(Math.max(0, request.index || 0), videos.length - 1);
      const source = request.source?.id ? { type: "playlist", id: request.source.id, name: request.source.name || "" } : null;
      await setPlayerState({ queue: videos, index, lastTime: 0, source });
      await playerOpen(videos[index]);
      return { success: true };
    }
    case "PLAYER_REMOVE": {
      const i = state.queue.findIndex((v) => v.id === request.id);
      if (i >= 0) {
        state.queue.splice(i, 1);
        if (i < state.index) state.index -= 1;
        await setPlayerState(state);
      }
      return { success: true };
    }
    case "PLAYER_NEXT":
      await playerStep(1);
      return { success: true };
    case "PLAYER_PREV":
      await playerStep(-1);
      return { success: true };
    case "PLAYER_CMD":
      await playerCommand(request);
      return { success: true };
    case "PLAYER_REFRESH_PICTURE":
      await showCurrentInPopup();
      requestStream();
      return { success: true };
    case "PLAYER_STATUS": {
      const current = state.queue[state.index];
      const live = bgStatus;
      return {
        active: !!(current || bgPort || bgLoading),
        loading: !live,
        ...(live || { paused: true, currentTime: state.lastTime || 0, duration: 0, volume: 1 }),
        queue: state.queue,
        index: state.index,
        source: state.source || null,
      };
    }
    case "PLAYER_SHOW": {
      // Open what's playing in a normal tab, at the same spot.
      const current = state.queue[state.index];
      const live = bgStatus;
      const id = live?.videoId || current?.id;
      if (id) {
        const t = Math.floor(live?.currentTime || state.lastTime || 0);
        playerCommand({ cmd: "pause" });
        await chrome.tabs.create({ url: `https://www.youtube.com/watch?v=${id}&t=${t}s` });
      }
      return { success: true };
    }
    case "PLAYER_STOP":
      await playerStop();
      return { success: true };
    default:
      return { error: "Unknown player action" };
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "player-toggle") playerCommand({ cmd: "toggle" });
  else if (command === "player-next") playerStep(1);
  else if (command === "player-prev") playerStep(-1);
});

// YouTube refuses to be framed (X-Frame-Options / CSP frame-ancestors). Drop
// those headers, but only for frames this extension itself loads.
chrome.declarativeNetRequest?.updateSessionRules({
  removeRuleIds: [153, 154],
  addRules: [{
    id: 153,
    priority: 1,
    action: {
      type: "modifyHeaders",
      responseHeaders: [
        { header: "x-frame-options", operation: "remove" },
        { header: "content-security-policy", operation: "remove" },
      ],
    },
    condition: {
      urlFilter: "||youtube.com/",
      resourceTypes: ["sub_frame"],
      initiatorDomains: [chrome.runtime.id],
    },
  }, {
    // The popup's Browse feed pages through YouTube's own API (youtubei); it
    // only answers signed-in requests that come from youtube.com.
    id: 154,
    priority: 1,
    action: {
      type: "modifyHeaders",
      requestHeaders: [
        { header: "origin", operation: "set", value: "https://www.youtube.com" },
        { header: "referer", operation: "set", value: "https://www.youtube.com/" },
      ],
    },
    condition: {
      urlFilter: "||youtube.com/youtubei/",
      resourceTypes: ["xmlhttprequest"],
      initiatorDomains: [chrome.runtime.id],
    },
  }],
})?.catch((e) => console.warn("Player: frame rule failed:", e));
