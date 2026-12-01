// === Reading YouTube's own page data (no API key) ===
// Shared by the popup (Browse feed, search) and the background (saving
// YouTube playlists). A page's first batch comes from the ytInitialData in its
// HTML; later batches from YouTube's internal API (youtubei) with the
// continuation token the previous batch ended with, like youtube.com does.

const ytData = (() => {
  const textOf = (t) =>
    !t ? "" : typeof t === "string" ? t : t.simpleText || t.content || (t.runs || []).map((r) => r.text).join("");

  // Videos in a chunk of page data, skipping ids already in `seen`.
  function collectVideos(root, seen = new Set()) {
    const out = [];
    const add = (v) => {
      if (!v.id || seen.has(v.id)) return;
      seen.add(v.id);
      out.push(v);
    };
    (function walk(o) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) return o.forEach(walk);
      // Search results, channel pages, playlists (and the watch page's list).
      const vr = o.videoRenderer || o.playlistVideoRenderer || o.playlistPanelVideoRenderer;
      if (vr?.videoId) {
        add({
          id: vr.videoId,
          title: textOf(vr.title),
          channel: textOf(vr.ownerText || vr.shortBylineText || vr.longBylineText),
          length: textOf(vr.lengthText),
          extra: [textOf(vr.shortViewCountText || vr.viewCountText), textOf(vr.publishedTimeText)].filter(Boolean).join(" · "),
        });
        return;
      }
      // Home feed and newer layouts.
      const lv = o.lockupViewModel;
      if (lv?.contentId && lv.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
        const md = lv.metadata?.lockupMetadataViewModel;
        const rows = md?.metadata?.contentMetadataViewModel?.metadataRows || [];
        const badge = JSON.stringify(lv.contentImage || {}).match(/"text":"(\d+(?::\d+)+)"/);
        // Usually two lines: channel, then views · date. On a channel's own
        // page there's only the second, and some layouts put the views first,
        // so the channel is the first part that isn't a count or a date.
        const parts = (row) => (row?.metadataParts || []).map((p) => textOf(p.text)).filter(Boolean);
        const all = rows.flatMap(parts);
        const isStat = (t) =>
          /^[\d.,]+\s*[KMB]?(\s+(views?|watching|subscribers?))?$/i.test(t) ||
          /\b(views?|watching|waiting)\b|\bago$|^(Streamed|Premiered?|Scheduled|Updated)\b/i.test(t);
        const channel = all.find((t) => !isStat(t)) || "";
        add({
          id: lv.contentId,
          title: textOf(md?.title),
          channel,
          length: badge?.[1] || "",
          extra: all.filter((t) => t !== channel).join(" · "),
        });
        return;
      }
      Object.values(o).forEach(walk);
    })(root);
    return out;
  }

  // The token for the next batch: the last "load more" item in this chunk.
  function nextToken(root) {
    let token = null;
    (function walk(o) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) return o.forEach(walk);
      const ci = o.continuationItemRenderer;
      if (ci) {
        const t =
          ci.continuationEndpoint?.continuationCommand?.token ||
          ci.button?.buttonRenderer?.command?.continuationCommand?.token;
        if (t) token = t;
        return;
      }
      // Newer layout (playlists, some feeds).
      const cv = o.continuationItemViewModel;
      if (cv) {
        const t = cv.continuationCommand?.innertubeCommand?.continuationCommand?.token || cv.continuationCommand?.token;
        if (t) token = t;
        return;
      }
      Object.values(o).forEach(walk);
    })(root);
    return token;
  }

  // The JSON object at `"key":` in the page source (ytcfg fields).
  function jsonAfter(html, key) {
    const start = html.indexOf(`"${key}":{`);
    if (start < 0) return null;
    let j = start + key.length + 3, depth = 0, inStr = false;
    const from = j;
    for (; j < html.length; j++) {
      const c = html[j];
      if (inStr) { if (c === "\\") j++; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) break;
    }
    try { return JSON.parse(html.slice(from, j + 1)); } catch { return null; }
  }

  // Fetch a youtube.com page: its initial data and the client config needed
  // to ask for more.
  async function fetchPage(url) {
    const html = await (await fetch(url, { credentials: "include", cache: "no-store" })).text();
    const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    return {
      data: m ? JSON.parse(m[1]) : null,
      cfg: {
        key: html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1],
        context: jsonAfter(html, "INNERTUBE_CONTEXT"),
        authUser: html.match(/"SESSION_INDEX":"?(\d+)/)?.[1] || "0",
        clientName: html.match(/"INNERTUBE_CONTEXT_CLIENT_NAME":(\d+)/)?.[1] || "1",
        clientVersion: html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || "",
        loggedIn: /"LOGGED_IN":true/.test(html),
      },
    };
  }

  // Signed-in requests carry a SAPISIDHASH made from the SAPISID cookie, as
  // youtube.com's own scripts do. Without it later batches come back logged
  // out (generic recommendations, no private playlists).
  async function authHeader() {
    const c = await chrome.cookies?.get({ url: "https://www.youtube.com", name: "SAPISID" }).catch(() => null);
    if (!c) return null;
    const ts = Math.floor(Date.now() / 1000);
    const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`${ts} ${c.value} https://www.youtube.com`));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `SAPISIDHASH ${ts}_${hex}`;
  }

  // A signed-in call to YouTube's internal API (youtubei/v1/<endpoint>).
  async function api(cfg, endpoint, body) {
    if (!cfg?.key || !cfg.context) throw new Error("YouTube didn't send what's needed to ask for this");
    const headers = {
      "Content-Type": "application/json",
      "X-Origin": "https://www.youtube.com",
      "X-Goog-AuthUser": cfg.authUser,
      "X-Youtube-Client-Name": cfg.clientName,
      "X-Youtube-Client-Version": cfg.clientVersion,
    };
    const auth = await authHeader();
    if (auth) headers.Authorization = auth;
    const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?key=${cfg.key}&prettyPrint=false`, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ context: cfg.context, ...body }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error?.message || `YouTube said no (${res.status})`);
    return json;
  }

  // The next batch after `token` (endpoint: "browse" or "search").
  async function fetchMore(cfg, endpoint, token) {
    if (!token) throw new Error("Nothing more to load");
    return api(cfg, endpoint, { continuation: token });
  }

  // The playlist id in a YouTube URL (or a bare id).
  function playlistIdFrom(text) {
    const s = String(text || "").trim();
    const m = s.match(/[?&]list=([\w-]+)/);
    if (m) return m[1];
    return /^(PL|OL|UU|FL|LL|RD)[\w-]{10,}$/.test(s) ? s : null;
  }

  // Every video in a YouTube playlist, with its title.
  async function fetchPlaylist(listId, maxPages = 60) {
    const { data, cfg } = await fetchPage(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`);
    if (!data) throw new Error("Couldn't read the playlist");
    const title =
      data.metadata?.playlistMetadataRenderer?.title ||
      textOf(data.header?.playlistHeaderRenderer?.title) ||
      textOf(data.header?.pageHeaderRenderer?.pageTitle) ||
      "YouTube playlist";
    const seen = new Set();
    const videos = collectVideos(data.contents || data, seen);
    let token = nextToken(data.contents || data);
    for (let i = 0; token && i < maxPages; i++) {
      const more = await fetchMore(cfg, "browse", token);
      videos.push(...collectVideos(more, seen));
      token = nextToken(more);
    }
    if (!videos.length) throw new Error("This playlist is empty or private");
    return { title, videos };
  }

  // Channels in a chunk of page data (the subscriptions list).
  function collectChannels(root, seen = new Set()) {
    const out = [];
    (function walk(o) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) return o.forEach(walk);
      const c = o.channelRenderer || o.gridChannelRenderer;
      if (c?.channelId) {
        if (!seen.has(c.channelId)) {
          seen.add(c.channelId);
          let avatar = c.thumbnail?.thumbnails?.at(-1)?.url || "";
          if (avatar.startsWith("//")) avatar = "https:" + avatar;
          // In the current layout subscriberCountText holds the @handle and
          // videoCountText the subscriber count.
          const texts = [textOf(c.subscriberCountText), textOf(c.videoCountText)].filter(Boolean);
          out.push({
            id: c.channelId,
            name: textOf(c.title),
            avatar,
            handle: texts.find((t) => t.startsWith("@")) || "",
            subs: texts.find((t) => !t.startsWith("@")) || "",
          });
        }
        return;
      }
      Object.values(o).forEach(walk);
    })(root);
    return out;
  }

  // Every channel the signed-in user subscribes to, A to Z.
  async function fetchSubscriptions(maxPages = 40) {
    const { data, cfg } = await fetchPage("https://www.youtube.com/feed/channels");
    if (!cfg.loggedIn) throw new Error("Sign in to YouTube to see your subscriptions");
    if (!data) throw new Error("Couldn't read your subscriptions");
    const seen = new Set();
    const channels = collectChannels(data.contents || data, seen);
    let token = nextToken(data.contents || data);
    for (let i = 0; token && i < maxPages; i++) {
      const more = await fetchMore(cfg, "browse", token);
      channels.push(...collectChannels(more, seen));
      token = nextToken(more);
    }
    return channels.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }

  return {
    textOf, collectVideos, collectChannels, nextToken, jsonAfter, fetchPage, fetchMore, api,
    playlistIdFrom, fetchPlaylist, fetchSubscriptions,
  };
})();

if (typeof self !== "undefined") self.ytData = ytData;
