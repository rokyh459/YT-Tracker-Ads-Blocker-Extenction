// === Extension popup: Browse + Player, added to the side sheet ===
// popup-bootstrap.js mounts the real side sheet; this file adds two header
// buttons (Browse, Player) and their views, built from the sheet's own
// components (list-search-bar, history-item, header-pill-btn, section-header).

(() => {
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => ({}));

  const svg = (body) =>
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const ICONS = {
    search: svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
    music: svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    close: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    headphones: svg('<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'),
    play: svg('<polygon points="6 3 20 12 6 21 6 3" fill="currentColor"/>'),
    pause: svg('<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>'),
    tv: svg('<rect x="2" y="4" width="20" height="14" rx="2"/><polygon points="10 8 15 11 10 14 10 8" fill="currentColor"/>'),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    check: svg('<polyline points="20 6 9 17 4 12"/>'),
    skipBack: svg('<polygon points="19 20 9 12 19 4 19 20" fill="currentColor"/><line x1="5" y1="19" x2="5" y2="5"/>'),
    skipFwd: svg('<polygon points="5 4 15 12 5 20 5 4" fill="currentColor"/><line x1="19" y1="5" x2="19" y2="19"/>'),
    rewind: svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'),
    forward: svg('<path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
    volume: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>'),
    queue: svg('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="15" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  };

  const VIEWS_HTML = `
    <section class="popup-view" data-view="browse">
      <form id="pp-search-form" class="list-search-bar">
        <span class="list-search-icon">${ICONS.search}</span>
        <input id="pp-search-input" class="list-search-input" type="text" placeholder="Search YouTube..." autocomplete="off" spellcheck="false">
        <button type="button" id="pp-search-clear" class="list-search-clear" title="Clear search" style="display:none">${ICONS.close}</button>
      </form>
      <div id="pp-watch" class="popup-watch hidden">
        <div class="popup-embed"><iframe id="pp-embed" allow="autoplay; encrypted-media; picture-in-picture; fullscreen"></iframe></div>
        <div class="popup-pill-row">
          <button class="header-pill-btn" id="pp-embed-audio">Continue as audio</button>
          <button class="header-pill-btn muted" id="pp-embed-close">Close</button>
        </div>
      </div>
      <div class="video-list-container">
        <div class="history-header-row"><h3 id="pp-results-title">Recommended</h3></div>
        <ul id="pp-results" class="popup-list"></ul>
      </div>
    </section>

    <section class="popup-view" data-view="player">
      <div id="pp-empty" class="popup-empty">
        <span class="section-icon big">${ICONS.music}</span>
        <p>Nothing playing</p>
        <span>Pick a video in Browse, or any video in your history, to play it in the background. It keeps playing with this popup closed.</span>
      </div>
      <div id="pp-now" class="popup-now hidden">
        <div class="popup-now-art"><img id="pp-thumb" alt=""><span class="popup-live">Background</span></div>
        <div class="popup-now-meta">
          <span id="pp-title" class="video-title"></span>
          <span id="pp-channel" class="video-channel"></span>
        </div>
        <div id="pp-progress" class="progress-bar-container popup-seek"><div id="pp-fill" class="progress-bar-fill" style="width:0%"></div></div>
        <div class="video-meta popup-times"><span id="pp-cur" class="time-readout">0:00</span><span id="pp-dur" class="time-readout">0:00</span></div>
        <div class="popup-controls">
          <button class="ctrl-btn" id="pp-prev" title="Previous">${ICONS.skipBack}</button>
          <button class="ctrl-btn" id="pp-back" title="Back 10s">${ICONS.rewind}</button>
          <button class="ctrl-btn main" id="pp-toggle" title="Play / Pause (Ctrl+Shift+9)">${ICONS.play}</button>
          <button class="ctrl-btn" id="pp-fwd" title="Forward 10s">${ICONS.forward}</button>
          <button class="ctrl-btn" id="pp-next" title="Next">${ICONS.skipFwd}</button>
        </div>
        <div class="popup-volume">${ICONS.volume}<input id="pp-vol" type="range" min="0" max="1" step="0.05"></div>
        <div class="popup-pill-row">
          <button class="header-pill-btn" id="pp-show">Open on YouTube</button>
          <button class="header-pill-btn muted" id="pp-stop">Stop</button>
        </div>
      </div>
      <div class="analytics-section">
        <div class="section-header">
          <div class="header-main"><span class="section-icon">${ICONS.queue}</span><h3>Up Next</h3></div>
          <span id="pp-count" class="header-period-tag">0</span>
        </div>
        <ul id="pp-queue" class="popup-list"></ul>
      </div>
    </section>`;

  // ─── Helpers ───
  const fmtClock = (s) => {
    s = Math.floor(s || 0);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(sec).padStart(2, "0")}`;
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const $ = (id) => document.getElementById(id);
  const toast = (eyebrow, message, icon = ICONS.check) => {
    if (typeof window.showActionToast === "function") window.showActionToast({ eyebrow, message, icon, duration: 1800 });
  };
  function iconBtn(icon, title, onClick, extra = "") {
    const b = el("button", `delete-video-btn ${extra}`);
    b.innerHTML = ICONS[icon];
    b.title = title;
    b.addEventListener("click", (e) => { e.stopPropagation(); onClick(b); });
    return b;
  }
  function messageRow(text, spinner) {
    const li = el("li", spinner ? "loading-row" : "empty-row");
    if (spinner) li.append(el("div", "loading-spinner"));
    li.append(el("span", "", text));
    return li;
  }

  // Video row in the sheet's history-item style. Clicking the row plays it in
  // the background; hover actions for watching here and queueing.
  function videoRow(v, actions) {
    const li = el("li", "history-item");
    const wrap = el("div", "popup-thumb-wrap");
    const img = el("img", "history-thumb");
    img.src = v.thumbnail || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;
    img.loading = "lazy";
    wrap.append(img);
    if (v.length) wrap.append(el("span", "duration", v.length));
    const info = el("div", "history-info");
    const title = el("span", "video-title", v.title);
    title.title = v.title;
    info.append(title, el("span", "video-channel", v.channel || ""));
    const meta = el("div", "video-meta");
    meta.append(el("span", "time-readout", v.extra || ""));
    const acts = el("div", "item-actions");
    (actions || defaultActions(v)).forEach((a) => acts.append(a));
    meta.append(acts);
    info.append(meta);
    li.append(wrap, info);
    li.title = "Play in background";
    li.addEventListener("click", () => playAudio(v));
    return li;
  }
  const defaultActions = (v) => [
    iconBtn("headphones", "Play in background", () => playAudio(v), "primary"),
    iconBtn("tv", "Watch here", () => watchHere(v)),
    iconBtn("plus", "Add to Up Next", (b) => enqueue(v, b)),
  ];

  async function enqueue(v, button) {
    const r = await send({ action: "PLAYER_ENQUEUE", video: v });
    if (button) {
      button.innerHTML = ICONS.check;
      button.classList.add("primary");
    }
    if (r?.result === "started") toast("Playing", v.title, ICONS.headphones);
    else if (r?.result === "playing") toast("Already playing", v.title, ICONS.headphones);
    else toast("Added to Up Next", v.title);
    refreshPlayer();
  }

  // ─── Mounting into the sheet ───
  let sidebar;
  const navBtns = {};
  const views = {};

  function mount(sb) {
    sidebar = sb;
    // Header buttons, styled like the sheet's own nav.
    const actions = sidebar.querySelector(".header-actions");
    const close = $("close-stats");
    for (const [name, title, icon] of [["browse", "Browse YouTube", "search"], ["player", "Player", "music"]]) {
      const b = el("button", "nav-btn");
      b.id = `nav-${name}`;
      b.title = title;
      b.dataset.title = title;
      b.innerHTML = ICONS[icon];
      b.addEventListener("click", () => showExtra(name));
      actions.insertBefore(b, close);
      navBtns[name] = b;
    }

    // Views, in their own scroll pane next to the sheet's.
    const area = el("div", "gs-area popup-extra-area");
    const pane = el("div", "popup-views");
    pane.innerHTML = VIEWS_HTML;
    area.append(pane);
    sidebar.append(area);
    pane.querySelectorAll(".popup-view").forEach((v) => (views[v.dataset.view] = v));

    // Returning to any of the sheet's own views leaves Browse/Player.
    ["nav-history", "nav-analytics", "nav-backup", "nav-settings"].forEach((id) =>
      $(id)?.addEventListener("click", showSheet, true),
    );

    bindBrowse();
    bindPlayer();
    refreshPlayer();
    window.yttPopupPanes = [sidebar.querySelector(".stats-body"), pane];
    document.dispatchEvent(new CustomEvent("ytt-popup-panes", { detail: window.yttPopupPanes }));
  }

  function showExtra(name) {
    sidebar.classList.add("popup-extra");
    sidebar.querySelectorAll(".header-actions button.active").forEach((b) => b.classList.remove("active"));
    navBtns[name].classList.add("active");
    Object.entries(views).forEach(([n, v]) => v.classList.toggle("active", n === name));
    $("view-title-text").textContent = navBtns[name].dataset.title;
    if (name === "browse" && !$("pp-results").childElementCount) loadHome();
    if (name === "player") refreshPlayer();
  }
  function showSheet() {
    sidebar.classList.remove("popup-extra");
    Object.values(navBtns).forEach((b) => b.classList.remove("active"));
  }

  // History rows in the sheet: play in the background, from where you left off.
  window.yttOpenVideo = (id, time) => {
    const entry = Object.values(allHistory || {})
      .flatMap((d) => d.videos || [])
      .find((v) => v.id === id);
    playAudio({ id, title: entry?.title || "", channel: entry?.channelName || "" }, time);
  };

  // ─── Browse (reads YouTube's own page data; no API key needed) ───
  const textOf = (t) => !t ? "" : typeof t === "string" ? t : t.simpleText || t.content || (t.runs || []).map((r) => r.text).join("");
  function collectVideos(root) {
    const out = [];
    const seen = new Set();
    (function walk(o) {
      if (!o || typeof o !== "object" || out.length >= 30) return;
      if (Array.isArray(o)) return o.forEach(walk);
      const vr = o.videoRenderer;
      if (vr?.videoId && !seen.has(vr.videoId)) {
        seen.add(vr.videoId);
        out.push({
          id: vr.videoId,
          title: textOf(vr.title),
          channel: textOf(vr.ownerText || vr.shortBylineText),
          length: textOf(vr.lengthText),
          extra: [textOf(vr.shortViewCountText || vr.viewCountText), textOf(vr.publishedTimeText)].filter(Boolean).join(" · "),
        });
        return;
      }
      const lv = o.lockupViewModel;
      if (lv?.contentId && lv.contentType === "LOCKUP_CONTENT_TYPE_VIDEO" && !seen.has(lv.contentId)) {
        seen.add(lv.contentId);
        const md = lv.metadata?.lockupMetadataViewModel;
        const rows = md?.metadata?.contentMetadataViewModel?.metadataRows || [];
        out.push({
          id: lv.contentId,
          title: textOf(md?.title),
          channel: textOf(rows[0]?.metadataParts?.[0]?.text),
          extra: (rows[1]?.metadataParts || []).map((p) => textOf(p.text)).join(" · "),
        });
        return;
      }
      Object.values(o).forEach(walk);
    })(root);
    return out;
  }
  async function loadResults(url, title, emptyText) {
    $("pp-results-title").textContent = title;
    const box = $("pp-results");
    box.replaceChildren(messageRow("Loading...", true));
    try {
      const html = await (await fetch(url, { credentials: "include" })).text();
      const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
      const vids = m ? collectVideos(JSON.parse(m[1])) : [];
      box.replaceChildren(...(vids.length ? vids.map((v) => videoRow(v)) : [messageRow(emptyText)]));
    } catch {
      box.replaceChildren(messageRow("Couldn't reach YouTube."));
    }
  }
  const loadHome = () => loadResults("https://www.youtube.com/", "Recommended", "Search to find videos.");

  function bindBrowse() {
    $("pp-search-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = $("pp-search-input").value.trim();
      if (q) loadResults(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, `Results for "${q}"`, "No results.");
    });
    $("pp-search-input").addEventListener("input", () => {
      $("pp-search-clear").style.display = $("pp-search-input").value ? "flex" : "none";
    });
    $("pp-search-clear").addEventListener("click", () => {
      $("pp-search-input").value = "";
      $("pp-search-clear").style.display = "none";
      loadHome();
    });
    $("pp-embed-close").addEventListener("click", closeEmbed);
    $("pp-embed-audio").addEventListener("click", async () => {
      await send({ action: "PLAYER_HANDOFF" });
      await closeEmbed();
      showExtra("player");
    });
  }

  // Inline player: the real watch page in a frame. player-frame.js inside it
  // reports to the background, which takes over if the popup closes mid-video.
  let embedOpen = false;
  function watchHere(v) {
    embedOpen = true;
    showExtra("browse");
    $("pp-embed").src = `https://www.youtube.com/watch?v=${v.id}&ytt_frame=popup`;
    $("pp-watch").classList.remove("hidden");
    document.querySelector(".popup-views").scrollTop = 0;
  }
  async function closeEmbed() {
    if (!embedOpen) return;
    embedOpen = false;
    await send({ action: "PLAYER_EMBED_CLOSED" }); // closed on purpose: no handoff
    $("pp-embed").src = "about:blank";
    $("pp-watch").classList.add("hidden");
  }

  // ─── Player ───
  async function playAudio(v, startAt = 0) {
    await closeEmbed(); // don't play the same thing twice
    await send({ action: "PLAYER_PLAY", video: v, startAt });
    showExtra("player");
  }

  let lastDuration = 0;
  async function refreshPlayer() {
    const s = (await send({ action: "PLAYER_STATUS" })) || {};
    const current = s.queue?.[s.index];
    navBtns.player?.classList.toggle("is-playing", !!s.active && !s.paused);
    $("pp-empty").classList.toggle("hidden", !!s.active);
    $("pp-now").classList.toggle("hidden", !s.active);
    if (s.active) {
      const id = s.videoId || current?.id;
      const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
      if ($("pp-thumb").src !== thumb) $("pp-thumb").src = thumb;
      $("pp-title").textContent = s.title || current?.title || "Loading...";
      $("pp-channel").textContent = s.channel || current?.channel || "";
      $("pp-toggle").innerHTML = s.paused || s.loading ? ICONS.play : ICONS.pause;
      lastDuration = s.duration || 0;
      $("pp-cur").textContent = fmtClock(s.currentTime);
      $("pp-dur").textContent = fmtClock(s.duration);
      $("pp-fill").style.width = `${lastDuration ? (s.currentTime / lastDuration) * 100 : 0}%`;
      if (document.activeElement !== $("pp-vol")) $("pp-vol").value = s.muted ? 0 : s.volume ?? 1;
    }
    const upNext = (s.queue || []).filter((_, i) => i > s.index);
    $("pp-count").textContent = upNext.length;
    $("pp-queue").replaceChildren(
      ...(upNext.length
        ? upNext.map((v) =>
            videoRow(v, [
              iconBtn("play", "Play now", () => playAudio(v), "primary"),
              iconBtn("close", "Remove", async () => { await send({ action: "PLAYER_REMOVE", id: v.id }); refreshPlayer(); }),
            ]),
          )
        : [messageRow("Add videos with + to play them next.")]),
    );
  }

  function bindPlayer() {
    const cmd = (c) => send({ action: "PLAYER_CMD", ...c }).then(() => setTimeout(refreshPlayer, 150));
    $("pp-toggle").addEventListener("click", () => cmd({ cmd: "toggle" }));
    $("pp-back").addEventListener("click", () => cmd({ cmd: "skip", seconds: -10 }));
    $("pp-fwd").addEventListener("click", () => cmd({ cmd: "skip", seconds: 10 }));
    $("pp-next").addEventListener("click", () => send({ action: "PLAYER_NEXT" }).then(refreshPlayer));
    $("pp-prev").addEventListener("click", () => send({ action: "PLAYER_PREV" }).then(refreshPlayer));
    $("pp-progress").addEventListener("click", (e) => {
      if (!lastDuration) return;
      const r = e.currentTarget.getBoundingClientRect();
      cmd({ cmd: "seek", time: ((e.clientX - r.left) / r.width) * lastDuration });
    });
    $("pp-vol").addEventListener("input", () => send({ action: "PLAYER_CMD", cmd: "volume", volume: +$("pp-vol").value }));
    $("pp-show").addEventListener("click", () => send({ action: "PLAYER_SHOW" }));
    $("pp-stop").addEventListener("click", () => send({ action: "PLAYER_STOP" }).then(refreshPlayer));
    setInterval(() => {
      if (views.player.classList.contains("active") || navBtns.player.classList.contains("is-playing")) refreshPlayer();
    }, 1000);
  }

  if (window.yttPopupSidebar) mount(window.yttPopupSidebar);
  else document.addEventListener("ytt-popup-ready", (e) => mount(e.detail), { once: true });
})();
