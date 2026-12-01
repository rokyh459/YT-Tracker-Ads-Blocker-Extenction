// === GitHub Sync: the merge rules ===
// Pure functions (no Chrome APIs) so they can be tested in node:
//   node tests/test_github_sync.js
//
// The repo holds one file:
//   { format: 1,
//     devices: { [deviceId]: { name, updatedAt, history } },  each device writes only its own
//     shared:  { settings: { [storageKey]: value }, playlists },
//     deleted: { videos: { [uid]: ts }, clearedAt } }
//
// Watch time is additive, so every device uploads only the time it recorded
// itself and the history shown on a device is the sum of all of them. Locally,
// ytt_history keeps that sum (so nothing that reads history changes) and
// ytt_sync_remote keeps exactly what was added from the other devices; this
// device's own share is the difference.

const syncMerge = (() => {
  const EPS = 1e-6;
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  const num = (x) => (typeof x === "number" && isFinite(x) ? x : 0);
  const zero = (x) => (Math.abs(x) < EPS ? 0 : x);

  // JSON with sorted keys, for "did this change?" checks across devices.
  function stable(v) {
    if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
    if (v && typeof v === "object")
      return `{${Object.keys(v)
        .filter((k) => v[k] !== undefined)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
        .join(",")}}`;
    return JSON.stringify(v === undefined ? null : v);
  }

  const emptyDay = (d = {}) => ({ watchTime: 0, activeTime: 0, videos: [], ...(d.sessionStart ? { sessionStart: d.sessionStart } : {}) });
  const isPlaceholder = (s) => !s || /^Loading (Video|Channel)\.\.\.$/.test(s);

  // a + b. Entries already in `a` keep their details (title, position,
  // playing state); `b` fills what `a` lacks. Returns a new object.
  function addHistory(a, b) {
    const out = clone(a) || {};
    for (const [day, bd] of Object.entries(b || {})) {
      if (!bd) continue;
      const od = out[day] || (out[day] = emptyDay(bd));
      od.videos = od.videos || [];
      od.watchTime = num(od.watchTime) + num(bd.watchTime);
      od.activeTime = num(od.activeTime) + num(bd.activeTime);
      // sessionStart stays this side's (so adding then subtracting is exact).
      for (const bv of bd.videos || []) {
        if (!bv?.uid) continue;
        const ov = od.videos.find((v) => v.uid === bv.uid);
        if (!ov) {
          od.videos.push({ ...clone(bv), isPlaying: false });
          continue;
        }
        ov.watchedDuration = num(ov.watchedDuration) + num(bv.watchedDuration);
        if (isPlaceholder(ov.title) && !isPlaceholder(bv.title)) ov.title = bv.title;
        if (isPlaceholder(ov.channelName) && !isPlaceholder(bv.channelName)) ov.channelName = bv.channelName;
        for (const k of ["thumbnail", "channelThumb", "totalDuration"]) if (!ov[k] && bv[k]) ov[k] = bv[k];
      }
    }
    return out;
  }

  // a − b, the inverse of addHistory. Videos and days that drop to nothing
  // are removed. Returns a new object.
  function subtractHistory(a, b) {
    const out = clone(a) || {};
    for (const [day, bd] of Object.entries(b || {})) {
      const od = out[day];
      if (!od || !bd) continue;
      od.watchTime = Math.max(0, zero(num(od.watchTime) - num(bd.watchTime)));
      od.activeTime = Math.max(0, zero(num(od.activeTime) - num(bd.activeTime)));
      for (const bv of bd.videos || []) {
        const i = (od.videos || []).findIndex((v) => v.uid === bv?.uid);
        if (i === -1) continue;
        const left = zero(num(od.videos[i].watchedDuration) - num(bv.watchedDuration));
        if (left <= 0) od.videos.splice(i, 1);
        else od.videos[i].watchedDuration = left;
      }
      if (!od.videos?.length && !od.watchTime && !od.activeTime) delete out[day];
    }
    return out;
  }

  const sumHistories = (list) => list.reduce((acc, h) => addHistory(acc, h), {});

  // Deletions made on any device: videos by uid, and "Clear history" (drops
  // everything recorded before clearedAt). Mutates and returns `history`.
  function applyTombstones(history, deleted, dayKeyOf) {
    if (!history || !deleted) return history;
    const gone = deleted.videos || {};
    const clearedAt = num(deleted.clearedAt);
    const clearDay = clearedAt ? dayKeyOf(new Date(clearedAt)) : null;
    for (const day of Object.keys(history)) {
      const d = history[day];
      if (clearDay && day < clearDay) {
        delete history[day];
        continue;
      }
      const keep = [];
      for (const v of d.videos || []) {
        const cleared = clearDay && day === clearDay && num(v.lastUpdated) <= clearedAt;
        // Watched again after it was deleted: a fresh entry, keep it.
        const deletedHere = gone[v.uid] && num(v.lastUpdated) <= gone[v.uid];
        if (deletedHere || cleared) d.watchTime = Math.max(0, zero(num(d.watchTime) - num(v.watchedDuration)));
        else keep.push(v);
      }
      d.videos = keep;
      if (clearDay && day === clearDay && num(d.sessionStart) <= clearedAt && !keep.length) {
        d.watchTime = 0;
        d.activeTime = 0;
      }
    }
    return history;
  }

  function mergeDeleted(a, b, now = Date.now(), keepMs = 400 * 864e5) {
    const videos = { ...(a?.videos || {}) };
    for (const [uid, ts] of Object.entries(b?.videos || {})) videos[uid] = Math.max(num(videos[uid]), num(ts));
    // A video tombstone only matters while some device could still hold it.
    for (const [uid, ts] of Object.entries(videos)) if (now - ts > keepMs) delete videos[uid];
    return { videos, clearedAt: Math.max(num(a?.clearedAt), num(b?.clearedAt)) };
  }

  // Three-way merge per settings key against what both sides had at the last
  // sync: a key changed on only one side takes that side; changed on both,
  // this device wins. Returns { result, applyLocally: {key: value} }.
  function mergeSettings(local, remote, base) {
    const result = {};
    const applyLocally = {};
    const keys = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
    for (const k of keys) {
      const l = local?.[k];
      const r = remote?.[k];
      const b = base?.[k];
      const lChanged = stable(l) !== stable(b);
      const rChanged = stable(r) !== stable(b);
      if (rChanged && !lChanged && r !== undefined) {
        result[k] = r;
        if (stable(r) !== stable(l)) applyLocally[k] = r;
      } else if (l !== undefined) result[k] = l;
      else if (r !== undefined) result[k] = r;
    }
    return { result, applyLocally };
  }

  // Playlists merge per list: on both sides the newer `updated` wins; a list
  // on one side only is new there, unless it was known at the last sync, in
  // which case the other side deleted it.
  function mergePlaylists(local, remote, knownIds) {
    const L = local?.lists || {};
    const R = remote?.lists || {};
    const known = new Set(knownIds || []);
    const lists = {};
    for (const id of new Set([...Object.keys(L), ...Object.keys(R)])) {
      const l = L[id];
      const r = R[id];
      if (l && r) lists[id] = num(r.updated) > num(l.updated) ? clone(r) : clone(l);
      else if (l && !known.has(id)) lists[id] = clone(l);
      else if (r && !known.has(id)) lists[id] = clone(r);
    }
    const order = [...(local?.order || []), ...(remote?.order || [])].filter((id, i, a) => lists[id] && a.indexOf(id) === i);
    return { order, lists };
  }

  function emptyFile() {
    return { format: 1, devices: {}, shared: { settings: {}, playlists: null }, deleted: { videos: {}, clearedAt: 0 } };
  }

  function parseFile(text) {
    if (!text || !text.trim()) return emptyFile();
    const f = JSON.parse(text);
    if (!f || typeof f !== "object" || f.format !== 1) throw new Error("The sync file in the repo isn't one this extension made");
    const e = emptyFile();
    return { ...e, ...f, shared: { ...e.shared, ...(f.shared || {}) }, deleted: { ...e.deleted, ...(f.deleted || {}) }, devices: f.devices || {} };
  }

  return {
    stable,
    clone,
    addHistory,
    subtractHistory,
    sumHistories,
    applyTombstones,
    mergeDeleted,
    mergeSettings,
    mergePlaylists,
    emptyFile,
    parseFile,
  };
})();

if (typeof module !== "undefined") module.exports = syncMerge;
