// YouTube recommendations replace stale Up Next history and advance automatically.
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

const videos = [
  { id: "current-video", title: "Current video" },
  { id: "related-video-1", title: "Related video 1" },
  { id: "related-video-2", title: "Related video 2" },
];
let playerState = {
  queue: [{ id: "previously-watched", title: "Previously watched" }],
  index: 0,
  lastTime: 0,
};
let onConnect;
let onPortMessage;
let requestedUrl;
const sentCommands = [];

const chrome = {
  storage: {
    session: {
      get: async (key) => ({ [key]: playerState }),
      set: async (value) => { playerState = value.ytt_player_state; },
    },
  },
  offscreen: { hasDocument: async () => true },
  runtime: {
    onConnect: { addListener: (listener) => { onConnect = listener; } },
    sendMessage: async () => {},
  },
  commands: { onCommand: { addListener: () => {} } },
  declarativeNetRequest: { updateSessionRules: async () => {} },
};
const ytData = {
  fetchPage: async (url) => {
    requestedUrl = url;
    return { data: { recommendations: videos } };
  },
  collectRelatedVideos: (data, currentVideoId) =>
    data.recommendations.filter((video) => video.id !== currentVideoId),
};

const context = vm.createContext({ chrome, ytData, console, Math, Set, URLSearchParams });
vm.runInContext(fs.readFileSync("src/remote-player/player-bg.js", "utf8"), context);

async function waitFor(test) {
  for (let i = 0; i < 50; i++) {
    if (test()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.fail("Timed out waiting for player state");
}

(async () => {
  await context.handlePlayerMessage({
    action: "PLAYER_PLAY",
    video: videos[0],
    startAt: 0,
  });
  await waitFor(() => playerState.queue.length === 3);
  assert.strictEqual(playerState.queue.some((video) => video.id === "previously-watched"), false);
  assert.strictEqual(requestedUrl, "https://www.youtube.com/watch?v=current-video");
  assert.deepStrictEqual(Array.from(playerState.queue, (video) => video.id), [
    "current-video",
    "related-video-1",
    "related-video-2",
  ]);

  onConnect({
    name: "player-frame:bg",
    postMessage: (command) => sentCommands.push(command),
    onMessage: { addListener: (listener) => { onPortMessage = listener; } },
    onDisconnect: { addListener: () => {} },
  });
  onPortMessage({ type: "ended", videoId: "current-video" });
  onPortMessage({ type: "ended", videoId: "current-video" });
  await waitFor(() => playerState.index === 1);
  assert.strictEqual(playerState.queue[playerState.index].id, "related-video-1");

  playerState.index = 0;
  onPortMessage({ type: "ended", videoId: "unrelated-video" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(playerState.index, 0);

  playerState = {
    queue: [{ id: "playlist-video", title: "Playlist video" }],
    index: 0,
    lastTime: 0,
    source: { type: "playlist", id: "playlist-id" },
  };
  onPortMessage({ type: "ended" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(playerState.index, 0);
  assert.strictEqual(sentCommands.length, 0);

  playerState = {
    queue: [
      { id: "legacy-history", title: "Previously watched" },
      videos[0],
    ],
    index: 1,
    lastTime: 0,
  };
  await context.handlePlayerMessage({ action: "PLAYER_STATUS" });
  assert.deepStrictEqual(Array.from(playerState.queue, (video) => video.id), ["current-video"]);
  await waitFor(() => playerState.queue.length === 3);
  assert.strictEqual(playerState.queue.some((video) => video.id === "legacy-history"), false);

  console.log("player related videos: all tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
