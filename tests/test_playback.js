// Playback decisions and the YouTube Music reader: node tests/test_playback.js
const assert = require("assert");
const p = require("../src/playback/playback-core.js");
const music = require("../src/shared/yt-music.js");

// ─── Resume ───
assert.equal(p.resumeAt(754.6, 3600), 754);
assert.equal(p.resumeAt(5, 3600), 0, "barely started");
assert.equal(p.resumeAt(3550, 3600), 0, "watched to the end");
assert.equal(p.resumeAt(3400, 3600), 3400);
assert.equal(p.resumeAt(100, 0), 0, "live: no length");
assert.equal(p.resumeAt(100, 200, true), 0, "songs start over");
assert.equal(p.resumeAt(1000, 7200, true), 1000, "long mixes don't");

const at = (id, currentPosition, totalDuration = 600) => ({ id, currentPosition, totalDuration });
const history = {
  "2026-12-01": { videos: [at("a", 300), at("b", 100)] },
  "2026-12-02": { videos: [at("a", 120)] },
  "2026-12-03": { videos: [at("a", 0), at("c", 598)] },
};
assert.equal(p.resumeFromHistory(history, "a"), 120, "latest real position; today's 0 is just an opened page");
assert.equal(p.resumeFromHistory(history, "b"), 100);
assert.equal(p.resumeFromHistory(history, "c"), 0);
assert.equal(p.resumeFromHistory(history, "x"), 0);
assert.equal(p.resumeFromHistory(undefined, "x"), 0);

// ─── Most replayed ───
const markers = Array.from({ length: 100 }, (_, i) => ({ start: i * 10, score: 0.1 }));
markers[0].score = 1; // everyone starts there
markers[30].score = 0.9;
markers[31].score = 0.6; // the same peak's slope
markers[70].score = 0.5;
assert.equal(p.jumpTarget(markers, 0), 300, "the top peak first");
assert.equal(p.jumpTarget(markers, 300), 700, "then the best one left");
assert.equal(p.jumpTarget(markers, 700), null);
assert.equal(p.jumpTarget([], 0), null);
assert.equal(p.jumpTarget(undefined, 0), null);

// ─── Quality and speed ───
const have = ["hd1080", "hd720", "medium", "tiny", "auto"];
assert.equal(p.pickQuality("hd720", have), "hd720");
assert.equal(p.pickQuality("large", have), "medium", "the next one down");
assert.equal(p.pickQuality("hd2160", have), "hd1080");
assert.equal(p.pickQuality("tiny", ["hd720", "auto"]), "hd720", "only higher ones");
assert.equal(p.pickQuality("auto", have), null);
assert.equal(p.pickQuality("hd720", null), null);
const s = { speed: 1.5, channelSpeed: true, channels: { UC1: { name: "One", rate: 2 } } };
assert.equal(p.speedFor(s, { channelId: "UC1" }), 2);
assert.equal(p.speedFor(s, { channelId: "UC2" }), 1.5);
assert.equal(p.speedFor(s, { channelId: "UC2", music: true }), 1);
assert.equal(p.speedFor(s, { channelId: "UC1", live: true }), 1);
assert.equal(p.speedFor({ ...s, channelSpeed: false }, { channelId: "UC1" }), 1.5);

// ─── YouTube Music ───
const runs = (...t) => ({ runs: t.map((x) => (typeof x === "string" ? { text: x } : x)) });
const artist = { text: "Daft Punk", navigationEndpoint: { browseEndpoint: { browseId: "UCx", browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: "MUSIC_PAGE_TYPE_ARTIST" } } } } };
const col = (text) => ({ musicResponsiveListItemFlexColumnRenderer: { text } });
const play = (ep) => ({ musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint: ep } } } });
const found = music.collectVideos([
  { musicResponsiveListItemRenderer: { playlistItemData: { videoId: "song1" }, flexColumns: [col(runs("Get Lucky")), col(runs("Song", " • ", artist, " • ", "6:10")), col(runs("1.2B plays"))] } },
  { musicResponsiveListItemRenderer: { overlay: play({ watchPlaylistEndpoint: { playlistId: "OLAK1" } }), navigationEndpoint: { browseEndpoint: { browseId: "MPREb_1" } }, flexColumns: [col(runs("Random Access Memories")), col(runs("Album", " • ", artist, " • ", "2013"))] } },
  { musicResponsiveListItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: "UCx" } }, overlay: play({ watchPlaylistEndpoint: { playlistId: "RDEM1" } }), flexColumns: [col(runs("Daft Punk")), col(runs("Artist", " • ", "66M monthly audience"))] } },
  { musicTwoRowItemRenderer: { title: runs("The Hit List"), subtitle: runs("Playlist", " • ", "YouTube Music", " • ", "52 songs"), navigationEndpoint: { browseEndpoint: { browseId: "VLRDCLAK1" } } } },
  { musicResponsiveListItemRenderer: { playlistItemData: { videoId: "song1" }, flexColumns: [col(runs("Get Lucky"))] } },
]);
assert.deepEqual(found.map((v) => v.id), ["song1", "OLAK1", "RDCLAK1"], "no artists, no repeats");
assert.deepEqual(found[0], { id: "song1", title: "Get Lucky", channel: "Daft Punk", length: "6:10", extra: "1.2B plays" });
assert.equal(found[1].count, "Album");
assert.equal(found[1].channel, "Daft Punk");
assert.equal(found[2].count, "52 songs");
assert.equal(found[2].mix, false, "YouTube Music's own playlists aren't endless mixes");

console.log("playback: all tests passed");
