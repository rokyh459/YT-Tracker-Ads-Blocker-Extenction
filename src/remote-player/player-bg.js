// === Remote Player (background) ===
// Background audio plays in an offscreen document that frames the real YouTube
// watch page, so it keeps going with the popup closed and no tab open. The
// popup's inline player is the same kind of frame; when the popup closes
// mid-video, playback moves here from the same second.

const PLAYER_STATE_KEY = "ytt_player_state"; // { queue: [video], index, lastTime }
const OFFSCREEN_URL = "offscreen/player.html";

let bgPort = null;          // port from the offscreen frame's content script
let bgStatus = null;        // its latest status
let bgLoading = false;      // a load is in flight
let popupStatus = null;     // latest status of the popup's inline player
let pendingSeek = null;     // { id, time }: position to restore once the video loads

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

async function playerOpen(video, startAt = 0) {
  let url = `https://www.youtube.com/watch?v=${video.id}&ytt_frame=bg`;
  if (startAt > 0) url += `&t=${Math.floor(startAt)}s`;
  bgLoading = true;
  bgStatus = null;
  // The &t= parameter isn't reliable; seek explicitly once the video is up.
  pendingSeek = startAt > 2 ? { id: video.id, time: startAt } : null;
  await ensureOffscreen();
  await chrome.runtime.sendMessage({ target: "offscreen", type: "load", url }).catch(() => {});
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
  // Chrome closes a silent offscreen document after a while. Resuming then
  // reloads the current video where it stopped.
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
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
  await setPlayerState({ queue: [], index: -1, lastTime: 0 });
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "player-frame:bg") {
    bgPort = port;
    bgLoading = false;
    port.onMessage.addListener(async (msg) => {
      if (msg.type === "status") {
        bgStatus = msg.status;
        const st = msg.status;
        if (pendingSeek && st.videoId === pendingSeek.id && st.duration > 0 && !st.adShowing) {
          if (Math.abs(st.currentTime - pendingSeek.time) > 3) {
            port.postMessage({ cmd: "seek", time: pendingSeek.time });
            bgStatus = { ...st, currentTime: pendingSeek.time };
          }
          pendingSeek = null;
          return; // don't save the pre-seek position as lastTime
        }
        if (pendingSeek) return;
        if (!msg.status.paused && popupStatus && !popupStatus.paused) {
          // Only one thing plays at a time: the popup's player wins.
          port.postMessage({ cmd: "pause" });
        }
        const state = await getPlayerState();
        if (Math.abs((state.lastTime || 0) - msg.status.currentTime) > 2) {
          state.lastTime = msg.status.currentTime;
          await setPlayerState(state);
        }
      } else if (msg.type === "ended") {
        const state = await getPlayerState();
        if (state.index < state.queue.length - 1) playerStep(1);
      }
    });
    port.onDisconnect.addListener(() => {
      if (bgPort === port) { bgPort = null; bgStatus = null; }
    });
  } else if (port.name === "player-frame:popup") {
    port.onMessage.addListener((msg) => {
      if (msg.type !== "status") return;
      popupStatus = msg.status;
      if (!msg.status.paused && bgPort && bgStatus && !bgStatus.paused) bgPort.postMessage({ cmd: "pause" });
    });
    port.onDisconnect.addListener(() => {
      // Popup closed while its player was going: continue in the background.
      const s = popupStatus;
      popupStatus = null;
      if (s && !s.paused && s.videoId) {
        playerPlay({ id: s.videoId, title: s.title, channel: s.channel }, s.currentTime);
      }
    });
  }
});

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
      if (!bgPort && !bgLoading && !current) {
        await playerStep(1);
        return { success: true, result: "started" };
      }
      return { success: true, result: "queued" };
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
    case "PLAYER_STATUS": {
      const current = state.queue[state.index];
      return {
        active: !!(bgPort || bgLoading || current),
        loading: !bgStatus,
        ...(bgStatus || { paused: true, currentTime: state.lastTime || 0, duration: 0, volume: 1 }),
        queue: state.queue,
        index: state.index,
      };
    }
    case "PLAYER_HANDOFF": {
      // "Continue as audio" from the popup's inline player.
      const s = popupStatus;
      popupStatus = null;
      if (s && s.videoId) await playerPlay({ id: s.videoId, title: s.title, channel: s.channel }, s.currentTime);
      return { success: true };
    }
    case "PLAYER_EMBED_CLOSED":
      popupStatus = null; // closed on purpose: don't hand off
      return { success: true };
    case "PLAYER_SHOW": {
      // Open what's playing in a normal tab, at the same spot.
      const current = state.queue[state.index];
      const id = bgStatus?.videoId || current?.id;
      if (id) {
        const t = Math.floor(bgStatus?.currentTime || state.lastTime || 0);
        if (bgPort) bgPort.postMessage({ cmd: "pause" });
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
  removeRuleIds: [153],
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
  }],
})?.catch((e) => console.warn("Player: frame rule failed:", e));
