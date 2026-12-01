// === Extension popup: extra views added to the side sheet ===
// popup-bootstrap.js mounts the real side sheet; this file adds header
// buttons and views built from the sheet's own components (list-search-bar,
// history-item, header-pill-btn, section-header):
//   Home (here)            overview, global search, and recommendations
//   Search (here)          YouTube search results
//   Subscriptions          popup-subs.js
//   Playlists              popup-playlists.js
//   Player (here)          what's playing, and the list it's playing from
// Those files register their views through window.pp (below) before the
// popup mounts.
// The player itself runs in the background (remote-player/), so opening or
// closing the popup never interrupts it; the Player view shows a copy of the
// video kept in step with it.

(() => {
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => ({}));

  const svg = (body) =>
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const ICONS = {
    home: svg('<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
    search: svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
    music: svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    close: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    play: svg('<polygon points="6 3 20 12 6 21 6 3" fill="currentColor"/>'),
    pause: svg('<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>'),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    check: svg('<polyline points="20 6 9 17 4 12"/>'),
    skipBack: svg('<polygon points="19 20 9 12 19 4 19 20" fill="currentColor"/><line x1="5" y1="19" x2="5" y2="5"/>'),
    skipFwd: svg('<polygon points="5 4 15 12 5 20 5 4" fill="currentColor"/><line x1="19" y1="5" x2="19" y2="19"/>'),
    rewind: svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'),
    forward: svg('<path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
    volume: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>'),
    volumeOff: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'),
    external: svg('<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'),
    stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
    thumbUp: svg('<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>'),
    thumbDown: svg('<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>'),
    bookmark: svg('<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>'),
    share: svg('<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    comment: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    chevron: svg('<polyline points="6 9 12 15 18 9"/>'),
    refresh: svg('<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>'),
    back: svg('<polyline points="15 18 9 12 15 6"/>'),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>'),
    select: svg('<rect x="3" y="3" width="18" height="18" rx="4"/><polyline points="8 12 11 15 16 9"/>'),
    link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
    shuffle: svg('<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>'),
    menu: svg('<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/>'),
    users: svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    playlistAdd: YTT_PL_ICON.add.replace(/width="18" height="18"/, 'width="20" height="20"'),
    playlists: YTT_PL_ICON.list.replace(/width="18" height="18"/, 'width="20" height="20"'),
    queue: svg('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="15" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  };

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

  // An empty list: icon, title, a line of help, and buttons that do the
  // thing. actions: [{ label, onClick, primary? }]
  function emptyState({ icon, title, text, actions = [] }) {
    const li = el("li", "pp-empty-state");
    const badge = el("span", "pp-empty-icon");
    badge.innerHTML = ICONS[icon] || icon || "";
    li.append(badge, el("p", "pp-empty-title", title));
    if (text) li.append(el("span", "pp-empty-text", text));
    if (actions.length) {
      const row = el("div", "pp-empty-actions");
      for (const a of actions) {
        const b = el("button", `header-pill-btn${a.primary ? "" : " muted"}`, a.label);
        b.addEventListener("click", (e) => { e.stopPropagation(); a.onClick(); });
        row.append(b);
      }
      li.append(row);
    }
    return li;
  }

  // Video row in the sheet's history-item style. Clicking it plays the video
  // (or calls onClick); the hover actions sit in the bottom-right corner.
  function videoRow(v, actions, onClick, { hideChannel = false } = {}) {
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
    info.append(title);
    const meta = el("div", "video-meta");
    const sub = el("span", "video-channel", [hideChannel ? "" : v.channel, v.extra].filter(Boolean).join(" · "));
    sub.title = sub.textContent;
    meta.append(sub);
    const acts = el("div", "item-actions");
    const list = actions || defaultActions(v);
    list.forEach((a) => acts.append(a));
    sub.style.paddingRight = `${list.length * 28 + 4}px`;
    meta.append(acts);
    info.append(meta);
    li.append(wrap, info);
    li.title = "Play";
    li.addEventListener("click", () => (onClick ? onClick(li) : play(v)));
    return li;
  }
  const defaultActions = (v) => [
    iconBtn("play", "Play", () => play(v), "primary"),
    iconBtn("queue", "Add to Up Next", (b) => enqueue(v, b)),
    iconBtn("playlistAdd", "Save to playlist", () => yttOpenPlaylistPicker(v)),
  ];

  async function enqueue(v, button) {
    const r = await send({ action: "PLAYER_ENQUEUE", video: v });
    if (button) {
      button.innerHTML = ICONS.check;
      button.classList.add("primary");
    }
    if (r?.result === "started") toast("Playing", v.title, ICONS.play);
    else if (r?.result === "playing") toast("Already playing", v.title, ICONS.play);
    else toast("Added to Up Next", v.title);
    refreshPlayer();
  }

  // ─── Views ───
  // A view: { name, html, nav?: { title, icon, order }, under?: navName,
  //           title?, bind?(), onShow?(opts) }. Views with `nav` get a header
  // button; `under` views (one playlist, one channel) open beneath one.
  const registry = [];
  const views = {};
  const navBtns = {};
  const viewScroll = {};
  let sidebar;
  let pane;

  const registerView = (def) => registry.push(def);

  // Where the back arrow goes: the screens you came through, popup views and
  // the sheet's own views alike.
  const backStack = [];
  const screenNow = () =>
    sidebar.classList.contains("popup-extra")
      ? { view: activeView() }
      : { sheet: window.yttActiveSheetView?.() || "history" };
  function rememberScreen() {
    const now = screenNow();
    const last = backStack.at(-1);
    if (last && last.view === now.view && last.sheet === now.sheet) return;
    backStack.push(now);
    if (backStack.length > 20) backStack.shift();
  }
  function goBack() {
    // Skip entries that are where we already are.
    let prev = backStack.pop();
    while (prev?.view && prev.view === activeView() && sidebar.classList.contains("popup-extra")) prev = backStack.pop();
    if (prev?.view) return showView(prev.view, { back: true });
    showSheet({ back: true });
    window.switchView?.(prev?.sheet || "history");
  }
  const activeView = () => Object.keys(views).find((n) => views[n].classList.contains("active"));
  const isActive = (name) => !!views[name]?.classList.contains("active");

  function showView(name, opts = {}) {
    const def = registry.find((d) => d.name === name);
    if (!def || !sidebar) return;
    const from = activeView();
    const inExtra = sidebar.classList.contains("popup-extra");
    if (!opts.back && !(inExtra && from === name)) rememberScreen();
    if (from && inExtra) viewScroll[from] = pane.scrollTop;
    sidebar.classList.add("popup-extra");
    sidebar.querySelectorAll(".header-actions button.active").forEach((b) => b.classList.remove("active"));
    navBtns[def.nav ? name : def.under]?.classList.add("active");
    Object.entries(views).forEach(([n, v]) => v.classList.toggle("active", n === name));
    $("view-title-text").textContent = opts.title || def.title || def.nav?.title || "";
    // Every popup view has a back arrow: one playlist or channel goes up to
    // its list; the others go back to wherever you came from.
    const back = $("pp-head-back");
    back.classList.remove("hidden");
    back.title = def.under ? def.backTitle || "Back" : "Back";
    back.onclick = () => (def.under ? showView(def.under, { back: true }) : goBack());
    // The views share one scroll pane: each keeps its own spot, unless it's
    // opened fresh (a different playlist or channel).
    pane.scrollTop = opts.fresh ? 0 : viewScroll[name] || 0;
    def.onShow?.(opts);
    feeds.forEach((f) => f.maybeLoadMore());
  }
  // ─── Header menu ───
  // The menu keeps every view available; the header also exposes shortcuts
  // for Home, Browse, Playlists, and Player.
  const MENU = [
    { label: "Home", icon: ICONS.home, view: "home" },
    { label: "Watch History", icon: icons.history, bind: "navHistory", sheetBtn: "nav-history" },
    { label: "Analytics", icon: icons.analytics, bind: "navAnalytics", sheetBtn: "nav-analytics" },
    { label: "Channels", icon: icons.users, bind: "navChannels", sheetView: "channel-distribution" },
    { label: "Backup & Restore", icon: icons.backup, bind: "navBackup", sheetBtn: "nav-backup" },
    { label: "Settings", icon: icons.settings, bind: "navSettings", sheetBtn: "nav-settings" },
    { label: "Hotkeys", icon: icons.keyboard, bind: "navShortcuts", sheetView: "keybinds" },
    null, // separator
    { label: "Search YouTube", view: "browse", bind: "navBrowse" },
    { label: "Subscriptions", view: "subs", bind: "navSubscriptions" },
    { label: "Playlists", view: "playlists", bind: "navPlaylists" },
    { label: "Player", view: "player", bind: "navPlayer" },
  ];
  const sheetViewShown = (id) => {
    const v = $(`${id}-view`);
    return !!v && v.style.display !== "none" && getComputedStyle(v).display !== "none";
  };
  function openMenuItem(item) {
    if (item.view) return showView(item.view);
    showSheet();
    if (item.sheetBtn) $(item.sheetBtn)?.click();
    else window.switchView?.(item.sheetView);
  }
  function itemIsActive(item) {
    const extra = sidebar.classList.contains("popup-extra");
    if (item.view) return extra && (isActive(item.view) || registry.find((d) => d.name === activeView())?.under === item.view);
    if (extra) return false;
    return item.sheetBtn ? !!$(item.sheetBtn)?.classList.contains("active") && !MENU.some((m) => m?.sheetView && sheetViewShown(m.sheetView)) : sheetViewShown(item.sheetView);
  }

  let menuWrap = null;
  function buildNavMenu(actions, close) {
    // Keep this out of .custom-dropdown: the shared initializer clones dropdown items.
    menuWrap = el("div", "pp-nav-menu");
    const trigger = el("button", "nav-btn");
    trigger.id = "pp-menu-btn";
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    const menu = el("div", "dropdown-menu");
    menu.setAttribute("role", "menu");
    menuWrap.append(trigger, menu);
    actions.insertBefore(menuWrap, close);
    trigger.innerHTML = ICONS.menu;

    const render = () => {
      trigger.title = `All views${keybindSettings.openMenu ? ` (${keybindSettings.openMenu})` : ""}`;
      menu.replaceChildren(
        ...MENU.map((item) => {
          if (!item) return el("div", "pp-menu-sep");
          const b = el("button", "dropdown-item");
          b.type = "button";
          b.setAttribute("role", "menuitem");
          b.innerHTML = item.icon || ICONS[registry.find((d) => d.name === item.view)?.nav.icon] || "";
          b.append(el("span", "", item.label));
          const key = keybindSettings[item.bind];
          if (key) b.append(el("span", "pp-key", key));
          if (item.view === "player" && navBtns.player?.classList.contains("is-playing")) b.classList.add("is-playing");
          b.classList.toggle("active", itemIsActive(item));
          b.addEventListener("click", () => {
            closeMenu();
            openMenuItem(item);
          });
          return b;
        }),
      );
    };
    const closeMenu = () => {
      menuWrap.classList.remove("open");
      trigger.setAttribute("aria-expanded", "false");
    };
    menuWrap.toggle = () => {
      if (menuWrap.classList.contains("open")) return closeMenu();
      render();
      menuWrap.classList.add("open");
      trigger.setAttribute("aria-expanded", "true");
    };
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      menuWrap.toggle();
    });
    document.addEventListener("click", (e) => {
      if (!menuWrap.contains(e.target)) closeMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenu();
    });

    // Shortcuts. The sheet's own listener (shortcuts.js) only runs on YouTube.
    window.addEventListener("keydown", (e) => {
      if (typeof isRecording !== "undefined" && isRecording) return; // remapping
      const t = e.target;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
      if (matchesKeybind(e, keybindSettings.openMenu)) {
        e.preventDefault();
        return menuWrap.toggle();
      }
      const item = MENU.find((m) => m && matchesKeybind(e, keybindSettings[m.bind]));
      if (!item) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeMenu();
      openMenuItem(item);
    }, true);
  }

  function showSheet(opts = {}) {
    if (!opts.back && sidebar.classList.contains("popup-extra")) rememberScreen();
    $("pp-head-back")?.classList.add("hidden");
    if (sidebar.classList.contains("popup-extra")) viewScroll[activeView()] = pane.scrollTop;
    sidebar.classList.remove("popup-extra");
    Object.values(navBtns).forEach((b) => b.classList.remove("active"));
  }

  function mount(sb) {
    sidebar = sb;
    const actions = sidebar.querySelector(".header-actions");
    const close = $("close-stats");
    for (const def of registry.filter((d) => d.nav).sort((a, b) => a.nav.order - b.nav.order)) {
      const b = el("button", "nav-btn");
      b.id = `nav-${def.name}`;
      b.title = def.nav.title;
      b.setAttribute("aria-label", def.nav.title);
      b.innerHTML = ICONS[def.nav.icon];
      b.addEventListener("click", () => showView(def.name));
      actions.insertBefore(b, close);
      navBtns[def.name] = b;
    }
    buildNavMenu(actions, close);

    // Back arrow in the header, before the title (the sheet's own back button
    // belongs to its views and stays hidden on ours).
    const headBack = el("button", "icon-back-btn hidden");
    headBack.id = "pp-head-back";
    headBack.innerHTML = ICONS.back;
    $("view-title-text").before(headBack);

    // Views, in their own scroll pane next to the sheet's.
    const area = el("div", "gs-area popup-extra-area");
    pane = el("div", "popup-views");
    pane.innerHTML = registry.map((d) => `<section class="popup-view" data-view="${d.name}">${d.html}</section>`).join("");
    area.append(pane);
    sidebar.append(area);
    pane.querySelectorAll(".popup-view").forEach((v) => (views[v.dataset.view] = v));
    pane.addEventListener("scroll", () => feeds.forEach((f) => f.onScroll()), { passive: true });

    // Returning to any of the sheet's own views leaves ours.
    ["nav-history", "nav-analytics", "nav-backup", "nav-settings"].forEach((id) =>
      $(id)?.addEventListener("click", showSheet, true),
    );

    registry.forEach((d) => d.bind?.());
    window.yttPopupPanes = [sidebar.querySelector(".stats-body"), pane];
    document.dispatchEvent(new CustomEvent("ytt-popup-panes", { detail: window.yttPopupPanes }));
    sidebar.querySelector("#history-view > .stats-dashboard")?.remove();
    showView("home");
    chooseInitialView();
  }

  // ─── Feeds: lists of videos that load more as you scroll ───
  // The first batch comes from a youtube.com page, later ones from YouTube's
  // API with the continuation token the last batch ended with.
  const feeds = [];
  function makeFeed({ listId, view, decorate = (v) => v, hideChannel = false, onBusy, onChange }) {
    let f = null;
    let gen = 0;
    const list = () => $(listId);
    const rows = (vids) => vids.map((v) => videoRow(v, undefined, undefined, { hideChannel }));

    async function load({ url, endpoint, title = "", emptyText = "Nothing here.", query = "" }) {
      const g = ++gen;
      f = { url, endpoint, title, emptyText, query, token: null, cfg: null, items: [], seen: new Set(), loading: true, scroll: 0 };
      onBusy?.(true);
      list().replaceChildren(messageRow("Loading...", true));
      try {
        const { data, cfg } = await ytData.fetchPage(url);
        if (g !== gen) return;
        const vids = data ? ytData.collectVideos(data.contents || data, f.seen).map(decorate) : [];
        f.items.push(...vids);
        f.token = data && ytData.nextToken(data.contents || data);
        f.cfg = cfg;
        list().replaceChildren(...(vids.length ? rows(vids) : f.token ? [] : [messageRow(emptyText)]));
      } catch {
        if (g === gen) list().replaceChildren(messageRow("Couldn't reach YouTube."));
      } finally {
        if (g === gen) {
          f.loading = false;
          onBusy?.(false);
          onChange?.(f);
          maybeLoadMore();
        }
      }
    }

    async function loadMore() {
      const cur = f;
      if (!cur || cur.loading || !cur.token) return;
      cur.loading = true;
      const spinner = messageRow("", true);
      list().append(spinner);
      let added = 0;
      try {
        const data = await ytData.fetchMore(cur.cfg, cur.endpoint, cur.token);
        if (cur !== f) return;
        const vids = ytData.collectVideos(data, cur.seen).map(decorate);
        cur.token = ytData.nextToken(data);
        added = vids.length;
        cur.items.push(...vids);
        list().append(...rows(vids));
      } catch {
        if (cur === f) cur.token = null;
      } finally {
        spinner.remove();
        if (cur === f) {
          cur.loading = false;
          if (!list().querySelector(".history-item") && !cur.token) list().replaceChildren(messageRow(cur.emptyText));
          // A batch of only Shorts or repeats adds nothing; keep going until
          // the list fills, but give up after a few empty ones in a row.
          cur.dry = added ? 0 : (cur.dry || 0) + 1;
          if (cur.dry >= 5) cur.token = null;
          onChange?.(cur);
          maybeLoadMore();
        }
      }
    }

    function maybeLoadMore() {
      if (!pane || !isActive(view) || !f?.token || f.loading) return;
      if (pane.scrollHeight - pane.scrollTop - pane.clientHeight < 600) loadMore();
    }

    // Show a saved feed again, without fetching.
    function restore(saved) {
      gen++;
      f = { ...saved, seen: new Set(saved.items.map((v) => v.id)), loading: false };
      list().replaceChildren(...rows(f.items));
      maybeLoadMore();
    }

    const feed = {
      load,
      restore,
      maybeLoadMore,
      get state() { return f; },
      onScroll() {
        if (!isActive(view) || !f) return;
        f.scroll = pane.scrollTop;
        onChange?.(f);
        maybeLoadMore();
      },
    };
    feeds.push(feed);
    return feed;
  }

  // ─── Search and Home recommendations ───
  // Kept for the browser session, so reopening the popup shows the same list
  // at the same spot; the refresh button gets a new one.
  const FEED_KEY = "ytt_popup_feed";
  let saveTimer = null;
  const browse = makeFeed({
    listId: "pp-results",
    view: "browse",
    onBusy: (busy) => $("pp-refresh").classList.toggle("spinning", busy),
    onChange: (f) => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (f !== browse.state || f.loading || !f.items.length) return;
        const { url, title, emptyText, endpoint, token, cfg, items, query, scroll } = f;
        chrome.storage.session.set({ [FEED_KEY]: { url, title, emptyText, endpoint, token, cfg, items, query, scroll } }).catch(() => {});
      }, 300);
    },
  });
  function browseLoad(opts) {
    $("pp-results-title").textContent = opts.title;
    return browse.load(opts);
  }
  const loadBrowseHome = () => browseLoad({ url: "https://www.youtube.com/", endpoint: "browse", title: "Recommended", emptyText: "Search to find videos." });
  const search = (q) =>
    browseLoad({ url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, endpoint: "search", title: `Results for "${q}"`, emptyText: "No results.", query: q });
  function submitGlobalSearch(value) {
    const q = value.trim();
    if (!q) return;
    if (ytData.playlistIdFrom(q) && /list=|^(PL|OL|UU|FL|LL)/.test(q)) {
      window.pp.importPlaylist?.(q);
      return;
    }
    $("pp-search-input").value = q;
    $("pp-search-clear").style.display = "flex";
    if (!isActive("browse")) showView("browse");
    search(q);
  }

  const homeFeed = makeFeed({
    listId: "pp-home-results",
    view: "home",
    onBusy: (busy) => $("pp-home-refresh").classList.toggle("spinning", busy),
  });
  const loadHomeRecommendations = () =>
    homeFeed.load({
      url: "https://www.youtube.com/",
      endpoint: "browse",
      title: "Recommended",
      emptyText: "No recommendations available.",
    });
  function renderHomeOverview() {
    const today = allHistory[getDayKey()] || {};
    $("pp-home-session").textContent = formatTime(today.activeTime || 0);
    $("pp-home-watch-time").textContent = formatTime(today.watchTime || 0);
    $("pp-home-videos").textContent = (today.videos || []).length.toLocaleString();
  }

  registerView({
    name: "home",
    nav: { title: "Home", icon: "home", order: 0 },
    html: `
      <section class="pp-home-overview">
        <div class="pp-home-overview-head">
          <div>
            <span class="pp-home-eyebrow">YOUR YOUTUBE DASHBOARD</span>
            <h3 class="pp-home-title">Today at a glance</h3>
          </div>
          <span class="header-period-tag">Today</span>
        </div>
        <div class="pp-home-metrics">
          <div class="pp-home-metric">
            <span class="pp-home-metric-label">Time on YouTube</span>
            <strong id="pp-home-session" class="pp-home-metric-value">0:00</strong>
          </div>
          <div class="pp-home-metric accent">
            <span class="pp-home-metric-label">Watch time</span>
            <strong id="pp-home-watch-time" class="pp-home-metric-value">0:00</strong>
          </div>
          <div class="pp-home-metric">
            <span class="pp-home-metric-label">Videos</span>
            <strong id="pp-home-videos" class="pp-home-metric-value">0</strong>
          </div>
        </div>
      </section>
      <form id="pp-home-search-form" class="list-search-bar pp-home-search">
        <span class="list-search-icon">${ICONS.search}</span>
        <input id="pp-home-search-input" class="list-search-input" type="text" placeholder="Search all of YouTube..." autocomplete="off" spellcheck="false">
        <button class="pp-home-search-submit" type="submit" title="Search YouTube" aria-label="Search YouTube">${ICONS.search}</button>
      </form>
      <div class="video-list-container">
        <div class="pp-view-head">
          <h3 class="pp-view-title">Recommended</h3>
          <div class="pp-tools">
            <button type="button" id="pp-home-refresh" class="delete-video-btn popup-refresh" title="Refresh recommendations">${ICONS.refresh}</button>
          </div>
        </div>
        <ul id="pp-home-results" class="popup-list pp-home-grid"></ul>
      </div>`,
    onShow() {
      renderHomeOverview();
      if (!homeFeed.state) loadHomeRecommendations();
    },
    bind() {
      $("pp-home-search-form").addEventListener("submit", (e) => {
        e.preventDefault();
        submitGlobalSearch($("pp-home-search-input").value);
      });
      $("pp-home-refresh").addEventListener("click", () => {
        pane.scrollTop = 0;
        loadHomeRecommendations();
      });
      setInterval(() => {
        if (isActive("home")) renderHomeOverview();
      }, 5000);
    },
  });

  let restoring = false;
  async function restoreBrowse() {
    if (restoring) return;
    restoring = true;
    const saved = (await chrome.storage.session.get(FEED_KEY).catch(() => ({})))[FEED_KEY];
    restoring = false;
    if (browse.state) return;
    if (!saved?.items?.length) return loadBrowseHome();
    $("pp-results-title").textContent = saved.title;
    if (saved.query) {
      $("pp-search-input").value = saved.query;
      $("pp-search-clear").style.display = "flex";
    }
    browse.restore(saved);
    if (isActive("browse")) pane.scrollTop = saved.scroll || 0;
  }

  registerView({
    name: "browse",
    nav: { title: "Search YouTube", icon: "search", order: 10 },
    html: `
      <form id="pp-search-form" class="list-search-bar">
        <span class="list-search-icon">${ICONS.search}</span>
        <input id="pp-search-input" class="list-search-input" type="text" placeholder="Search YouTube..." autocomplete="off" spellcheck="false">
        <button type="button" id="pp-search-clear" class="list-search-clear" title="Clear search" style="display:none">${ICONS.close}</button>
      </form>
      <div class="video-list-container">
        <div class="pp-view-head">
          <h3 class="pp-view-title"><span id="pp-results-title" class="pp-view-name">Recommended</span></h3>
          <div class="pp-tools">
            <button type="button" id="pp-refresh" class="delete-video-btn popup-refresh" title="Refresh">${ICONS.refresh}</button>
          </div>
        </div>
        <ul id="pp-results" class="popup-list"></ul>
      </div>`,
    onShow() {
      if (!browse.state) restoreBrowse();
    },
    bind() {
      $("pp-search-form").addEventListener("submit", (e) => {
        e.preventDefault();
        submitGlobalSearch($("pp-search-input").value);
      });
      $("pp-search-input").addEventListener("input", () => {
        $("pp-search-clear").style.display = $("pp-search-input").value ? "flex" : "none";
      });
      $("pp-search-clear").addEventListener("click", () => {
        $("pp-search-input").value = "";
        $("pp-search-clear").style.display = "none";
        loadBrowseHome();
      });
      $("pp-refresh").addEventListener("click", () => {
        const f = browse.state;
        pane.scrollTop = 0;
        if (!f) return loadBrowseHome();
        browseLoad({ url: f.url, endpoint: f.endpoint, title: f.title, emptyText: f.emptyText, query: f.query });
      });
    },
  });

  // ─── Player ───
  // The background decides what plays; while this popup is open it sends the
  // watch page to load into the picture frame here. The frame only loads
  // while the Player view is on screen: a YouTube frame started inside a
  // hidden view never paints its picture.
  //
  // Normally the picture is the background player's own video, streamed here
  // (see player-frame.js): it's there at once. Until it arrives the thumbnail
  // shows; if it doesn't come, the old way takes over: a muted YouTube frame.
  let pendingUrl = null;
  let currentUrl = null;
  let pictureVideoId = null;
  let streaming = false;
  let fallbackTimer = 0;
  let refreshTimer = 0;
  let activeStreamSid = null;
  let pc = null;
  function loadFrame(url) {
    if (!url) return;
    const frame = $("pp-embed");
    if (!isActive("player")) return void (pendingUrl = url);
    pendingUrl = url;
    frame.onload = () => {
      if (pendingUrl !== url || streaming || frame.src !== url) return;
      pendingUrl = null;
      frame.classList.remove("hidden");
      $("pp-embed-wrap").classList.remove("is-loading");
      showPoster(null);
      finishPictureRefresh();
    };
    if (frame.src === url) {
      pendingUrl = null;
      frame.classList.remove("hidden");
      $("pp-embed-wrap").classList.remove("is-loading");
      showPoster(null);
      finishPictureRefresh();
      return;
    }
    frame.classList.add("hidden");
    frame.src = url;
  }
  function showPoster(id) {
    const img = $("pp-poster");
    if (id) img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    img.classList.toggle("hidden", !id);
  }
  function waitForStream(url, id) {
    if (!url) return;
    const alreadyShowing = streaming && id && pictureVideoId === id;
    currentUrl = url;
    if (id) pictureVideoId = id;
    if (alreadyShowing) {
      pendingUrl = null;
      return;
    }
    pendingUrl = url;
    clearTimeout(fallbackTimer);
    streaming = false;
    activeStreamSid = null;
    try { pc?.close(); } catch {}
    pc = null;
    const video = $("pp-pic");
    video.pause();
    video.srcObject = null;
    video.classList.add("hidden");
    const frame = $("pp-embed");
    frame.classList.add("hidden");
    $("pp-embed-wrap").classList.add("is-loading");
    showPoster(id);
    fallbackTimer = setTimeout(() => {
      if (!streaming && pendingUrl === url) loadFrame(url);
    }, 1200);
  }
  async function onStreamOffer(port, msg) {
    try { pc?.close(); } catch {}
    const conn = (pc = new RTCPeerConnection());
    activeStreamSid = msg.sid;
    conn.ontrack = (e) => {
      if (pc !== conn) return;
      const video = $("pp-pic");
      video.srcObject = e.streams[0] || new MediaStream([e.track]);
      video.onplaying = () => {
        if (pc !== conn) return;
        streaming = true;
        pendingUrl = null;
        clearTimeout(fallbackTimer);
        video.classList.remove("hidden");
        const frame = $("pp-embed");
        frame.classList.add("hidden");
        if (frame.src && frame.src !== "about:blank") frame.src = "about:blank";
        $("pp-embed-wrap").classList.remove("is-loading");
        showPoster(null);
        finishPictureRefresh();
      };
      video.play().catch(() => {});
    };
    conn.onconnectionstatechange = () => {
      if (pc === conn && /failed|closed/.test(conn.connectionState)) onStreamLost(msg.sid);
    };
    await conn.setRemoteDescription({ type: "offer", sdp: msg.sdp });
    await conn.setLocalDescription(await conn.createAnswer());
    if (conn.iceGatheringState !== "complete")
      await new Promise((r) => {
        const t = setTimeout(r, 1500);
        conn.addEventListener("icegatheringstatechange", () => conn.iceGatheringState === "complete" && (clearTimeout(t), r()));
      });
    if (pc === conn) port.postMessage({ type: "stream-answer", sid: msg.sid, sdp: conn.localDescription.sdp });
  }
  function onStreamLost(sid = activeStreamSid) {
    if (sid && activeStreamSid && sid !== activeStreamSid) return;
    clearTimeout(fallbackTimer);
    try { pc?.close(); } catch {}
    pc = null;
    activeStreamSid = null;
    streaming = false;
    const video = $("pp-pic");
    video.pause();
    video.srcObject = null;
    video.classList.add("hidden");
    const url = pendingUrl || currentUrl;
    if (url) loadFrame(url);
  }
  function finishPictureRefresh() {
    clearTimeout(refreshTimer);
    $("pp-player-refresh")?.classList.remove("spinning");
  }
  async function refreshPicture() {
    const button = $("pp-player-refresh");
    button?.classList.add("spinning");
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(finishPictureRefresh, 3500);
    await send({ action: "PLAYER_REFRESH_PICTURE" });
    refreshPlayer();
  }
  function connectPlayer() {
    const port = chrome.runtime.connect({ name: "popup-page" });
    port.onMessage.addListener((msg) => {
      if (msg.type === "load") {
        // Something new to play: show it. Reopening the popup (sync) just
        // gets it ready for when the Player view is opened.
        if (!msg.sync) showView("player");
        waitForStream(msg.url, msg.video?.id);
      } else if (msg.type === "stream-offer") {
        onStreamOffer(port, msg).catch(() => onStreamLost(msg.sid));
        return;
      } else if (msg.type === "stream-failed") {
        onStreamLost();
        return;
      } else if (msg.type === "stop") {
        pendingUrl = null;
        currentUrl = null;
        pictureVideoId = null;
        clearTimeout(fallbackTimer);
        try { pc?.close(); } catch {}
        pc = null;
        activeStreamSid = null;
        streaming = false;
        $("pp-pic").srcObject = null;
        $("pp-pic").classList.add("hidden");
        showPoster(null);
        $("pp-embed-wrap").classList.remove("is-loading");
        finishPictureRefresh();
        $("pp-embed").src = "about:blank";
        $("pp-embed").classList.add("hidden");
      }
      refreshPlayer();
    });
    // The background restarts now and then; reconnect so it knows we're here.
    port.onDisconnect.addListener(() => setTimeout(connectPlayer, 500));
  }

  async function play(v, startAt = 0) {
    await send({ action: "PLAYER_PLAY", video: v, startAt });
    showView("player");
  }

  // The list the player is going through: the playlist it was started from
  // (by name), or Up Next. The current video is marked.
  let lastDuration = 0;
  let lastTime = 0;
  // After a seek from here, show where it's going until the player catches
  // up, instead of jumping back to the old position for a moment.
  let holdTimeUntil = 0;
  function showTime(t) {
    $("pp-cur").textContent = fmtClock(t);
    $("pp-fill").style.width = `${lastDuration ? Math.min(100, (t / lastDuration) * 100) : 0}%`;
    $("pp-progress").setAttribute("aria-valuenow", String(Math.round(t)));
    $("pp-progress").setAttribute("aria-valuetext", fmtClock(t));
  }
  let lastQueueKey = "";
  // The slider's filled part and the speaker icon follow the volume.
  let volumeBeforeMute = 1;
  function setVolumeUI(v) {
    const range = $("pp-vol");
    range.value = v;
    range.style.setProperty("--val", `${Math.round(v * 100)}%`);
    $("pp-mute").innerHTML = +v === 0 ? ICONS.volumeOff : ICONS.volume;
    $("pp-mute").title = +v === 0 ? "Unmute" : "Mute";
  }

  async function refreshPlayer() {
    const s = (await send({ action: "PLAYER_STATUS" })) || {};
    const queue = s.queue || [];
    const current = queue[s.index];
    // While playing, the Player button shows beside the menu button (popup.css).
    navBtns.player?.classList.toggle("is-playing", !!s.active && !s.paused);
    $("pp-empty").classList.toggle("hidden", !!s.active);
    $("pp-queue-section").classList.toggle("hidden", !queue.length);
    $("pp-now").classList.toggle("hidden", !s.active);
    $("pp-player-refresh").disabled = !s.active;
    if (s.active) {
      $("pp-title").textContent = s.title || current?.title || "Loading...";
      $("pp-channel").textContent = s.channel || current?.channel || "";
      $("pp-toggle").innerHTML = s.paused || s.loading ? ICONS.play : ICONS.pause;
      lastDuration = s.duration || 0;
      $("pp-dur").textContent = fmtClock(s.duration);
      $("pp-progress").setAttribute("aria-valuemax", String(Math.round(lastDuration)));
      if (Date.now() > holdTimeUntil) {
        lastTime = s.currentTime || 0;
        showTime(lastTime);
      }
      if (document.activeElement !== $("pp-vol")) setVolumeUI(s.muted ? 0 : s.volume ?? 1);
    }

    // popup-watch.js shows the video's YouTube page details under the player.
    document.dispatchEvent(new CustomEvent("pp-player-status", { detail: { ...s, current: s.active ? queue[s.index] || null : null } }));

    const fromPlaylist = s.source?.type === "playlist";
    const liveName = fromPlaylist ? window.pp.playlistName?.(s.source.id) : null;
    const name = fromPlaylist ? liveName || s.source.name || "Playlist" : "Up Next";
    const key = JSON.stringify([name, s.index, !!s.paused, queue.map((v) => v.id)]);
    if (key === lastQueueKey) return s; // re-render only when the list changes
    lastQueueKey = key;
    $("pp-queue-title").textContent = name;
    $("pp-count").textContent = queue.length ? `${Math.max(0, s.index) + 1} of ${queue.length}` : "0";
    $("pp-queue-open").classList.toggle("hidden", !liveName);
    $("pp-queue-open").onclick = () => window.pp.openPlaylist?.(s.source.id);
    $("pp-queue").replaceChildren(
      ...(queue.length
        ? queue.map((v, i) => {
            const isCurrent = i === s.index;
            const row = videoRow(
              v,
              isCurrent
                ? []
                : [
                    iconBtn("play", "Play now", () => play(v), "primary"),
                    iconBtn("close", "Remove", async () => { await send({ action: "PLAYER_REMOVE", id: v.id }); refreshPlayer(); }),
                  ],
              () => (isCurrent ? null : play(v)),
            );
            if (isCurrent) {
              row.classList.add("pp-current");
              row.title = "Playing now";
              row.querySelector(".popup-thumb-wrap").append(el("span", "pp-now-badge", s.paused ? "Paused" : "Playing"));
            }
            return row;
          })
        : []),
    );
    return s;
  }

  async function chooseInitialView(attempt = 0) {
    const status = await refreshPlayer();
    if (status.active && !status.paused) {
      if (isActive("home")) showView("player");
      return;
    }
    if (status.active && status.loading && attempt < 8) {
      setTimeout(() => chooseInitialView(attempt + 1), 250);
    }
  }

  registerView({
    name: "player",
    nav: { title: "Player", icon: "music", order: 40 },
    html: `
      <ul id="pp-empty" class="popup-list"></ul>
      <div id="pp-now" class="popup-now hidden">
        <div id="pp-embed-wrap" class="popup-embed">
          <button type="button" id="pp-player-refresh" class="delete-video-btn popup-refresh pp-player-refresh" title="Refresh Player picture" aria-label="Refresh Player picture">${ICONS.refresh}</button>
          <img id="pp-poster" alt="">
          <iframe id="pp-embed" class="hidden" inert tabindex="-1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen"></iframe>
          <video id="pp-pic" class="hidden" muted autoplay playsinline disablepictureinpicture></video>
        </div>
        <div class="popup-now-meta">
          <span id="pp-title" class="video-title"></span>
          <span id="pp-channel" class="video-channel"></span>
        </div>
        <div id="pp-progress" class="pp-seek" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuenow="0"><div id="pp-fill" class="pp-seek-fill" style="width:0%"></div></div>
        <div class="pp-times"><span id="pp-cur" class="time-readout">0:00</span><span id="pp-dur" class="time-readout">0:00</span></div>
        <div class="popup-controls">
          <button class="ctrl-btn" id="pp-prev" title="Previous">${ICONS.skipBack}</button>
          <button class="ctrl-btn" id="pp-back" title="Back 10s">${ICONS.rewind}</button>
          <button class="ctrl-btn main" id="pp-toggle" title="Play / Pause (Ctrl+Shift+9)">${ICONS.play}</button>
          <button class="ctrl-btn" id="pp-fwd" title="Forward 10s">${ICONS.forward}</button>
          <button class="ctrl-btn" id="pp-next" title="Next">${ICONS.skipFwd}</button>
        </div>
        <div class="pp-volume">
          <button class="ctrl-btn sm" id="pp-mute" title="Mute">${ICONS.volume}</button>
          <input id="pp-vol" class="pp-range" type="range" min="0" max="1" step="0.05" aria-label="Volume">
        </div>
        <div class="pp-actions">
          <button class="small-action-btn secondary" id="pp-show">${ICONS.external} Open on YouTube</button>
          <button class="small-action-btn secondary pp-stop" id="pp-stop" title="Stop and close the player">${ICONS.stop} Stop</button>
        </div>
      </div>
      <div id="pp-info" class="pp-info hidden"></div>
      <div id="pp-tabs" class="pp-tabs hidden"></div>
      <div id="pp-queue-section">
        <div class="pp-view-head">
          <h3 class="pp-view-title"><span id="pp-queue-title" class="pp-view-name">Up Next</span><span id="pp-count" class="header-period-tag">0</span></h3>
          <div class="pp-tools">
            <button class="header-pill-btn muted pp-open-pl hidden" id="pp-queue-open" title="Open this playlist">${ICONS.playlists}<span>Open</span></button>
          </div>
        </div>
        <ul id="pp-queue" class="popup-list"></ul>
      </div>
      <div id="pp-comments" class="pp-comments tab-off"></div>`,
    onShow() {
      if (pendingUrl && !streaming) waitForStream(pendingUrl, pictureVideoId);
      if (!$("pp-empty").childElementCount) {
        $("pp-empty").append(
          emptyState({
            icon: "music",
            title: "Nothing playing",
            text: "Pick a video from Browse, a channel, a playlist or your history. It keeps playing when you close this popup.",
            actions: [
              { label: "Browse YouTube", primary: true, onClick: () => showView("browse") },
              { label: "Playlists", onClick: () => showView("playlists") },
            ],
          }),
        );
      }
      lastQueueKey = "";
      refreshPlayer();
    },
    bind() {
      const cmd = (c) => send({ action: "PLAYER_CMD", ...c }).then(() => setTimeout(refreshPlayer, 150));
      $("pp-toggle").addEventListener("click", () => cmd({ cmd: "toggle" }));
      $("pp-back").addEventListener("click", () => cmd({ cmd: "skip", seconds: -10 }));
      $("pp-fwd").addEventListener("click", () => cmd({ cmd: "skip", seconds: 10 }));
      $("pp-next").addEventListener("click", () => send({ action: "PLAYER_NEXT" }).then(refreshPlayer));
      $("pp-prev").addEventListener("click", () => send({ action: "PLAYER_PREV" }).then(refreshPlayer));
      const seekTo = (t) => {
        if (!lastDuration) return;
        lastTime = Math.min(lastDuration, Math.max(0, t));
        holdTimeUntil = Date.now() + 1500;
        showTime(lastTime);
        cmd({ cmd: "seek", time: lastTime });
      };
      // Click or drag on the bar; the knob follows while dragging and the
      // player seeks on release.
      const bar = $("pp-progress");
      const timeAt = (e) => {
        const r = bar.getBoundingClientRect();
        return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * lastDuration;
      };
      bar.addEventListener("pointerdown", (e) => {
        if (!lastDuration || e.button !== 0) return;
        e.preventDefault();
        bar.focus();
        bar.setPointerCapture(e.pointerId);
        bar.classList.add("dragging");
        holdTimeUntil = Infinity;
        showTime(timeAt(e));
      });
      bar.addEventListener("pointermove", (e) => {
        if (bar.classList.contains("dragging")) showTime(timeAt(e));
      });
      const endDrag = (e) => {
        if (!bar.classList.contains("dragging")) return;
        bar.classList.remove("dragging");
        seekTo(timeAt(e));
      };
      bar.addEventListener("pointerup", endDrag);
      bar.addEventListener("pointercancel", endDrag);
      const setVolume = (v) => {
        setVolumeUI(v);
        send({ action: "PLAYER_CMD", cmd: "volume", volume: v });
      };
      $("pp-vol").addEventListener("input", () => setVolume(+$("pp-vol").value));
      $("pp-mute").addEventListener("click", () => {
        const v = +$("pp-vol").value;
        if (v > 0) volumeBeforeMute = v;
        setVolume(v > 0 ? 0 : volumeBeforeMute || 1);
      });
      window.addEventListener("blur", () =>
        setTimeout(() => {
          if (document.activeElement === $("pp-embed") && document.hasFocus?.() !== false) {
            $("pp-embed").blur();
            $("pp-progress").focus({ preventScroll: true });
          }
        }),
      );
      // Arrow keys on the Player view, as on YouTube: ←/→ seek 5s, ↑/↓ volume 5%.
      document.addEventListener("keydown", (e) => {
        if (!isActive("player") || $("pp-now").classList.contains("hidden")) return;
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const t = e.target;
        if (t.isContentEditable || (t.matches?.("input, textarea, select") && t.id !== "pp-vol")) return;
        if (document.querySelector(".pp-nav-menu.open, .stats-modal-overlay")) return;
        const seek = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
        const vol = { ArrowUp: 0.05, ArrowDown: -0.05 }[e.key];
        if (seek === undefined && vol === undefined) return;
        e.preventDefault(); // no page scroll, no native slider step
        if (seek !== undefined) seekTo(lastTime + seek);
        else setVolume(Math.round(Math.min(1, Math.max(0, +$("pp-vol").value + vol)) * 100) / 100);
      });
      $("pp-show").addEventListener("click", () => send({ action: "PLAYER_SHOW" }));
      $("pp-player-refresh").addEventListener("click", refreshPicture);
      $("pp-stop").addEventListener("click", () => send({ action: "PLAYER_STOP" }).then(refreshPlayer));
      setInterval(() => {
        if (isActive("player") || navBtns.player.classList.contains("is-playing")) refreshPlayer();
      }, 1000);
      connectPlayer();
    },
  });

  // History rows in the sheet: play from where you left off.
  window.yttOpenVideo = (id, time) => {
    const entry = Object.values(allHistory || {})
      .flatMap((d) => d.videos || [])
      .find((v) => v.id === id);
    play({ id, title: entry?.title || "", channel: entry?.channelName || "" }, time);
  };

  // Shared with popup-playlists.js and popup-subs.js. They add their own
  // hooks here too (playlistName, openPlaylist, importPlaylist).
  window.pp = {
    ICONS, send, el, $, toast, iconBtn, messageRow, emptyState, videoRow, play, enqueue,
    registerView, showView, isActive, makeFeed,
    get pane() { return pane; },
    refreshPlayer() { lastQueueKey = ""; return refreshPlayer(); },
  };

  // Mount once every popup script has registered its views.
  const start = () => {
    if (window.yttPopupSidebar) mount(window.yttPopupSidebar);
    else document.addEventListener("ytt-popup-ready", (e) => mount(e.detail), { once: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
