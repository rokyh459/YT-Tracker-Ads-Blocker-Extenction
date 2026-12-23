// YouTube's Custom feed in the popup: node tests/test_custom_feed.js
// The samples follow the view models youtube.com's own scripts read
// (customFeedCreatorViewModel, customFeedEditorViewModel with a
// chatInputComposerViewModel, filterChipInsertionCommand), trimmed.
const assert = require("assert");
const d = require("../src/shared/yt-data.js");

// ─── The Custom feed chip's first batch: the creator and the editor ───
const creatorReply = {
  onResponseReceivedActions: [
    {
      reloadContinuationItemsCommand: {
        continuationItems: [
          {
            richSectionRenderer: {
              content: {
                customFeedCreatorViewModel: {
                  title: { content: "Add a custom feed for any topic or mood" },
                  suggestedPrompts: [
                    { suggestedPromptViewModel: { text: { content: "High-energy anime openings" }, chatInputFormId: "f1" } },
                    { suggestedPromptViewModel: { text: { content: "Help me wind down at 4am" }, chatInputFormId: "f1" } },
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ],
  footer: {
    customFeedEditorViewModel: {
      inputComposer: {
        chatInputComposerViewModel: {
          chatInputFormSchema: { id: "f1", initialValues: { chatAction: "CHAT_ACTION_NEW" }, submitConfig: { submitId: 7, params: "PRM" } },
          inputField: { textFieldViewModel: { contentProperties: { placeholderText: "Describe what you want to see", maxCharacterCount: 500 } } },
        },
      },
      suggestedPrompts: [{ suggestedPromptViewModel: { text: { content: "Help me wind down at 4am" } } }],
    },
  },
};

const cf = d.customFeedOf(creatorReply);
assert.strictEqual(cf.title, "Add a custom feed for any topic or mood");
assert.strictEqual(cf.placeholder, "Describe what you want to see");
assert.strictEqual(cf.maxChars, 500);
assert.deepStrictEqual(cf.prompts, [{ text: "High-energy anime openings" }, { text: "Help me wind down at 4am" }], "prompts, without repeats");
assert.deepStrictEqual(cf.submit, { kind: "form", submitId: 7, submitFormId: undefined, params: "PRM", initialValues: { chatAction: "CHAT_ACTION_NEW" } });
assert.strictEqual(d.collectVideos(creatorReply).length, 0);
assert.strictEqual(d.customFeedOf({ contents: [] }), null, "an ordinary feed has no box");

// A creator with a banner and no form (the limit reached).
const full = d.customFeedOf({
  customFeedCreatorViewModel: {
    title: { content: "Custom feeds" },
    alertBanner: { alertBannerViewModel: { title: { content: "You've reached your limit." }, body: { content: "Remove one to add another." } } },
  },
});
assert.strictEqual(full.notice, "You've reached your limit. Remove one to add another.");
assert.strictEqual(full.submit, null);

// ─── Chips: a saved custom feed may open its own browse page ───
const bar = {
  feedFilterChipBarRenderer: {
    contents: [
      { chipCloudChipRenderer: { text: { runs: [{ text: "All" }] }, isSelected: true } },
      { chipViewModel: { text: "Custom feed", tapCommand: { innertubeCommand: { continuationCommand: { token: "TOK" } } } } },
      { chipViewModel: { text: "4am lo-fi", tapCommand: { innertubeCommand: { browseEndpoint: { browseId: "FEwhat_to_watch", params: "CF1" } } } } },
    ],
  },
};
const chips = d.collectChips(bar);
assert.deepStrictEqual(chips.map((c) => c.text), ["All", "Custom feed", "4am lo-fi"]);
assert.strictEqual(chips[1].token, "TOK");
assert.deepStrictEqual(chips[2].body, { browseId: "FEwhat_to_watch", params: "CF1" });

// ─── Submitting a prompt ───
const video = (id) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: id }] } } });
const insertion = {
  filterChipInsertionCommand: {
    containerTargetId: "chips",
    chip: { chipViewModel: { text: "Anime openings", selected: true, tapCommand: { innertubeCommand: { continuationCommand: { token: "NEW" } } } } },
  },
};
assert.deepStrictEqual(d.insertedChips({ onResponseReceivedActions: [insertion] }).map((c) => c.text), ["Anime openings"]);

global.chrome = { cookies: { get: async () => null } };
const cfg = { key: "K", context: { client: {} }, authUser: "0", clientName: "1", clientVersion: "2" };
const calls = [];
function mockFetch(replies) {
  global.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const json = replies.shift();
    return { ok: true, json: async () => json };
  };
}

(async () => {
  // The reply holds the feed itself.
  mockFetch([{ onResponseReceivedActions: [insertion, { reloadContinuationItemsCommand: { continuationItems: [video("aaaaaaaaaaa")] } }] }]);
  let data = await d.submitCustomFeed(cfg, cf.submit, "Anime openings");
  assert.match(calls[0].url, /youtubei\/v1\/submit_form\?/);
  assert.deepStrictEqual(calls[0].body.formData, { chatInputFormData: { chatAction: "CHAT_ACTION_NEW", inputText: "Anime openings" } });
  assert.deepStrictEqual(calls[0].body.submitBehavior, { submitAction: "SUBMIT_ACTION_SUBMISSION", allFields: true });
  assert.strictEqual(calls[0].body.submitId, 7);
  assert.strictEqual(calls[0].body.params, "PRM");
  assert.deepStrictEqual(d.collectVideos(data).map((v) => v.id), ["aaaaaaaaaaa"]);
  assert.deepStrictEqual(d.insertedChips(data).map((c) => c.text), ["Anime openings"]);

  // The reply only says where the feed is: it's fetched, the new chip kept.
  calls.length = 0;
  mockFetch([
    { onResponseReceived: { commandExecutorCommand: { commands: [insertion, { continuationCommand: { token: "FEED" } }] } } },
    { onResponseReceivedActions: [{ reloadContinuationItemsCommand: { continuationItems: [video("bbbbbbbbbbb")] } }] },
  ]);
  data = await d.submitCustomFeed(cfg, { kind: "form", submitFormId: "SF", initialValues: {} }, "x");
  assert.strictEqual(calls[0].body.submitFormId, "SF");
  assert.strictEqual(calls[0].body.submitId, undefined);
  assert.match(calls[1].url, /youtubei\/v1\/browse\?/);
  assert.deepStrictEqual(calls[1].body.continuation, "FEED");
  assert.deepStrictEqual(d.collectVideos(data).map((v) => v.id), ["bbbbbbbbbbb"]);
  assert.deepStrictEqual(data._insertedChips.map((c) => c.text), ["Anime openings"]);

  // ─── The chip's own box: feedCustomizationFormViewModel ───
  const next = { stepIds: ["s1"], browseEndpoint: { browseId: "FEwhat_to_watch", params: "MCF" } };
  const homeBar = {
    contents: {
      richGridRenderer: {
        header: {
          feedFilterChipBarRenderer: {
            contents: [
              {
                chipCloudChipRenderer: {
                  text: { runs: [{ text: "Custom feed" }] },
                  navigationEndpoint: { continuationCommand: { token: "CF" } },
                  content: {
                    feedCustomizationFormViewModel: {
                      talkToRecsStyle: "TALK_TO_RECS_STYLE_MULTIPLE_CUSTOM_FEED_CREATE_FEED",
                      welcomeBannerTitle: { content: "Add a custom feed for any topic or mood" },
                      textInputPlaceholder: { content: "Describe what you want to see" },
                      onUpdateText: { innertubeCommand: { talkToRecsUpdateTextCommand: { stepId: "s1", userQueryToken: "UQT" } } },
                      submitButton: { buttonViewModel: { onTap: { innertubeCommand: { talkToRecsNextCommand: next } } } },
                      contents: {
                        aiResponseBoxViewModel: {
                          chipsShelf: {
                            chipsShelfViewModel: {
                              contents: [
                                { chipViewModel: { text: "Midnight Tokyo vibe", tapCommand: { innertubeCommand: { talkToRecsSelectCommand: { stepId: "s1", selectedText: "Midnight Tokyo vibe", selectBehavior: "TALK_TO_RECS_SELECT_BEHAVIOR_REPLACE_QUERY" } } } } },
                                { chipViewModel: { text: "Niche hobbies", tapCommand: { innertubeCommand: { talkToRecsSelectCommand: { stepId: "s1", token: "CHIPTOK" } } } } },
                              ],
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
              { chipCloudChipRenderer: { text: { runs: [{ text: "All" }] }, isSelected: true } },
            ],
          },
        },
      },
    },
  };
  assert.strictEqual(d.customFeedOf(homeBar), null, "the chip's box isn't the page's");
  const [cfChip, allChip] = d.collectChips(homeBar);
  assert.strictEqual(allChip.form, undefined);
  const form = cfChip.form;
  assert.strictEqual(form.title, "Add a custom feed for any topic or mood");
  assert.strictEqual(form.placeholder, "Describe what you want to see");
  assert.deepStrictEqual(form.prompts, [{ text: "Midnight Tokyo vibe" }, { text: "Niche hobbies", token: "CHIPTOK" }]);
  assert.deepStrictEqual(form.submit, { kind: "talk", next, stepId: "s1", queryToken: "UQT" });

  calls.length = 0;
  mockFetch([{ onResponseReceivedActions: [insertion, { reloadContinuationItemsCommand: { continuationItems: [video("ccccccccccc")] } }] }]);
  data = await d.submitCustomFeed(cfg, form.submit, { text: "lo-fi for 4am" });
  assert.match(calls[0].url, /youtubei\/v1\/browse\?/);
  assert.strictEqual(calls[0].body.browseId, "FEwhat_to_watch");
  assert.strictEqual(calls[0].body.params, "MCF");
  assert.deepStrictEqual(calls[0].body.formData, {
    browseTalk2recsFormData: { selectedChipTokens: [], userQueries: [{ userQuery: "lo-fi for 4am", userQueryToken: "UQT" }], submittedStepIds: ["s1"] },
  });
  assert.deepStrictEqual(d.collectVideos(data).map((v) => v.id), ["ccccccccccc"]);

  // A suggestion sent as itself: its token, no typed query.
  calls.length = 0;
  mockFetch([{ onResponseReceivedActions: [{ reloadContinuationItemsCommand: { continuationItems: [video("ddddddddddd")] } }] }]);
  await d.submitCustomFeed(cfg, form.submit, form.prompts[1]);
  assert.deepStrictEqual(calls[0].body.formData.browseTalk2recsFormData, { selectedChipTokens: ["CHIPTOK"], userQueries: [], submittedStepIds: ["s1"] });

  // A next command that's a continuation instead of a browse page.
  calls.length = 0;
  mockFetch([{ onResponseReceivedActions: [{ reloadContinuationItemsCommand: { continuationItems: [video("eeeeeeeeeee")] } }] }]);
  await d.submitCustomFeed(cfg, { kind: "talk", next: { stepIds: ["s2"], command: { continuationCommand: { token: "NXT" } } }, stepId: "s2", queryToken: "" }, "x");
  assert.strictEqual(calls[0].body.continuation, "NXT");
  assert.deepStrictEqual(calls[0].body.formData.browseTalk2recsFormData.userQueries, [{ userQuery: "x" }]);

  console.log("custom feed: all passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
