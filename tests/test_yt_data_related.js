const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

const context = vm.createContext({ self: {} });
vm.runInContext(fs.readFileSync("src/shared/yt-data.js", "utf8"), context);

const related = context.self.ytData.collectRelatedVideos({
  contents: {
    twoColumnWatchNextResults: {
      results: {
        results: [{ videoRenderer: { videoId: "unrelated-video" } }],
      },
      secondaryResults: {
        secondaryResults: {
          results: [
            { compactVideoRenderer: { videoId: "current-video" } },
            {
              compactVideoRenderer: {
                videoId: "recommendation-1",
                title: { simpleText: "Recommended video" },
              },
            },
            { videoRenderer: { videoId: "recommendation-2", title: { simpleText: "Another recommendation" } } },
          ],
        },
      },
    },
  },
}, "current-video");

assert.deepStrictEqual(
  Array.from(related, (video) => video.id),
  ["recommendation-1", "recommendation-2"],
);
assert.strictEqual(related[0].title, "Recommended video");
console.log("YouTube related videos: all tests passed");
