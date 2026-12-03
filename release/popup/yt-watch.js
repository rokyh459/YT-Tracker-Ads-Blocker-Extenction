// === A video's YouTube page: details, comments and actions ===
// For the popup's Player view: what youtube.com shows under a video (channel,
// likes, description, comments) and what you can do there (like, dislike,
// subscribe, save to a playlist). Read from the watch page's own data and
// YouTube's internal API, signed in as you, like ytData does for Browse.
//
// YouTube changes these formats now and then, so every reader looks for the
// pieces by name anywhere in the data, knows the older and newer shapes, and
// returns what it found rather than failing.

const ytWatch = (() => {
  const textOf = (t) =>
    !t ? "" : typeof t === "string" ? t : t.simpleText || t.content || (t.runs || []).map((r) => r.text).join("");

  // Every object under `root` that has `key`, in document order.
  function findAll(root, key, limit = Infinity) {
    const out = [];
    (function walk(o) {
      if (!o || typeof o !== "object" || out.length >= limit) return;
      if (Array.isArray(o)) return o.forEach(walk);
      if (key in o) out.push(o[key]);
      for (const v of Object.values(o)) walk(v);
    })(root);
    return out;
  }
  const find = (root, key) => findAll(root, key, 1)[0];
  const thumb = (t) => {
    const list = t?.thumbnails || t?.sources || [];
    let url = list.at(-1)?.url || "";
    if (url.startsWith("//")) url = "https:" + url;
    return url;
  };
  // A token from any continuation shape.
  const tokenOf = (o) =>
    o?.continuationEndpoint?.continuationCommand?.token ||
    o?.continuationCommand?.token ||
    o?.button?.buttonRenderer?.command?.continuationCommand?.token ||
    find(o, "continuationCommand")?.token ||
    null;
  // Entities that newer responses keep apart from the layout, by key.
  function entities(root) {
    const map = new Map();
    for (const m of findAll(root, "mutations").flat()) {
      if (!m?.payload) continue;
      const [kind, value] = Object.entries(m.payload)[0] || [];
      if (!value) continue;
      map.set(m.entityKey, { kind, value });
      if (value.key) map.set(value.key, { kind, value });
    }
    return map;
  }
  const entityOf = (ents, kind) => [...ents.values()].find((e) => e.kind === kind)?.value;

  // ─── The watch page ───

  // Like button: count when not liked / when liked, and whether it's liked.
  function readLikes(data, ents) {
    const status = entityOf(ents, "likeStatusEntity")?.likeStatus || find(data, "likeStatusEntity")?.likeStatus || null;
    let count = "";
    let countLiked = "";
    let exact = null;
    // "like this video along with 9,712 other people": the exact number.
    const exactIn = (t) => {
      const m = String(t || "").match(/(\d[\d,.\s\u00a0\u202f]*\d|\d)/);
      if (!m) return null;
      const n = +m[1].replace(/[^\d]/g, "");
      return Number.isFinite(n) ? n : null;
    };
    const vm = find(data, "segmentedLikeDislikeButtonViewModel");
    if (vm) {
      const toggle = find(vm.likeButtonViewModel || vm, "toggleButtonViewModel");
      const inner = toggle?.toggleButtonViewModel || toggle;
      const def = inner?.defaultButtonViewModel?.buttonViewModel || find(inner?.defaultButtonViewModel, "buttonViewModel") || {};
      count = textOf(def.title);
      countLiked = textOf(inner?.toggledButtonViewModel?.buttonViewModel?.title) || count;
      exact = exactIn(def.accessibilityText) ?? exactIn(find(vm.likeButtonViewModel, "accessibilityText"));
    } else {
      // Older: a toggleButtonRenderer whose icon is LIKE.
      const like = findAll(data, "toggleButtonRenderer").find((b) => b?.defaultIcon?.iconType === "LIKE");
      if (like) {
        count = textOf(like.defaultText);
        countLiked = textOf(like.toggledText) || count;
      }
    }
    const st = status === "LIKE" ? "like" : status === "DISLIKE" ? "dislike" : "none";
    // The label counts the others; the total includes you if you liked it.
    const total = exact == null ? null : exact + (st === "like" ? 1 : 0);
    return { status: st, count, countLiked, total };
  }

  function readWatch(data, videoId) {
    const ents = entities(data);
    const primary = find(data, "videoPrimaryInfoRenderer") || {};
    const secondary = find(data, "videoSecondaryInfoRenderer") || {};
    const owner = find(secondary, "videoOwnerRenderer") || find(data, "videoOwnerRenderer") || {};
    // The description panel has the full text and the stats line.
    const descHeader = find(data, "videoDescriptionHeaderRenderer") || {};
    const descBody = find(data, "expandableVideoDescriptionBodyRenderer") || {};
    const description =
      textOf(descBody.attributedDescriptionBodyText) ||
      textOf(secondary.attributedDescription) ||
      textOf(secondary.description) ||
      "";
    const views =
      textOf(find(primary.viewCount, "shortViewCount")) ||
      textOf(find(primary.viewCount, "viewCount")) ||
      textOf(descHeader.views) ||
      "";
    const date = textOf(primary.relativeDateText) || textOf(primary.dateText) || textOf(descHeader.publishDate) || "";

    const channelId =
      owner.navigationEndpoint?.browseEndpoint?.browseId ||
      find(secondary, "subscribeButtonRenderer")?.channelId ||
      find(data, "subscribeButtonViewModel")?.channelId ||
      "";
    const subRenderer = find(secondary, "subscribeButtonRenderer");
    const subEntity = entityOf(ents, "subscriptionStateEntity");
    const subscribed = subEntity ? !!subEntity.subscribed : !!subRenderer?.subscribed;

    // The comments: a section that loads by continuation, under the video or
    // in the comments panel.
    const section = findAll(data, "itemSectionRenderer").find((s) => s?.sectionIdentifier === "comment-item-section");
    let commentsToken = section ? tokenOf(find(section, "continuationItemRenderer")) : null;
    if (!commentsToken) {
      const panel = findAll(data, "engagementPanelSectionListRenderer").find((p) => /comment/i.test(p?.panelIdentifier || p?.targetId || ""));
      commentsToken = panel ? tokenOf(find(panel, "continuationItemRenderer")) : null;
    }
    const commentCount =
      textOf(find(data, "commentsEntryPointHeaderRenderer")?.commentCount) ||
      textOf(findAll(data, "engagementPanelSectionListRenderer").map((p) => find(p, "contextualInfo")).find(Boolean)) ||
      "";

    return {
      videoId,
      title: textOf(primary.title) || textOf(find(data, "videoDetails")?.title) || "",
      views,
      date,
      description,
      channel: {
        id: channelId,
        name: textOf(owner.title),
        avatar: thumb(owner.thumbnail),
        subscribers: textOf(owner.subscriberCountText),
        subscribed,
      },
      likes: readLikes(data, ents),
      commentsToken,
      commentCount,
    };
  }

  // ─── Rich text (comments) ───
  // Comment text as parts: { text } | { text, url } | { text, seek } | { img, alt },
  // so custom emojis (often animated GIFs) and links aren't lost.
  function linkOf(cmd) {
    const c = cmd?.innertubeCommand || cmd || {};
    if (c.watchEndpoint && c.watchEndpoint.startTimeSeconds != null) return { seek: +c.watchEndpoint.startTimeSeconds };
    let url = c.urlEndpoint?.url || c.commandMetadata?.webCommandMetadata?.url || "";
    if (!url && c.browseEndpoint?.canonicalBaseUrl) url = c.browseEndpoint.canonicalBaseUrl;
    if (!url && c.watchEndpoint?.videoId) url = `/watch?v=${c.watchEndpoint.videoId}`;
    if (url.startsWith("/")) url = "https://www.youtube.com" + url;
    // YouTube wraps outside links in a redirect; show the real one.
    try {
      const u = new URL(url);
      if (u.pathname === "/redirect" && u.searchParams.get("q")) url = u.searchParams.get("q");
    } catch {}
    return url ? { url } : null;
  }
  // Newer: { content, attachmentRuns, commandRuns } with character ranges.
  function partsFromAttributed(c) {
    const text = c?.content || "";
    const marks = [];
    for (const a of c?.attachmentRuns || []) {
      const src = thumb(a.element?.type?.imageType?.image) || thumb(find(a, "image"));
      if (src) marks.push({ start: a.startIndex || 0, length: a.length || 0, part: { img: src, alt: text.substr(a.startIndex || 0, a.length || 0) } });
    }
    for (const r of c?.commandRuns || []) {
      const link = linkOf(r.onTap);
      if (link) marks.push({ start: r.startIndex || 0, length: r.length || 0, part: { text: text.substr(r.startIndex || 0, r.length || 0), ...link } });
    }
    marks.sort((x, y) => x.start - y.start);
    const parts = [];
    let at = 0;
    for (const m of marks) {
      if (m.start < at) continue; // overlapping ranges: keep the first
      if (m.start > at) parts.push({ text: text.slice(at, m.start) });
      parts.push(m.part);
      at = m.start + m.length;
    }
    if (at < text.length) parts.push({ text: text.slice(at) });
    return parts;
  }
  // Older: runs, some with an emoji image or a link.
  function partsFromRuns(t) {
    if (!t) return [];
    if (typeof t === "string" || t.simpleText != null) return [{ text: textOf(t) }];
    return (t.runs || []).map((r) => {
      if (r.emoji) {
        const src = thumb(r.emoji.image);
        if (src && r.emoji.isCustomEmoji !== false) return { img: src, alt: r.emoji.shortcuts?.[0] || r.text || "" };
        return { text: r.text || r.emoji.emojiId || "" };
      }
      const link = r.navigationEndpoint ? linkOf(r.navigationEndpoint) : null;
      return link ? { text: r.text, ...link } : { text: r.text || "" };
    });
  }

  // ─── Comments ───

  // A comment's like / unlike: an action token for perform_comment_action.
  const actionOf = (cmd) => (cmd ? find(cmd, "performCommentActionEndpoint")?.action || null : null);

  function readComment(item, ents) {
    // Newer: a commentViewModel pointing at an entity with the details.
    let vm = item?.commentViewModel;
    if (vm?.commentViewModel) vm = vm.commentViewModel;
    if (vm?.commentKey) {
      const e = ents.get(vm.commentKey)?.value;
      if (!e) return null;
      const p = e.properties || {};
      const a = e.author || {};
      const t = e.toolbar || {};
      // Liking: the commands are in the toolbar's surface entity, whether
      // it's liked in its state entity.
      const surface = ents.get(vm.toolbarSurfaceKey)?.value || {};
      const state = ents.get(vm.toolbarStateKey)?.value || {};
      return {
        id: p.commentId || vm.commentId || vm.commentKey,
        author: a.displayName || "",
        avatar: a.avatarThumbnailUrl || thumb(e.avatar?.image) || "",
        text: textOf(p.content),
        parts: partsFromAttributed(p.content),
        time: p.publishedTime || "",
        likes: t.likeCountNotliked || t.likeCountA11y || "",
        likesLiked: t.likeCountLiked || "",
        liked: state.likeState === "TOGGLE_STATE_LIKE",
        likeAction: actionOf(surface.likeCommand),
        unlikeAction: actionOf(surface.unlikeCommand),
        // "3", or "1.2K" for many: keep the text, and a number when it is one.
        replies: +String(t.replyCount || "").replace(/[^\d]/g, "") || 0,
        repliesText: String(t.replyCount || ""),
        isCreator: !!a.isCreator,
        verified: !!a.isVerified,
      };
    }
    // Older: a commentRenderer with everything inline.
    const c = item?.commentRenderer || item?.comment?.commentRenderer;
    if (!c) return null;
    const likeBtn = find(c.actionButtons, "likeButton")?.toggleButtonRenderer || {};
    return {
      id: c.commentId,
      author: textOf(c.authorText),
      avatar: thumb(c.authorThumbnail),
      text: textOf(c.contentText),
      parts: partsFromRuns(c.contentText),
      time: textOf(c.publishedTimeText),
      likes: textOf(c.voteCount),
      likesLiked: "",
      liked: !!(likeBtn.isToggled || c.isLiked),
      likeAction: actionOf(likeBtn.defaultServiceEndpoint),
      unlikeAction: actionOf(likeBtn.toggledServiceEndpoint),
      replies: c.replyCount || 0,
      repliesText: c.replyCount ? String(c.replyCount) : "",
      isCreator: !!c.authorIsChannelOwner,
      verified: false,
    };
  }

  // A batch of comments (or replies): { items: [comment + repliesToken], next, total, sorts }.
  function readComments(res) {
    const ents = entities(res);
    const batches = [
      ...findAll(res, "reloadContinuationItemsCommand"),
      ...findAll(res, "appendContinuationItemsAction"),
    ].map((b) => b?.continuationItems || []);
    const items = [];
    let next = null;
    let total = "";
    let sorts = [];
    for (const list of batches) {
      for (const it of list) {
        if (it.commentsHeaderRenderer) {
          const h = it.commentsHeaderRenderer;
          total = textOf(h.countText) || textOf(h.commentsCount) || total;
          sorts = (find(h, "sortFilterSubMenuRenderer")?.subMenuItems || [])
            .map((s) => ({ title: s.title, token: tokenOf(s.serviceEndpoint) || tokenOf(s), selected: !!s.selected }))
            .filter((s) => s.token);
          continue;
        }
        if (it.continuationItemRenderer) {
          next = tokenOf(it.continuationItemRenderer) || next;
          continue;
        }
        const thread = it.commentThreadRenderer;
        const c = readComment(thread || it, ents);
        if (!c) continue;
        // The replies' first batch: usually a continuation item, sometimes a
        // "view replies" button somewhere under the replies.
        if (thread?.replies)
          c.repliesToken = tokenOf(find(thread.replies, "continuationItemRenderer")) || find(thread.replies, "continuationCommand")?.token || null;
        items.push(c);
      }
    }
    return { items, next, total, sorts };
  }

  // ─── Saving to YouTube playlists ───

  function readSaveTargets(res) {
    return findAll(res, "playlistAddToOptionRenderer")
      .filter((p) => p?.playlistId)
      .map((p) => ({
        id: p.playlistId,
        title: textOf(p.title),
        privacy: (p.privacy || "").replace(/^PRIVACY_/, "").toLowerCase(),
        contains: p.containsSelectedVideos === "ALL",
      }));
  }

  // ─── Network ───

  // The config for API calls comes with any page we fetch; keep the latest.
  let cfg = null;

  async function watchInfo(videoId) {
    const page = await ytData.fetchPage(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`);
    if (!page.data) throw new Error("Couldn't read the video's page");
    cfg = page.cfg;
    return { ...readWatch(page.data, videoId), related: ytData.relatedOf(page.data), signedIn: !!page.cfg.loggedIn };
  }
  const needCfg = async (videoId) => cfg || (await watchInfo(videoId), cfg);

  async function comments(token, videoId) {
    return readComments(await ytData.api(await needCfg(videoId), "next", { continuation: token }));
  }

  async function rate(videoId, kind) {
    const endpoint = kind === "like" ? "like/like" : kind === "dislike" ? "like/dislike" : "like/removelike";
    await ytData.api(await needCfg(videoId), endpoint, { target: { videoId } });
  }

  // Like or unlike a comment, with the action its data came with.
  async function rateComment(action, videoId) {
    if (!action) throw new Error("YouTube didn't send a like button for this comment");
    const res = await ytData.api(await needCfg(videoId), "comment/perform_comment_action", { actions: [action] });
    const st = find(res, "actionResults")?.[0]?.status;
    if (st && st !== "STATUS_SUCCEEDED") throw new Error("YouTube didn't take the like");
  }

  async function subscribe(channelId, on, videoId) {
    await ytData.api(await needCfg(videoId), on ? "subscription/subscribe" : "subscription/unsubscribe", { channelIds: [channelId] });
  }

  async function saveTargets(videoId) {
    const res = await ytData.api(await needCfg(videoId), "playlist/get_add_to_playlist", { videoIds: [videoId], excludeWatchLater: false });
    return readSaveTargets(res);
  }

  async function setSaved(playlistId, videoId, on) {
    const action = on ? { action: "ACTION_ADD_VIDEO", addedVideoId: videoId } : { action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID", removedVideoId: videoId };
    const res = await ytData.api(await needCfg(videoId), "browse/edit_playlist", { playlistId, actions: [action] });
    if (res.status && res.status !== "STATUS_SUCCEEDED") throw new Error("YouTube didn't save that");
  }

  return { readWatch, readComments, readSaveTargets, watchInfo, comments, rate, rateComment, subscribe, saveTargets, setSaved };
})();

if (typeof module !== "undefined") module.exports = ytWatch;
else self.ytWatch = ytWatch;
