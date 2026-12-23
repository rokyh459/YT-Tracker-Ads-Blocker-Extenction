// Reader for a channel page's header: node tests/test_yt_channel.js
// The samples follow YouTube's response formats, trimmed to what matters.
const assert = require("assert");
const y = require("../src/shared/yt-data.js");

const metadata = { channelMetadataRenderer: { title: "Dylan", externalId: "UC1", description: " About me\n" } };
const page = (parts, extra = {}) => ({
  metadata,
  header: {
    pageHeaderRenderer: {
      content: {
        pageHeaderViewModel: {
          image: { decoratedAvatarViewModel: { avatar: { avatarViewModel: { image: { sources: [{ url: "//a/s.jpg" }, { url: "//a/l.jpg" }] } } } } },
          metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: parts }] } },
        },
      },
    },
  },
  ...extra,
});

// Newest: both counts in one text, an icon between them. Signed in, subscribed.
const entity = (subscribed) => ({ frameworkUpdates: { entityBatchUpdate: { mutations: [{ payload: { subscriptionStateEntity: { key: "k", subscribed } } }] } } });
const merged = [{ text: { content: "@dylan" } }, { text: { content: "1.18M1.8K", attachmentRuns: [{ startIndex: 5, length: 0 }] } }];
assert.deepStrictEqual(y.readChannel(page(merged, entity(true))), {
  id: "UC1", name: "Dylan", avatar: "https://a/l.jpg", handle: "@dylan",
  subs: "1.18M subscribers", videos: "1.8K videos", description: "About me", subscribed: true,
});
assert.strictEqual(y.readChannel(page(merged, entity(false))).subscribed, false);

// Separate texts; the page doesn't say whether you're subscribed.
const apart = y.readChannel(page([{ text: { content: "@dylan" } }, { text: { content: "1 subscriber" } }, { text: { content: "12 videos" } }]));
assert.deepStrictEqual([apart.subs, apart.videos, apart.subscribed], ["1 subscriber", "12 videos", null]);

// Older header.
const old = y.readChannel({
  header: { c4TabbedHeaderRenderer: { channelId: "UC2", title: "Old", subscriberCountText: { simpleText: "5K subscribers" }, avatar: { thumbnails: [{ url: "https://o" }] }, subscribeButton: { subscribeButtonRenderer: { subscribed: true } } } },
});
assert.deepStrictEqual([old.id, old.name, old.avatar, old.subs, old.subscribed], ["UC2", "Old", "https://o", "5K subscribers", true]);

// Nothing readable: empty, not an error.
assert.strictEqual(y.readChannel({}).id, "");

console.log("channel header reader: all tests passed");
