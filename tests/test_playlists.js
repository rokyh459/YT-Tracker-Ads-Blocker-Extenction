// Playlist rules: node tests/test_playlists.js
const assert = require("assert");
const pl = require("../src/playlists/playlists-core.js");

const v = (id, title = id) => ({ id: id.padEnd(11, "x"), title });
let db = pl.emptyDb();

// Create with videos; duplicates in the input go in once.
const a = pl.create(db, "  Focus  ", [v("a"), v("b"), v("a")], null, 1);
assert.strictEqual(db.lists[a].name, "Focus");
assert.deepStrictEqual(db.lists[a].videos.map((x) => x.id[0]), ["a", "b"]);
assert.deepStrictEqual(db.order, [a]);

// Adding a video already there is skipped.
assert.deepStrictEqual(pl.addVideos(db, a, [v("b"), v("c")]), { added: 1, skipped: 1 });
assert.strictEqual(db.lists[a].videos.length, 3);

// Bad ids are ignored.
assert.deepStrictEqual(pl.addVideos(db, a, [{ id: "<script>" }, null]), { added: 0, skipped: 2 });

// Rename: blank keeps the old name.
pl.rename(db, a, "   ");
assert.strictEqual(db.lists[a].name, "Focus");
pl.rename(db, a, "Deep work");
assert.strictEqual(db.lists[a].name, "Deep work");

// Remove one or many videos.
assert.strictEqual(pl.removeVideos(db, a, [v("a").id, v("c").id]), 2);
assert.deepStrictEqual(db.lists[a].videos.map((x) => x.id[0]), ["b"]);

// Merge keeps order, drops duplicates, and can keep or delete originals.
const b = pl.create(db, "Music", [v("b"), v("d")]);
const c = pl.create(db, "Talks", [v("e"), v("d")]);
const m = pl.merge(db, [b, a, c], "", false);
// Music (b, d) + Deep work (b) + Talks (e, d)
assert.deepStrictEqual(db.lists[m].videos.map((x) => x.id[0]), ["b", "d", "e"]);
assert.strictEqual(db.lists[m].name, "Music + Deep work + Talks");
assert.ok(db.lists[a] && db.lists[b] && db.lists[c]);
assert.strictEqual(db.order.indexOf(m), db.order.indexOf(b) - 1);
const m2 = pl.merge(db, [a, c], "Both", true);
assert.ok(!db.lists[a] && !db.lists[c]);
assert.strictEqual(db.order[0], m2);
assert.throws(() => pl.merge(db, [b], "x"), /at least two/);

// Delete.
pl.remove(db, [m2]);
assert.ok(!db.lists[m2] && !db.order.includes(m2));

// YouTube import: the second save of the same list updates it.
const first = pl.importYouTube(db, "PL123", "Lofi", [v("f"), v("g")]);
assert.strictEqual(first.updated, false);
assert.strictEqual(first.added, 2);
const again = pl.importYouTube(db, "PL123", "Lofi", [v("g"), v("h")]);
assert.deepStrictEqual([again.id, again.updated, again.added], [first.id, true, 1]);

// normalize() repairs a messy backup: missing order entries, duplicates.
const fixed = pl.normalize({ order: ["x"], lists: { x: { name: "", videos: [v("a"), v("a")] }, y: { name: "Y", videos: [] } } });
assert.deepStrictEqual(fixed.order, ["x", "y"]);
assert.strictEqual(fixed.lists.x.videos.length, 1);
assert.strictEqual(fixed.lists.x.name, "Untitled playlist");
assert.deepStrictEqual(pl.normalize(null), pl.emptyDb());

console.log("playlists: all tests passed");
