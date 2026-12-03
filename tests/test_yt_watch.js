// Readers for a video's YouTube page: node tests/test_yt_watch.js
// The samples follow YouTube's response formats (newer view-model + entity
// layout, and the older renderer layout), trimmed to the parts that matter.
const assert = require("assert");
global.ytData = {}; // only the network functions use it
const w = require("../src/shared/yt-watch.js");

// ─── Watch page, newer layout ───
const watchNew = {
  contents: {
    twoColumnWatchNextResults: {
      results: {
        results: {
          contents: [
            {
              videoPrimaryInfoRenderer: {
                title: { runs: [{ text: "We Can See Forces Now" }] },
                viewCount: { videoViewCountRenderer: { viewCount: { simpleText: "1,234,567 views" }, shortViewCount: { simpleText: "1.2M views" } } },
                relativeDateText: { simpleText: "2 weeks ago" },
                dateText: { simpleText: "Nov 17, 2026" },
                videoActions: {
                  menuRenderer: {
                    topLevelButtons: [
                      {
                        segmentedLikeDislikeButtonViewModel: {
                          likeButtonViewModel: {
                            likeButtonViewModel: {
                              toggleButtonViewModel: {
                                toggleButtonViewModel: {
                                  defaultButtonViewModel: { buttonViewModel: { title: "48K", accessibilityText: "like this video along with 48,211 other people" } },
                                  toggledButtonViewModel: { buttonViewModel: { title: "48K" } },
                                },
                              },
                              likeStatusEntity: { key: "ls1", likeStatus: "LIKE" },
                            },
                          },
                          dislikeButtonViewModel: { dislikeButtonViewModel: { toggleButtonViewModel: {} } },
                        },
                      },
                    ],
                  },
                },
              },
            },
            {
              videoSecondaryInfoRenderer: {
                owner: {
                  videoOwnerRenderer: {
                    title: { runs: [{ text: "Steve Mould" }] },
                    thumbnail: { thumbnails: [{ url: "//yt3.ggpht.com/a=s48" }, { url: "//yt3.ggpht.com/a=s88" }] },
                    subscriberCountText: { simpleText: "3.2M subscribers" },
                    navigationEndpoint: { browseEndpoint: { browseId: "UCEIwxahdLz7bap-VDs9h35A" } },
                  },
                },
                attributedDescription: { content: "Short description" },
                subscribeButton: { subscribeButtonRenderer: { subscribed: false, channelId: "UCEIwxahdLz7bap-VDs9h35A" } },
              },
            },
            {
              itemSectionRenderer: {
                sectionIdentifier: "comment-item-section",
                contents: [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: "CMT_TOKEN" } } } }],
              },
            },
          ],
        },
      },
    },
  },
  engagementPanels: [
    {
      engagementPanelSectionListRenderer: {
        panelIdentifier: "engagement-panel-structured-description",
        content: {
          structuredDescriptionContentRenderer: {
            items: [
              { videoDescriptionHeaderRenderer: { views: { simpleText: "1,234,567 views" }, publishDate: { simpleText: "Nov 17, 2026" } } },
              { expandableVideoDescriptionBodyRenderer: { attributedDescriptionBodyText: { content: "Full description\nwith two lines" } } },
            ],
          },
        },
      },
    },
    {
      engagementPanelSectionListRenderer: {
        panelIdentifier: "engagement-panel-comments-section",
        header: { engagementPanelTitleHeaderRenderer: { contextualInfo: { runs: [{ text: "2,345" }] } } },
      },
    },
  ],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [{ entityKey: "sub1", payload: { subscriptionStateEntity: { key: "sub1", subscribed: true } } }],
    },
  },
};

const a = w.readWatch(watchNew, "abc");
assert.strictEqual(a.title, "We Can See Forces Now");
assert.strictEqual(a.views, "1.2M views");
assert.strictEqual(a.date, "2 weeks ago");
assert.strictEqual(a.description, "Full description\nwith two lines", "the full text from the description panel wins");
assert.deepStrictEqual(a.channel, {
  id: "UCEIwxahdLz7bap-VDs9h35A",
  name: "Steve Mould",
  avatar: "https://yt3.ggpht.com/a=s88",
  subscribers: "3.2M subscribers",
  subscribed: true, // the entity overrides the older flag
});
assert.deepStrictEqual(a.likes, { status: "like", count: "48K", countLiked: "48K", total: 48212 });
assert.strictEqual(a.commentsToken, "CMT_TOKEN");
assert.strictEqual(a.commentCount, "2,345");

// ─── Watch page, older layout ───
const watchOld = {
  contents: [
    {
      videoPrimaryInfoRenderer: {
        title: { simpleText: "Old video" },
        viewCount: { videoViewCountRenderer: { viewCount: { simpleText: "99 views" } } },
        dateText: { simpleText: "Jan 1, 2010" },
        videoActions: {
          menuRenderer: {
            topLevelButtons: [
              { toggleButtonRenderer: { defaultIcon: { iconType: "LIKE" }, defaultText: { simpleText: "7" }, toggledText: { simpleText: "8" } } },
              { toggleButtonRenderer: { defaultIcon: { iconType: "DISLIKE" }, defaultText: { simpleText: "" } } },
            ],
          },
        },
      },
    },
    {
      videoSecondaryInfoRenderer: {
        owner: { videoOwnerRenderer: { title: { runs: [{ text: "Someone" }] }, navigationEndpoint: { browseEndpoint: { browseId: "UC1" } } } },
        description: { runs: [{ text: "Old " }, { text: "description" }] },
        subscribeButton: { subscribeButtonRenderer: { subscribed: true, channelId: "UC1" } },
      },
    },
    {
      engagementPanelSectionListRenderer: {
        targetId: "engagement-panel-comments-section",
        content: { sectionListRenderer: { contents: [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: "PANEL_TOKEN" } } } }] } },
      },
    },
  ],
};
const b = w.readWatch(watchOld, "old");
assert.strictEqual(b.title, "Old video");
assert.strictEqual(b.views, "99 views");
assert.strictEqual(b.date, "Jan 1, 2010");
assert.strictEqual(b.description, "Old description");
assert.strictEqual(b.channel.subscribed, true);
assert.strictEqual(b.channel.avatar, "");
assert.deepStrictEqual(b.likes, { status: "none", count: "7", countLiked: "8", total: null });
assert.strictEqual(b.commentsToken, "PANEL_TOKEN", "falls back to the comments panel");

// Nothing recognisable: empty values, no throw.
const c = w.readWatch({}, "x");
assert.strictEqual(c.commentsToken, null);
assert.strictEqual(c.likes.status, "none");

// ─── Comments, newer layout (view models + entities) ───
const commentsNew = {
  onResponseReceivedEndpoints: [
    {
      reloadContinuationItemsCommand: {
        continuationItems: [
          {
            commentsHeaderRenderer: {
              countText: { runs: [{ text: "2,345" }, { text: " Comments" }] },
              sortMenu: {
                sortFilterSubMenuRenderer: {
                  subMenuItems: [
                    { title: "Top", selected: true, serviceEndpoint: { continuationCommand: { token: "SORT_TOP" } } },
                    { title: "Newest", selected: false, serviceEndpoint: { continuationCommand: { token: "SORT_NEW" } } },
                  ],
                },
              },
            },
          },
        ],
      },
    },
    {
      reloadContinuationItemsCommand: {
        continuationItems: [
          {
            commentThreadRenderer: {
              commentViewModel: { commentViewModel: { commentKey: "ck1", commentId: "c1", toolbarStateKey: "ts1", toolbarSurfaceKey: "tf1" } },
              replies: {
                commentRepliesRenderer: {
                  contents: [{ continuationItemRenderer: { button: { buttonRenderer: { command: { continuationCommand: { token: "REPLIES_1" } } } } } }],
                },
              },
            },
          },
          { commentThreadRenderer: { commentViewModel: { commentViewModel: { commentKey: "ck2" } } } },
          { commentThreadRenderer: { commentViewModel: { commentViewModel: { commentKey: "missing" } } } },
          { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: "MORE_1" } } } },
        ],
      },
    },
  ],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [
        {
          entityKey: "ck1",
          payload: {
            commentEntityPayload: {
              key: "ck1",
              properties: { commentId: "c1", content: { content: "First!\nreally" }, publishedTime: "1 day ago" },
              author: { displayName: "@viewer", avatarThumbnailUrl: "https://yt3.ggpht.com/v", isCreator: false, isVerified: true },
              toolbar: { likeCountNotliked: "1.2K", likeCountLiked: "1.2K", replyCount: "3" },
            },
          },
        },
        // Liking: whether it's liked, and the like / unlike actions.
        { entityKey: "ts1", payload: { engagementToolbarStateEntityPayload: { key: "ts1", likeState: "TOGGLE_STATE_LIKE" } } },
        {
          entityKey: "tf1",
          payload: {
            engagementToolbarSurfaceEntityPayload: {
              key: "tf1",
              likeCommand: { innertubeCommand: { performCommentActionEndpoint: { action: "LIKE_C1" } } },
              unlikeCommand: { innertubeCommand: { performCommentActionEndpoint: { action: "UNLIKE_C1" } } },
            },
          },
        },
        {
          entityKey: "ck2",
          payload: {
            commentEntityPayload: {
              key: "ck2",
              properties: { commentId: "c2", content: { content: "Nice" }, publishedTime: "2 days ago" },
              author: { displayName: "@SteveMould", avatarThumbnailUrl: "", isCreator: true },
              toolbar: { likeCountNotliked: "", replyCount: "" },
            },
          },
        },
      ],
    },
  },
};
const cm = w.readComments(commentsNew);
assert.strictEqual(cm.total, "2,345 Comments");
assert.deepStrictEqual(cm.sorts, [
  { title: "Top", token: "SORT_TOP", selected: true },
  { title: "Newest", token: "SORT_NEW", selected: false },
]);
assert.strictEqual(cm.items.length, 2, "a comment without its entity is skipped");
assert.deepStrictEqual(cm.items[0], {
  id: "c1",
  author: "@viewer",
  avatar: "https://yt3.ggpht.com/v",
  text: "First!\nreally",
  parts: [{ text: "First!\nreally" }],
  time: "1 day ago",
  likes: "1.2K",
  likesLiked: "1.2K",
  liked: true,
  likeAction: "LIKE_C1",
  unlikeAction: "UNLIKE_C1",
  replies: 3,
  repliesText: "3",
  isCreator: false,
  verified: true,
  repliesToken: "REPLIES_1",
});
assert.strictEqual(cm.items[1].isCreator, true);
assert.strictEqual(cm.items[1].likeAction, null, "no like action without its surface entity (signed out)");
assert.strictEqual(cm.items[1].replies, 0);
assert.strictEqual(cm.next, "MORE_1");

// Replies come back as bare comment view models, appended.
const replies = w.readComments({
  onResponseReceivedEndpoints: [
    { appendContinuationItemsAction: { continuationItems: [{ commentViewModel: { commentKey: "r1" } }] } },
  ],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [{ entityKey: "r1", payload: { commentEntityPayload: { properties: { content: { content: "a reply" } }, author: { displayName: "@x" }, toolbar: {} } } }],
    },
  },
});
assert.strictEqual(replies.items.length, 1);
assert.strictEqual(replies.items[0].text, "a reply");
assert.strictEqual(replies.next, null);

// ─── Comments, older layout ───
const commentsOld = w.readComments({
  onResponseReceivedEndpoints: [
    {
      appendContinuationItemsAction: {
        continuationItems: [
          {
            commentThreadRenderer: {
              comment: {
                commentRenderer: {
                  commentId: "o1",
                  authorText: { simpleText: "@old" },
                  authorThumbnail: { thumbnails: [{ url: "https://a/1" }] },
                  contentText: { runs: [{ text: "old " }, { text: "style" }] },
                  publishedTimeText: { runs: [{ text: "5 years ago" }] },
                  voteCount: { simpleText: "12" },
                  replyCount: 2,
                  authorIsChannelOwner: true,
                },
              },
            },
          },
        ],
      },
    },
  ],
});
assert.deepStrictEqual(
  { id: commentsOld.items[0].id, author: commentsOld.items[0].author, text: commentsOld.items[0].text, likes: commentsOld.items[0].likes, replies: commentsOld.items[0].replies, isCreator: commentsOld.items[0].isCreator },
  { id: "o1", author: "@old", text: "old style", likes: "12", replies: 2, isCreator: true },
);

// ─── Save to playlist targets ───
const targets = w.readSaveTargets({
  contents: [
    {
      addToPlaylistRenderer: {
        playlists: [
          { playlistAddToOptionRenderer: { playlistId: "WL", title: { simpleText: "Watch later" }, containsSelectedVideos: "NONE", privacy: "PRIVACY_PRIVATE" } },
          { playlistAddToOptionRenderer: { playlistId: "PL1", title: { runs: [{ text: "Physics" }] }, containsSelectedVideos: "ALL", privacy: "PRIVACY_UNLISTED" } },
        ],
      },
    },
  ],
});
assert.deepStrictEqual(targets, [
  { id: "WL", title: "Watch later", privacy: "private", contains: false },
  { id: "PL1", title: "Physics", privacy: "unlisted", contains: true },
]);

// ─── Rich comment text: custom emojis (images, often GIFs), links, timestamps ───
const rich = w.readComments({
  onResponseReceivedEndpoints: [{ appendContinuationItemsAction: { continuationItems: [{ commentViewModel: { commentKey: "e1" } }] } }],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [
        {
          entityKey: "e1",
          payload: {
            commentEntityPayload: {
              properties: {
                content: {
                  content: "wow :party: at 1:23 see https://ex.com",
                  attachmentRuns: [{ startIndex: 4, length: 7, element: { type: { imageType: { image: { sources: [{ url: "https://yt3.ggpht.com/emoji.gif" }] } } } } }],
                  commandRuns: [
                    { startIndex: 15, length: 4, onTap: { innertubeCommand: { watchEndpoint: { videoId: "abc", startTimeSeconds: 83 } } } },
                    { startIndex: 24, length: 15, onTap: { innertubeCommand: { urlEndpoint: { url: "https://www.youtube.com/redirect?q=https%3A%2F%2Fex.com" } } } },
                  ],
                },
              },
              author: { displayName: "@e" },
              toolbar: {},
            },
          },
        },
      ],
    },
  },
});
assert.deepStrictEqual(rich.items[0].parts, [
  { text: "wow " },
  { img: "https://yt3.ggpht.com/emoji.gif", alt: ":party:" },
  { text: " at " },
  { text: "1:23", seek: 83 },
  { text: " see " },
  { text: "https://ex.com", url: "https://ex.com" },
]);
// Older runs with a custom emoji.
const oldRich = w.readComments({
  onResponseReceivedEndpoints: [
    {
      appendContinuationItemsAction: {
        continuationItems: [
          {
            commentThreadRenderer: {
              comment: {
                commentRenderer: {
                  contentText: { runs: [{ text: "hi " }, { emoji: { emojiId: "x", isCustomEmoji: true, shortcuts: [":yt:"], image: { thumbnails: [{ url: "https://e/1.png" }] } } }] },
                  authorText: { simpleText: "@o" },
                },
              },
            },
          },
        ],
      },
    },
  ],
});
assert.deepStrictEqual(oldRich.items[0].parts, [{ text: "hi " }, { img: "https://e/1.png", alt: ":yt:" }]);

console.log("yt-watch readers: all tests passed");
