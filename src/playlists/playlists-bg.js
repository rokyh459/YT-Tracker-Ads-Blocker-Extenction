// === Playlists (background): the one writer ===
// YouTube tabs, the side sheet and the popup all send PLAYLIST_* messages
// here; changes run one at a time so two tabs can't overwrite each other.
// Pages see the result through chrome.storage.onChanged.

const PLAYLISTS_KEY = "ytt_playlists";
let playlistWrites = Promise.resolve();

async function loadPlaylists() {
  const data = await chrome.storage.local.get(PLAYLISTS_KEY);
  return data[PLAYLISTS_KEY] || plCore.emptyDb();
}

// Run `fn(db)` and save, after any change already in flight.
function changePlaylists(fn) {
  const run = playlistWrites.then(async () => {
    const db = await loadPlaylists();
    const result = await fn(db);
    await chrome.storage.local.set({ [PLAYLISTS_KEY]: db });
    return result;
  });
  playlistWrites = run.catch(() => {});
  return run;
}

// Buttons on YouTube can't always read a title or channel from the page
// (its markup changes); ask oEmbed for whatever is missing.
async function fillVideoInfo(videos) {
  return Promise.all(
    (videos || []).map(async (v) => {
      if (!v || (v.title && v.channel)) return v;
      try {
        const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + v.id)}`);
        const j = await r.json();
        return { ...v, title: v.title || j.title || "", channel: v.channel || j.author_name || "" };
      } catch {
        return v;
      }
    }),
  );
}

async function handlePlaylistMessage(request) {
  try {
    switch (request.action) {
      case "PLAYLIST_LIST":
        return { success: true, db: await loadPlaylists() };
      case "PLAYLIST_CREATE": {
        const videos = await fillVideoInfo(request.videos);
        const id = await changePlaylists((db) => plCore.create(db, request.name, videos));
        return { success: true, id };
      }
      case "PLAYLIST_RENAME":
        await changePlaylists((db) => plCore.rename(db, request.id, request.name));
        return { success: true };
      case "PLAYLIST_DELETE":
        await changePlaylists((db) => plCore.remove(db, request.ids || [request.id]));
        return { success: true };
      case "PLAYLIST_ADD": {
        const videos = await fillVideoInfo(request.videos);
        const r = await changePlaylists((db) => plCore.addVideos(db, request.id, videos));
        return { success: true, ...r };
      }
      case "PLAYLIST_REMOVE": {
        const removed = await changePlaylists((db) => plCore.removeVideos(db, request.id, request.videoIds || []));
        return { success: true, removed };
      }
      case "PLAYLIST_MERGE": {
        const id = await changePlaylists((db) => plCore.merge(db, request.ids, request.name, !!request.deleteOriginals));
        return { success: true, id };
      }
      case "PLAYLIST_IMPORT_YT": {
        const listId = ytData.playlistIdFrom(request.listId || request.url);
        if (!listId) throw new Error("That isn't a YouTube playlist link");
        const { title, videos } = await ytData.fetchPlaylist(listId);
        const r = await changePlaylists((db) => plCore.importYouTube(db, listId, title, videos));
        return { success: true, title, total: videos.length, ...r };
      }
      default:
        return { success: false, error: "Unknown playlist action" };
    }
  } catch (e) {
    return { success: false, error: e.message || String(e) };
  }
}

// Backups carry the playlists; a backup made before they existed leaves the
// current ones alone.
async function playlistsForBackup() {
  return loadPlaylists();
}
async function restorePlaylistsFromBackup(data) {
  if (!data?.playlists) return;
  await changePlaylists((db) => {
    const fresh = plCore.normalize(data.playlists);
    db.order = fresh.order;
    db.lists = fresh.lists;
  });
}

// ─── Right-click menu on YouTube ───
// "Save to playlist ▸" with each playlist (one click adds the video you
// right-clicked), "New playlist…" and "Choose playlists…" (the picker).
// The page (playlists/page-buttons.js) works out which video was clicked.
const MENU_ROOT = "ytt-pl";
const MENU_MAX_LISTS = 15;
const MENU_PAGES = ["*://www.youtube.com/*", "*://m.youtube.com/*"];
let menuTimer = null;

async function buildPlaylistMenu() {
  if (!chrome.contextMenus) return;
  const db = await loadPlaylists();
  await chrome.contextMenus.removeAll();
  const base = { contexts: ["link", "image", "video", "page"], documentUrlPatterns: MENU_PAGES };
  const add = (props) => chrome.contextMenus.create({ ...base, ...props }, () => void chrome.runtime.lastError);
  add({ id: MENU_ROOT, title: "Save to playlist" });
  for (const id of db.order.slice(0, MENU_MAX_LISTS)) {
    add({ id: `${MENU_ROOT}:${id}`, parentId: MENU_ROOT, title: db.lists[id].name.replace(/&/g, "&&") });
  }
  if (db.order.length) add({ id: `${MENU_ROOT}:sep`, parentId: MENU_ROOT, type: "separator" });
  add({ id: `${MENU_ROOT}:new`, parentId: MENU_ROOT, title: "New playlist…" });
  add({ id: `${MENU_ROOT}:pick`, parentId: MENU_ROOT, title: db.order.length > MENU_MAX_LISTS ? "All playlists…" : "Choose playlists…" });
}
const rebuildPlaylistMenu = () => {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(() => buildPlaylistMenu().catch(() => {}), 300);
};
chrome.runtime.onInstalled.addListener(rebuildPlaylistMenu);
chrome.runtime.onStartup.addListener(rebuildPlaylistMenu);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[PLAYLISTS_KEY]) rebuildPlaylistMenu();
});

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  if (!id.startsWith(MENU_ROOT + ":") || !tab?.id) return;
  const what = id.slice(MENU_ROOT.length + 1);
  const ask = (msg) => chrome.tabs.sendMessage(tab.id, msg, { frameId: info.frameId || 0 }).catch(() => null);
  // Which video: the page knows what was right-clicked.
  const video = await ask({ action: "YTT_CONTEXT_VIDEO", linkUrl: info.linkUrl || "", pageUrl: info.pageUrl || "" });
  if (!video?.id) return ask({ action: "YTT_PL_TOAST", eyebrow: "No video here", message: "Right-click a video or its thumbnail" });
  if (what === "pick" || what === "new") return ask({ action: "YTT_OPEN_PICKER", video, focusNew: what === "new" });
  const [filled] = await fillVideoInfo([video]);
  const r = await changePlaylists((db) => ({ ...plCore.addVideos(db, what, [filled]), name: db.lists[what]?.name })).catch(() => null);
  if (!r) return ask({ action: "YTT_PL_TOAST", eyebrow: "Couldn't save", message: "That playlist no longer exists" });
  ask({
    action: "YTT_PL_TOAST",
    eyebrow: r.added ? "Saved to" : "Already in",
    message: r.name || "playlist",
  });
});
