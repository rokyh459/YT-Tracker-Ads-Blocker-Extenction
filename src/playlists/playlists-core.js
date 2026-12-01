// === Playlists: the data and its rules ===
// Pure functions over the stored shape, so they can be tested without Chrome.
// The background (playlists-bg.js) is the only writer; everything else asks it.
//
// Stored under chrome.storage.local "ytt_playlists":
//   { order: [id], lists: { [id]: { id, name, created, updated,
//       source: { type: "youtube", listId } | null,
//       videos: [{ id, title, channel, length, added }] } } }
// A video is in a playlist at most once.

const plCore = (() => {
  const emptyDb = () => ({ order: [], lists: {} });

  const cleanName = (name, fallback = "Untitled playlist") => String(name || "").trim().slice(0, 150) || fallback;

  function cleanVideo(v, now = Date.now()) {
    if (!v || typeof v.id !== "string" || !/^[\w-]{6,20}$/.test(v.id)) return null;
    return {
      id: v.id,
      title: String(v.title || "").trim(),
      channel: String(v.channel || v.channelName || "").trim(),
      length: String(v.length || ""),
      added: v.added || now,
    };
  }

  function newId(db) {
    let id;
    do id = "pl_" + Math.random().toString(36).slice(2, 10);
    while (db.lists[id]);
    return id;
  }

  function get(db, id) {
    const pl = db.lists[id];
    if (!pl) throw new Error("Playlist not found");
    return pl;
  }

  // Add videos that aren't in the playlist yet; returns how many went in.
  function addVideos(db, id, videos, now = Date.now()) {
    const pl = get(db, id);
    const have = new Set(pl.videos.map((v) => v.id));
    let added = 0;
    for (const raw of videos || []) {
      const v = cleanVideo(raw, now);
      if (!v || have.has(v.id)) continue;
      have.add(v.id);
      pl.videos.push(v);
      added++;
    }
    if (added) pl.updated = now;
    return { added, skipped: (videos || []).length - added };
  }

  function create(db, name, videos = [], source = null, now = Date.now()) {
    const id = newId(db);
    db.lists[id] = { id, name: cleanName(name), created: now, updated: now, source, videos: [] };
    db.order.unshift(id);
    addVideos(db, id, videos, now);
    return id;
  }

  function rename(db, id, name, now = Date.now()) {
    const pl = get(db, id);
    pl.name = cleanName(name, pl.name);
    pl.updated = now;
  }

  function remove(db, ids) {
    for (const id of ids) delete db.lists[id];
    db.order = db.order.filter((id) => db.lists[id]);
  }

  function removeVideos(db, id, videoIds, now = Date.now()) {
    const pl = get(db, id);
    const drop = new Set(videoIds);
    const before = pl.videos.length;
    pl.videos = pl.videos.filter((v) => !drop.has(v.id));
    if (pl.videos.length !== before) pl.updated = now;
    return before - pl.videos.length;
  }

  // A new playlist with every video of `ids`, in that order, once each.
  function merge(db, ids, name, deleteOriginals = false, now = Date.now()) {
    const lists = ids.map((id) => get(db, id));
    if (lists.length < 2) throw new Error("Pick at least two playlists");
    const id = create(db, name || lists.map((p) => p.name).join(" + "), [], null, now);
    for (const pl of lists) addVideos(db, id, pl.videos, now);
    if (deleteOriginals) remove(db, ids);
    // Put the result where the first original was.
    db.order = db.order.filter((x) => x !== id);
    const at = Math.max(0, db.order.indexOf(ids[0]));
    db.order.splice(deleteOriginals ? 0 : at, 0, id);
    return id;
  }

  // A YouTube playlist: update the copy saved from it before, or make one.
  function importYouTube(db, listId, title, videos, now = Date.now()) {
    const existing = db.order.find((id) => db.lists[id].source?.listId === listId);
    if (existing) {
      const { added } = addVideos(db, existing, videos, now);
      return { id: existing, added, updated: true };
    }
    const id = create(db, title, videos, { type: "youtube", listId }, now);
    return { id, added: db.lists[id].videos.length, updated: false };
  }

  // Repair anything odd (an old or hand-edited backup).
  function normalize(db) {
    const out = emptyDb();
    if (!db || typeof db !== "object" || !db.lists) return out;
    const order = [...(Array.isArray(db.order) ? db.order : []), ...Object.keys(db.lists)];
    for (const id of order) {
      const pl = db.lists[id];
      if (!pl || out.lists[id]) continue;
      out.order.push(id);
      out.lists[id] = { ...pl, id, name: cleanName(pl.name), source: pl.source || null, videos: [] };
      addVideos(out, id, pl.videos || [], pl.updated || Date.now());
      out.lists[id].updated = pl.updated || Date.now();
    }
    return out;
  }

  return { emptyDb, cleanVideo, create, rename, remove, addVideos, removeVideos, merge, importYouTube, normalize };
})();

if (typeof module !== "undefined") module.exports = plCore;
