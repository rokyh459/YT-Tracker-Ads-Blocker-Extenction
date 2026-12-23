// === Popup: what YouTube shows under the playing video ===
// Under the Player view's card: the channel (subscribe), like and dislike,
// save to your YouTube playlists or the extension's own, share, the player's
// settings (speed, quality, captions, audio only, sleep timer), the description, and the comments in
// a tab beside Up Next. Details come from the video's YouTube page
// (shared/yt-watch.js), signed in as you; the settings from the background
// player itself.

(() => {
  const { ICONS, el, $, send, toast, dragScroll } = window.pp;
  const fmtCount = (n) => (n == null || isNaN(n) ? "" : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n));
  // Exact up to a million (so a like or dislike visibly moves it), short after.
  const fmtExact = (n) =>
    n == null || isNaN(n)
      ? ""
      : n < 1e6
        ? new Intl.NumberFormat().format(n)
        : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 }).format(n);
  // Dislikes shorten from 100,000, to fit the room kept for them.
  const fmtDislikes = (n) => (n < 1e5 ? fmtExact(n) : fmtCount(n));
  // "1,234 subscribers" → 1234; rounded counts ("5.08M") aren't exact: null.
  const exactCount = (t) => {
    const m = String(t || "").match(/^\s*([\d.,\s\u00a0\u202f]+)(\S*)/);
    if (!m || /[a-z]/i.test(m[2].replace(/^(subscribers?|views?)$/i, ""))) return null;
    return +m[1].replace(/[^\d]/g, "") || null;
  };

  let videoId = null;   // what the panel shows
  let info = null;      // ytWatch.watchInfo() for it
  let dislikes = null;  // from Return YouTube Dislike, as it was on load
  let rated = null;     // like status on load: counts move relative to it
  let subbed = null;    // subscribed on load
  let status = null;    // the latest player status
  let built = false;
  let tab = popupState.keep("playerTab", () => tab) || "queue";
  const descOpen = popupState.keep("description", () => !!$("pw-desc")?.classList.contains("open"));
  const infoCache = new Map();

  // ─── Layout (built once, filled per video) ───
  function build() {
    if (built || !$("pp-info")) return;
    built = true;
    $("pp-info").innerHTML = `
      <div class="pp-ch">
        <button type="button" class="pp-ch-link" id="pw-ch-open" title="Open channel" disabled>
          <img class="pp-ch-pic" id="pw-ch-pic" alt="" referrerpolicy="no-referrer">
          <span class="pp-ch-text">
            <span class="pp-ch-title" id="pw-ch-name"></span>
            <span class="pp-ch-subs" id="pw-ch-subs"></span>
          </span>
        </button>
        <button class="pp-sub" id="pw-sub">Subscribe</button>
      </div>
      <div class="pp-chips">
        <div class="pp-rate">
          <button class="pp-chip" id="pw-like" title="I like this">${ICONS.thumbUp}<span id="pw-like-n"></span></button>
          <button class="pp-chip" id="pw-dislike" title="I dislike this">${ICONS.thumbDown}<span id="pw-dislike-n"></span></button>
        </div>
        <button class="pp-chip" id="pw-save" title="Save to a YouTube playlist">${ICONS.bookmark}<span>Save</span></button>
        <button class="pp-chip" id="pw-ours" title="Add to one of this extension's playlists">${ICONS.playlistAdd}<span>Playlist</span></button>
        <button class="pp-chip" id="pw-share" title="Copy the link">${ICONS.share}<span>Share</span></button>
        <button class="pp-chip square" id="pw-settings" title="Speed, quality, captions, audio only and sleep timer">${ICONS.gear}</button>
      </div>
      <div class="pp-settings hidden" id="pw-settings-panel"></div>
      <div class="pp-desc" id="pw-desc" tabindex="0">
        <div class="pp-desc-meta" id="pw-meta"></div>
        <div class="pp-desc-text" id="pw-desc-text"></div>
        <span class="pp-desc-more" id="pw-desc-more">more</span>
      </div>`;
    $("pp-tabs").innerHTML = `
      <button class="pp-tab active" data-tab="queue">Up Next</button>
      <button class="pp-tab" data-tab="comments">Comments <span class="pp-tab-n" id="pw-c-n"></span></button>`;

    dragScroll(document.querySelector(".pp-chips"));
    $("pw-like").onclick = () => rate("like");
    $("pw-dislike").onclick = () => rate("dislike");
    $("pw-sub").onclick = subscribeClick;
    $("pw-ch-open").onclick = () => {
      const ch = info?.channel;
      if (!ch?.id) return;
      window.pp.openChannel({ id: ch.id, name: ch.name, avatar: ch.avatar, handle: "", subs: ch.subscribers, subscribed: info.signedIn ? ch.subscribed : null });
    };
    $("pw-save").onclick = openSave;
    $("pw-ours").onclick = () => videoId && window.yttOpenPlaylistPicker?.(currentVideo());
    $("pw-share").onclick = share;
    $("pw-settings").onclick = toggleSettings;
    const desc = $("pw-desc");
    const expand = () => desc.classList.toggle("open");
    desc.addEventListener("click", (e) => !e.target.closest("a") && expand());
    desc.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), expand()));
    $("pp-tabs").addEventListener("click", (e) => {
      const b = e.target.closest(".pp-tab");
      if (b) setTab(b.dataset.tab);
    });
    // As they were when the popup closed.
    desc.classList.toggle("open", !!descOpen);
    setTab(tab);
  }

  const currentVideo = () => ({
    id: videoId,
    title: info?.title || status?.title || status?.current?.title || "",
    channel: info?.channel?.name || status?.channel || status?.current?.channel || "",
  });

  function setTab(name) {
    tab = name;
    $("pp-tabs").querySelectorAll(".pp-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    $("pp-queue-section").classList.toggle("tab-off", name !== "queue");
    $("pp-related-section").classList.toggle("tab-off", name !== "queue");
    $("pp-comments").classList.toggle("tab-off", name !== "comments");
    if (name === "comments") loadComments();
  }

  // ─── Details ───
  // Kept for the browser session too (the popup is a new page each time it
  // opens): a reopened popup shows them at once, then refreshes them quietly
  // so likes and subscriptions stay current.
  const STORE = "ytt_watch_info";
  const KEEP = 6;
  async function storedInfo(id) {
    try {
      return (await chrome.storage.session.get(STORE))[STORE]?.[id]?.info || null;
    } catch {
      return null;
    }
  }
  async function storeInfo(id, got) {
    try {
      const all = (await chrome.storage.session.get(STORE))[STORE] || {};
      all[id] = { at: Date.now(), info: got };
      const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP);
      await chrome.storage.session.set({ [STORE]: Object.fromEntries(keep) });
    } catch {}
  }

  // After a like or subscribe: what YouTube now says, for the next time the
  // popup opens (what's shown already has the change).
  function restoreLater(id) {
    setTimeout(() => {
      ytWatch.watchInfo(id).then((got) => {
        if (typeof infoCache.get(id)?.dislikes === "number") got.dislikes = infoCache.get(id).dislikes;
        storeInfo(id, got);
      }).catch(() => {});
    }, 1500);
  }

  async function load(id) {
    info = infoCache.get(id) || null;
    let fromStore = false;
    if (!info) {
      info = await storedInfo(id);
      if (videoId !== id) return;
      fromStore = !!info;
      if (info) infoCache.set(id, info);
    }
    if (info) {
      rated = info.likes.status;
      subbed = info.channel.subscribed;
    }
    render();
    if (info && !fromStore) return;
    try {
      const got = await ytWatch.watchInfo(id);
      infoCache.set(id, got);
      storeInfo(id, got);
      if (videoId === id) {
        info = got;
        rated = got.likes.status;
        subbed = got.channel.subscribed;
        render();
        if (tab === "comments") loadComments();
      }
    } catch (e) {
      // A failed refresh keeps what's shown.
      if (videoId === id && !fromStore) $("pw-meta").textContent = e.message || "Couldn't load the video's details";
    }
    // Dislikes come from Return YouTube Dislike (YouTube hides them). Kept
    // with the details, so a reopened popup has them at once too.
    if (typeof info?.dislikes === "number" && videoId === id) {
      dislikes = info.dislikes;
      paintLikes();
    }
    send({ action: "GET_DISLIKE_COUNT", videoId: id }).then((d) => {
      if (videoId === id && d && typeof d.dislikes === "number") {
        dislikes = d.dislikes;
        paintLikes();
        const cached = infoCache.get(id);
        if (cached) {
          cached.dislikes = d.dislikes;
          storeInfo(id, cached);
        }
      }
    });
  }

  function render() {
    const v = currentVideo();
    const ch = info?.channel || {};
    // The avatar's place is kept from the start (a grey circle until the
    // picture arrives), so nothing beside it moves when it does.
    const pic = $("pw-ch-pic");
    if (!ch.avatar) {
      pic.removeAttribute("src");
      pic.classList.remove("loaded");
    } else if (pic.getAttribute("src") !== ch.avatar) {
      pic.classList.remove("loaded");
      pic.onload = () => pic.classList.add("loaded");
      pic.src = ch.avatar;
    }
    $("pw-ch-name").textContent = ch.name || v.channel || "";
    $("pw-ch-open").disabled = !ch.id;
    paintSubCount();
    paintSub();
    paintLikes();
    const meta = [info?.views, info?.date].filter(Boolean).join(" · ");
    $("pw-meta").textContent = info ? meta : "Loading…";
    $("pw-desc-text").textContent = info ? info.description || "No description." : "";
    $("pw-desc").classList.toggle("empty", !!info && !info.description);
    $("pw-c-n").textContent = info?.commentCount || "";
    paintRelated();
  }

  // ─── Suggested videos (for a video played on its own) ───
  let relatedFor = null;
  function paintRelated() {
    const list = $("pp-related");
    if (!list) return;
    const key = info ? videoId : null;
    if (key === relatedFor && list.childElementCount) return;
    relatedFor = key;
    if (!info) return void list.replaceChildren(window.pp.messageRow("Loading suggestions…", true));
    const items = (info.related || []).slice(0, 20);
    list.replaceChildren(...(items.length ? items.map((v) => window.pp.videoRow(v)) : [window.pp.messageRow("No suggestions for this video.")]));
  }

  // ─── Like / dislike ───
  // Counts move with your choice, relative to what they were on load.
  const shift = (now, kind) => (now === kind ? 1 : 0) - (rated === kind ? 1 : 0);
  function paintLikes() {
    const l = info?.likes || { status: "none", count: "", countLiked: "", total: null };
    $("pw-like").classList.toggle("on", l.status === "like");
    $("pw-dislike").classList.toggle("on", l.status === "dislike");
    const likeText = l.total != null ? fmtExact(l.total - (rated === "like" ? 1 : 0) + (l.status === "like" ? 1 : 0)) : l.status === "like" ? l.countLiked : l.count;
    $("pw-like-n").textContent = info ? likeText || "Like" : "–";
    $("pw-dislike-n").textContent = dislikes == null ? "–" : fmtDislikes(Math.max(0, dislikes + shift(l.status, "dislike")));
  }
  function paintSubCount() {
    const ch = info?.channel || {};
    const exact = exactCount(ch.subscribers);
    const delta = (ch.subscribed ? 1 : 0) - (subbed ? 1 : 0);
    $("pw-ch-subs").textContent = exact != null ? `${fmtExact(exact + delta)} subscriber${exact + delta === 1 ? "" : "s"}` : ch.subscribers || "";
  }
  const needSignIn = () => {
    if (info && !info.signedIn) {
      toast("Sign in first", "Sign in to YouTube in this browser to do that", ICONS.close);
      return true;
    }
    return false;
  };
  async function rate(kind) {
    if (!info || needSignIn()) return;
    const id = videoId;
    const before = info.likes.status;
    const next = before === kind ? "none" : kind;
    info.likes.status = next;
    paintLikes();
    try {
      await ytWatch.rate(id, next === "none" ? "remove" : next);
      restoreLater(id);
    } catch (e) {
      if (videoId === id) {
        info.likes.status = before;
        paintLikes();
      }
      toast("Couldn't do that", e.message, ICONS.close);
    }
  }

  // ─── Subscribe ───
  let unsubArmed = 0;
  function paintSub() {
    paintSubCount();
    const b = $("pw-sub");
    const on = !!info?.channel?.subscribed;
    b.classList.toggle("on", on);
    b.classList.toggle("armed", !!unsubArmed);
    b.textContent = unsubArmed ? "Unsubscribe?" : on ? "Subscribed" : "Subscribe";
    b.disabled = !info?.channel?.id;
  }
  async function subscribeClick() {
    if (!info?.channel?.id || needSignIn()) return;
    const ch = info.channel;
    // Unsubscribing asks once more, like YouTube does.
    if (ch.subscribed && !unsubArmed) {
      unsubArmed = setTimeout(() => ((unsubArmed = 0), paintSub()), 3000);
      return paintSub();
    }
    clearTimeout(unsubArmed);
    unsubArmed = 0;
    const want = !ch.subscribed;
    ch.subscribed = want;
    paintSub();
    try {
      await ytWatch.subscribe(ch.id, want, videoId);
      restoreLater(videoId);
      window.pp.subscriptionChanged({ id: ch.id, name: ch.name, avatar: ch.avatar, handle: "", subs: ch.subscribers }, want);
      toast(want ? "Subscribed" : "Unsubscribed", ch.name, want ? ICONS.check : ICONS.close);
    } catch (e) {
      ch.subscribed = !want;
      paintSub();
      toast("Couldn't do that", e.message, ICONS.close);
    }
  }

  // Subscribed or unsubscribed on the channel's page: the same here.
  document.addEventListener("pp-subscription", (e) => {
    const { channel, on } = e.detail;
    for (const i of new Set([...infoCache.values(), info])) if (i?.channel?.id === channel.id) i.channel.subscribed = on;
    if (built && info?.channel?.id === channel.id) paintSub();
  });

  // ─── Share ───
  async function share() {
    if (!videoId) return;
    const t = Math.floor(status?.currentTime || 0);
    const url = `https://youtu.be/${videoId}${t > 5 ? `?t=${t}` : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied", t > 5 ? "Starts where you are now" : url, ICONS.link);
    } catch {
      toast("Couldn't copy", url, ICONS.close);
    }
  }

  // ─── Save to a YouTube playlist ───
  async function openSave() {
    if (!videoId || needSignIn() || typeof yttPlDialog !== "function") return;
    const id = videoId;
    const { box, close } = yttPlDialog(
      "ytt-pl-picker pw-save-dialog",
      `<div class="ytt-pl-head">
         <h2 class="stats-modal-title">Save to YouTube</h2>
         <button class="ytt-pl-x" title="Close">${ICONS.close}</button>
       </div>
       <div class="ytt-pl-scroll"><ul class="ytt-pl-options"><li class="ytt-pl-empty">Loading your playlists…</li></ul></div>
       <div class="ytt-pl-foot"><button class="modal-btn secondary ytt-pl-done" type="button">Done</button></div>`,
    );
    box.querySelector(".ytt-pl-x").onclick = close;
    box.querySelector(".ytt-pl-done").onclick = close;
    const list = box.querySelector(".ytt-pl-options");
    let targets;
    try {
      targets = await ytWatch.saveTargets(id);
    } catch (e) {
      list.innerHTML = "";
      list.append(el("li", "ytt-pl-empty", e.message || "Couldn't load your playlists"));
      return;
    }
    if (!targets.length) {
      list.innerHTML = "";
      list.append(el("li", "ytt-pl-empty", "No playlists found on your YouTube account"));
      return;
    }
    list.replaceChildren(
      ...targets.map((t) => {
        const li = el("li", "ytt-pl-option");
        li.innerHTML = `
          <span class="ytt-pl-art">${t.id === "WL" ? ICONS.bookmark : ICONS.playlists}</span>
          <span class="ytt-pl-text"><span class="ytt-pl-name"></span><span class="ytt-pl-count"></span></span>
          <span class="ytt-pl-box">${ICONS.check}</span>`;
        li.querySelector(".ytt-pl-name").textContent = t.title;
        li.querySelector(".ytt-pl-count").textContent = t.privacy ? t.privacy[0].toUpperCase() + t.privacy.slice(1) : "";
        li.setAttribute("role", "checkbox");
        li.tabIndex = 0;
        const paint = () => {
          li.classList.toggle("on", t.contains);
          li.setAttribute("aria-checked", t.contains);
        };
        paint();
        const toggle = async () => {
          if (li.classList.contains("busy")) return;
          li.classList.add("busy");
          t.contains = !t.contains;
          paint();
          try {
            await ytWatch.setSaved(t.id, id, t.contains);
          } catch (e) {
            t.contains = !t.contains;
            paint();
            toast("Couldn't save", e.message, ICONS.close);
          }
          li.classList.remove("busy");
        };
        li.addEventListener("click", toggle);
        li.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle()));
        return li;
      }),
    );
  }

  // ─── Settings: speed, quality, captions, audio only, sleep timer ───
  // A menu like YouTube's: one row per setting with its current value; a row
  // opens a page listing the choices (the current one ticked).
  const QUALITY = { hd2160: "2160p", hd1440: "1440p", hd1080: "1080p", hd720: "720p", large: "480p", medium: "360p", small: "240p", tiny: "144p", auto: "Auto" };
  const sv = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SET_ICONS = {
    speed: sv('<path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>'),
    quality: sv('<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'),
    captions: sv('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>'),
    translate: sv('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>'),
    sleep: sv('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    audio: sv('<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'),
    next: sv('<polyline points="9 18 15 12 9 6"/>'),
    back: sv('<polyline points="15 18 9 12 15 6"/>'),
    tick: sv('<polyline points="20 6 9 17 4 12"/>'),
  };
  let settingsPage = null; // null (the menu) | "speed" | "quality" | "captions" | "translate" | "sleep"
  let paintedOptions = "";
  function toggleSettings() {
    const panel = $("pw-settings-panel");
    const open = panel.classList.toggle("hidden") === false;
    $("pw-settings").classList.toggle("on", open);
    settingsPage = null;
    paintedOptions = "";
    if (open) paintSettings();
  }
  const capName = (c) => (c.auto && !/auto/i.test(c.name) ? `${c.name} (auto-generated)` : c.name);
  const sleepLeft = () => (status?.sleep?.at ? Math.max(1, Math.ceil((status.sleep.at - Date.now()) / 60000)) : 0);
  const sleepText = () => (status?.sleep?.end ? "End of video" : sleepLeft() ? `${sleepLeft()} min left` : "Off");
  // The choices on each page: { label, on, cmd }.
  function choices(page, o) {
    if (page === "sleep")
      return [
        { label: "Off", on: !status?.sleep, cmd: { action: "PLAYER_SLEEP" } },
        ...[10, 20, 30, 45, 60, 90].map((m) => ({ label: `${m} minutes`, on: false, cmd: { action: "PLAYER_SLEEP", minutes: m } })),
        { label: "End of video", on: !!status?.sleep?.end, cmd: { action: "PLAYER_SLEEP", end: true } },
      ];
    if (page === "speed")
      return o.rates.map((r) => ({ label: r === 1 ? "Normal" : `${r}×`, on: Math.abs(o.rate - r) < 0.01, cmd: { cmd: "set-rate", rate: r } }));
    if (page === "quality") {
      const qs = o.qualities.filter((q) => QUALITY[q]);
      return qs.map((q) => ({ label: QUALITY[q], on: q === o.quality || (q === "auto" && !qs.includes(o.quality)), cmd: { cmd: "set-quality", quality: q } }));
    }
    if (page === "captions")
      return [
        { label: "Off", on: !o.caption, cmd: { cmd: "set-captions", key: "" } },
        ...o.captions.map((c) => ({ label: capName(c), on: c.key === o.caption, cmd: { cmd: "set-captions", key: c.key, translate: o.translation || "" } })),
      ];
    if (page === "translate")
      return [
        { label: "Off", on: !o.translation, cmd: { cmd: "set-captions", key: o.caption, translate: "" } },
        ...o.translations.map((l) => ({ label: l.name, on: l.code === o.translation, cmd: { cmd: "set-captions", key: o.caption, translate: l.code } })),
      ];
    return [];
  }
  function toggleAudioOnly() {
    playbackSettings.audioOnly = !playbackSettings.audioOnly;
    savePlaybackSettings();
    paintSettings(true);
    window.pp.refreshPlayer();
  }
  function paintSettings(force = false) {
    const panel = $("pw-settings-panel");
    if (!panel || panel.classList.contains("hidden")) return;
    const o = status?.options;
    // Only when something changed: status arrives every second.
    const key = JSON.stringify([settingsPage, o || null, sleepText(), playbackSettings.audioOnly]);
    if (!force && key === paintedOptions) return;
    paintedOptions = key;
    if (!o) {
      panel.innerHTML = `<div class="pp-set-empty">The player's settings show up once the video has loaded.</div>`;
      return;
    }
    const go = (page) => {
      settingsPage = page;
      paintSettings(true);
    };
    if (!settingsPage) {
      const cap = o.captions.find((c) => c.key === o.caption);
      const rows = [
        ["speed", "Playback speed", o.rate === 1 ? "Normal" : `${o.rate}×`],
        o.qualities.some((q) => QUALITY[q]) && ["quality", "Quality", QUALITY[o.quality] || "Auto"],
        ["captions", "Captions", cap ? capName(cap) : o.captions.length ? "Off" : "None"],
        o.caption && o.translations?.length && ["translate", "Auto-translate", o.translations.find((l) => l.code === o.translation)?.name || "Off"],
        ["audio", "Audio only", playbackSettings.audioOnly ? "On" : "Off"],
        ["sleep", "Sleep timer", sleepText()],
      ].filter(Boolean);
      panel.replaceChildren(
        ...rows.map(([page, label, value]) => {
          const b = el("button", "pp-set-row");
          b.innerHTML = `<span class="pp-set-icon">${SET_ICONS[page]}</span><span class="pp-set-name"></span><span class="pp-set-value"></span><span class="pp-set-go">${SET_ICONS.next}</span>`;
          b.querySelector(".pp-set-name").textContent = label;
          b.querySelector(".pp-set-value").textContent = value;
          b.disabled = page === "captions" && !o.captions.length;
          b.onclick = () => (page === "audio" ? toggleAudioOnly() : go(page));
          return b;
        }),
      );
      return;
    }
    const titles = { sleep: "Sleep timer", speed: "Playback speed", quality: "Quality", captions: "Captions", translate: "Auto-translate" };
    const head = el("button", "pp-set-back");
    head.innerHTML = `${SET_ICONS.back}<span></span>`;
    head.querySelector("span").textContent = titles[settingsPage];
    head.onclick = () => go(null);
    const list = el("div", "pp-set-list");
    const items = choices(settingsPage, o).map((c) => {
      const b = el("button", `pp-set-choice${c.on ? " on" : ""}`);
      b.innerHTML = `<span class="pp-set-tick">${c.on ? SET_ICONS.tick : ""}</span><span class="pp-set-label-text"></span>`;
      b.querySelector(".pp-set-label-text").textContent = c.label;
      b.dataset.name = c.label.toLowerCase();
      b.onclick = () => {
        send({ action: "PLAYER_CMD", ...c.cmd }).then(() => setTimeout(() => window.pp.refreshPlayer(), 300));
        go(null); // back to the menu, like YouTube
      };
      return b;
    });
    list.append(...items);
    const parts = [head];
    // A long list (languages) gets a search box.
    if (items.length > 12) {
      const q = el("input", "settings-text-input pp-set-search");
      q.type = "search";
      q.placeholder = "Search languages";
      q.addEventListener("input", () => {
        const t = q.value.trim().toLowerCase();
        items.forEach((b) => b.classList.toggle("hidden", !!t && !b.dataset.name.includes(t)));
      });
      parts.push(q);
      setTimeout(() => q.focus(), 0);
    }
    parts.push(list);
    panel.replaceChildren(...parts);
    list.querySelector(".pp-set-choice.on")?.scrollIntoView({ block: "nearest" });
  }

  // ─── Comments ───
  const comments = { forVideo: null, token: null, loading: false, done: false };
  function commentEl(c, isReply = false) {
    const li = el("li", `pp-cm${isReply ? " reply" : ""}`);
    const pic = el("img", "pp-cm-pic");
    pic.alt = "";
    pic.loading = "lazy";
    pic.referrerPolicy = "no-referrer";
    if (c.avatar) pic.src = c.avatar;
    const body = el("div", "pp-cm-body");
    const head = el("div", "pp-cm-head");
    head.append(el("span", `pp-cm-author${c.isCreator ? " creator" : ""}`, c.author), el("span", "pp-cm-time", c.time));
    const text = el("div", "pp-cm-text");
    for (const p of c.parts?.length ? c.parts : [{ text: c.text }]) {
      if (p.img) {
        const img = el("img", "pp-cm-emoji");
        img.src = p.img;
        img.alt = img.title = p.alt || "";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        text.append(img);
      } else if (p.seek != null) {
        const a = el("a", "pp-cm-link", p.text);
        a.href = "#";
        a.title = "Jump there";
        a.onclick = (e) => {
          e.preventDefault();
          send({ action: "PLAYER_CMD", cmd: "seek", time: p.seek }).then(() => window.pp.refreshPlayer());
        };
        text.append(a);
      } else if (p.url) {
        // A long web address is shortened, as YouTube does; the whole of it
        // shows on hover.
        const isAddress = /^(https?:\/\/|www\.)/i.test(p.text || "");
        const label = isAddress && p.text.length > 40 ? `${p.text.replace(/^https?:\/\/(www\.)?/i, "").slice(0, 36)}…` : p.text;
        const a = el("a", `pp-cm-link${isAddress ? " url" : ""}`, label);
        a.href = p.url;
        a.title = p.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        if (isAddress) a.insertAdjacentHTML("beforeend", ICONS.external);
        text.append(a);
      } else text.append(document.createTextNode(p.text || ""));
    }
    // Like: a button when YouTube sent the action (signed in), else the count.
    const foot = el("div", "pp-cm-foot");
    const canLike = !!(c.likeAction || c.unlikeAction);
    const like = el(canLike ? "button" : "span", "pp-cm-like");
    like.innerHTML = ICONS.thumbUp;
    const n = el("span", "", "");
    like.append(n);
    let liked = !!c.liked;
    // YouTube's counts are text ("1.2K"): only a plain number can move by
    // one. Newer data gives the count without your like (likesLiked is the
    // one with it); older data's count includes it.
    const base = (() => {
      const plain = String(c.likes || "").trim();
      if (!/^\d+$/.test(plain)) return null;
      return +plain - (liked && !c.likesLiked ? 1 : 0);
    })();
    const paint = () => {
      like.classList.toggle("on", liked);
      n.textContent = base != null ? String(base + (liked ? 1 : 0) || "") : (liked && c.likesLiked) || c.likes || "";
      if (canLike) like.title = liked ? "Unlike" : "Like";
    };
    paint();
    if (canLike) {
      like.onclick = async () => {
        const action = liked ? c.unlikeAction : c.likeAction;
        if (!action) return;
        liked = !liked; // at once; put back if YouTube refuses
        paint();
        like.disabled = true;
        try {
          await ytWatch.rateComment(action, comments.forVideo);
        } catch (e) {
          liked = !liked;
          paint();
          toast("Couldn't like the comment", e.message || "Try again", ICONS.close);
        }
        like.disabled = false;
      };
    }
    foot.append(like);
    body.append(head, text, foot);
    if (!isReply && c.repliesToken) {
      const btn = el("button", "pp-cm-replies");
      btn.innerHTML = ICONS.chevron;
      const n = c.repliesText || (c.replies ? String(c.replies) : "");
      btn.append(el("span", "", n ? `${n} ${n === "1" ? "reply" : "replies"}` : "Replies"));
      const sub = el("ul", "pp-cm-sub hidden");
      let token = c.repliesToken;
      let loaded = false;
      const more = el("button", "pp-cm-more hidden", "Show more replies");
      const fetchReplies = async () => {
        if (!token) return;
        more.disabled = btn.disabled = true;
        try {
          // A batch can come back with only the link to the next one.
          let r;
          for (let i = 0; i < 3; i++) {
            r = await ytWatch.comments(token, comments.forVideo);
            token = r.next;
            if (r.items.length || !token) break;
          }
          sub.append(...r.items.map((x) => commentEl(x, true)));
          if (!sub.childElementCount) sub.append(el("li", "pp-cm-note", "YouTube didn't send these replies."));
        } catch (e) {
          sub.append(el("li", "pp-cm-note", e.message || "Couldn't load replies"));
          token = null;
        }
        more.disabled = btn.disabled = false;
        more.classList.toggle("hidden", !token);
      };
      btn.onclick = async () => {
        const open = sub.classList.toggle("hidden") === false;
        btn.classList.toggle("open", open);
        if (open && !loaded) {
          loaded = true;
          await fetchReplies();
        }
        more.classList.toggle("hidden", !open || !token);
      };
      more.onclick = fetchReplies;
      body.append(btn, sub, more);
    }
    li.append(pic, body);
    return li;
  }

  function resetComments() {
    Object.assign(comments, { forVideo: null, token: null, loading: false, done: false });
    const box = $("pp-comments");
    if (box) box.replaceChildren();
  }

  async function loadComments() {
    const box = $("pp-comments");
    if (!box || !info || comments.loading || comments.done) return;
    if (comments.forVideo !== videoId) {
      resetComments();
      comments.forVideo = videoId;
      comments.token = info.commentsToken;
      box.append(el("div", "pp-cm-head-row"), el("ul", "pp-cm-list"), el("div", "pp-cm-status"));
    }
    const list = box.querySelector(".pp-cm-list");
    const statusEl = box.querySelector(".pp-cm-status");
    if (!comments.token) {
      comments.done = true;
      statusEl.textContent = list.childElementCount ? "" : "Comments are turned off, or there are none yet.";
      return;
    }
    comments.loading = true;
    statusEl.textContent = "Loading comments…";
    const id = comments.forVideo;
    try {
      const r = await ytWatch.comments(comments.token, id);
      if (comments.forVideo !== id) return;
      if (r.total) $("pw-c-n").textContent = r.total.replace(/\s*comments?/i, "");
      if (r.sorts.length && !box.querySelector(".pp-cm-sort")) paintSorts(box.querySelector(".pp-cm-head-row"), r.sorts);
      list.append(...r.items.map((c) => commentEl(c)));
      comments.token = r.next;
      comments.done = !r.next;
      statusEl.textContent = comments.done ? (list.childElementCount ? "" : "No comments yet.") : "";
    } catch (e) {
      statusEl.textContent = e.message || "Couldn't load comments";
      comments.done = true;
    } finally {
      comments.loading = false;
    }
    maybeMore();
  }

  function paintSorts(row, sorts) {
    const wrap = el("div", "pp-cm-sort");
    for (const s of sorts) {
      const b = el("button", `pp-sort${s.selected ? " on" : ""}`, s.title);
      b.onclick = () => {
        if (b.classList.contains("on")) return;
        wrap.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        $("pp-comments").querySelector(".pp-cm-list").replaceChildren();
        Object.assign(comments, { token: s.token, done: false, loading: false });
        loadComments();
      };
      wrap.append(b);
    }
    row.append(wrap);
  }

  // More comments as you scroll near the end.
  function maybeMore() {
    const pane = window.pp.pane;
    if (!pane || tab !== "comments" || comments.loading || comments.done || !window.pp.isActive("player")) return;
    if (pane.scrollHeight - pane.scrollTop - pane.clientHeight < 400) loadComments();
  }

  // ─── Following the player ───
  document.addEventListener("pp-player-status", (e) => {
    status = e.detail;
    build();
    if (!built) return;
    const id = status.active ? status.videoId || status.current?.id || null : null;
    $("pp-info").classList.toggle("hidden", !id);
    $("pp-tabs").classList.toggle("hidden", !id);
    if (!id) {
      videoId = null;
      setTab("queue");
      return;
    }
    if (id !== videoId) {
      videoId = id;
      info = null;
      resetComments();
      dislikes = rated = subbed = null;
      $("pw-like-n").textContent = "–";
      $("pw-dislike-n").textContent = "–";
      $("pw-settings-panel").classList.add("hidden");
      $("pw-settings").classList.remove("on");
      load(id);
    }
    paintSettings();
  });
  document.addEventListener("scroll", maybeMore, { capture: true, passive: true });
})();
