// === Popup: Subscriptions ===
// The Subscriptions header button lists the channels you subscribe to on
// YouTube (read from youtube.com/feed/channels with your sign-in). Opening a
// channel shows its latest videos, loading more as you scroll, and a search
// box that searches inside that channel. Any video plays in the Player. The
// channel under the Player's video opens the same page.

(() => {
  const { ICONS, el, $, messageRow, emptyState, registerView, showView, makeFeed, saver, restoreFeed } = window.pp;

  const SUBS_KEY = "ytt_popup_subs"; // kept for the browser session
  let channels = null;               // [{ id, name, avatar, handle, subs }]
  let loading = false;
  let channel = popupState.keep("channel", () => channel) || null; // the open one
  const VIDEOS_KEY = "ytt_popup_channel";

  // The channel's picture, or its initial when there's none (or it fails).
  const avatarImg = (c, cls) => {
    const initial = () => {
      const d = el("div", `${cls} pp-ch-initial`, (c.name || "?").trim().charAt(0).toUpperCase());
      return d;
    };
    if (!c.avatar) return initial();
    const img = el("img", cls);
    img.src = c.avatar;
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.replaceWith(initial()), { once: true });
    return img;
  };

  function channelRow(c) {
    const li = el("li", "history-item pp-ch-row");
    li.append(avatarImg(c, "pp-ch-avatar"));
    const info = el("div", "history-info");
    const name = el("span", "video-title", c.name);
    name.title = c.name;
    info.append(name, el("span", "video-channel", [c.handle, c.subs].filter(Boolean).join(" · ")));
    li.append(info);
    li.title = "Open channel";
    li.addEventListener("click", () => openChannel({ ...c, subscribed: true }));
    return li;
  }

  function renderChannels() {
    const list = $("pp-subs");
    if (!channels) return;
    const q = $("pp-subs-filter").value.trim().toLowerCase();
    const shown = q ? channels.filter((c) => (c.name + " " + c.handle).toLowerCase().includes(q)) : channels;
    $("pp-subs-count").textContent = channels.length;
    list.replaceChildren(
      ...(shown.length
        ? shown.map(channelRow)
        : [
            channels.length
              ? emptyState({
                  icon: "search",
                  title: "No channel matches that",
                  text: `Nothing in your ${channels.length} subscriptions is called "${$("pp-subs-filter").value.trim()}".`,
                  actions: [{ label: "Clear", onClick: () => { $("pp-subs-filter").value = ""; renderChannels(); } }],
                })
              : emptyState({
                  icon: "users",
                  title: "No subscriptions yet",
                  text: "Channels you subscribe to on YouTube show up here, so you can search them and play their videos.",
                  actions: [{ label: "Go to Home", primary: true, onClick: () => showView("home") }],
                }),
          ]),
    );
  }

  async function loadChannels(force = false) {
    if (loading) return;
    if (!force && !channels) {
      const saved = (await chrome.storage.session.get(SUBS_KEY).catch(() => ({})))[SUBS_KEY];
      if (saved?.length) {
        channels = saved;
        return renderChannels();
      }
    }
    loading = true;
    $("pp-subs-refresh").classList.add("spinning");
    if (!channels) $("pp-subs").replaceChildren(messageRow("Loading your subscriptions...", true));
    try {
      channels = await ytData.fetchSubscriptions();
      chrome.storage.session.set({ [SUBS_KEY]: channels }).catch(() => {});
      renderChannels();
    } catch (e) {
      if (!channels) {
        const signedOut = /sign in/i.test(e.message || "");
        $("pp-subs").replaceChildren(
          emptyState({
            icon: "users",
            title: signedOut ? "Sign in to see your subscriptions" : "Couldn't load your subscriptions",
            text: signedOut
              ? "Sign in to YouTube in this browser, then come back here."
              : e.message || "YouTube didn't answer. Check your connection and try again.",
            actions: [
              ...(signedOut ? [{ label: "Open YouTube", primary: true, onClick: () => chrome.tabs.create({ url: "https://www.youtube.com/" }) }] : []),
              { label: "Try again", primary: !signedOut, onClick: () => loadChannels(true) },
            ],
          }),
        );
      }
      else window.pp.toast("Couldn't refresh", e.message || "Try again", ICONS.close);
    } finally {
      loading = false;
      $("pp-subs-refresh").classList.remove("spinning");
    }
  }

  // Subscribed or unsubscribed, here or in the Player: keep the list, the
  // open channel and the Player's button in step.
  function subscriptionChanged(c, on) {
    if (channels) {
      channels = channels.filter((x) => x.id !== c.id);
      if (on) {
        const { id, name, avatar = "", handle = "", subs = "" } = c;
        channels.push({ id, name, avatar, handle, subs });
        channels.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      }
      chrome.storage.session.set({ [SUBS_KEY]: channels }).catch(() => {});
      renderChannels();
    } else chrome.storage.session.remove(SUBS_KEY).catch(() => {});
    if (channel?.id === c.id) {
      channel.subscribed = on;
      paintSub();
    }
    document.dispatchEvent(new CustomEvent("pp-subscription", { detail: { channel: c, on } }));
  }
  window.pp.subscriptionChanged = subscriptionChanged;

  // ─── One channel ───
  const videos = makeFeed({
    listId: "pp-ch-videos",
    view: "channel",
    chipsId: "pp-ch-chips",
    // Every video here is this channel's: keep its name for the player and
    // playlists, but don't repeat it on each row.
    decorate: (v) => ({ ...v, channel: v.channel || channel?.name || "" }),
    hideChannel: true,
    onBusy: (busy) => $("pp-ch-search-btn").classList.toggle("spinning", busy),
    onChange: saver(VIDEOS_KEY),
    // The page's own header fills in what the list or the Player didn't know.
    onPage(data, cfg) {
      const got = ytData.readChannel(data);
      if (!channel || got.id !== channel.id) return;
      if (!cfg.loggedIn) got.subscribed = null;
      if (channel.avatar) got.avatar = ""; // already showing: don't load it again
      for (const [k, v] of Object.entries(got)) if (v !== "" && v !== null) channel[k] = v;
      if (window.pp.isActive("channel")) paintChannel();
    },
  });
  const base = (c) => `https://www.youtube.com/channel/${encodeURIComponent(c.id)}`;

  function paintChannel() {
    $("pp-ch-face").replaceChildren(avatarImg(channel, "pp-ch-face"));
    $("pp-ch-name").textContent = $("view-title-text").textContent = channel.name || "Channel";
    $("pp-ch-meta").textContent = [channel.handle, channel.subs, channel.videos].filter(Boolean).join(" · ");
    $("pp-ch-about").textContent = channel.description || "";
    $("pp-ch-search").placeholder = `Search ${channel.name}`;
    paintSub();
  }

  // Subscribe; unsubscribing asks once more, as in the Player. Hidden while
  // it isn't known whether you're subscribed (or you're signed out).
  let unsubArmed = 0;
  function disarm() {
    clearTimeout(unsubArmed);
    unsubArmed = 0;
  }
  function paintSub() {
    const b = $("pp-ch-sub");
    const on = !!channel?.subscribed;
    b.classList.toggle("hidden", typeof channel?.subscribed !== "boolean");
    b.classList.toggle("on", on);
    b.classList.toggle("armed", !!unsubArmed);
    b.textContent = unsubArmed ? "Unsubscribe?" : on ? "Subscribed" : "Subscribe";
  }
  let subBusy = false;
  async function subscribeClick() {
    const c = channel;
    const cfg = videos.state?.cfg;
    if (!c || !cfg || subBusy) return;
    if (c.subscribed && !unsubArmed) {
      unsubArmed = setTimeout(() => ((unsubArmed = 0), paintSub()), 3000);
      return paintSub();
    }
    disarm();
    const want = !c.subscribed;
    c.subscribed = want;
    subBusy = true;
    paintSub();
    try {
      await ytData.api(cfg, want ? "subscription/subscribe" : "subscription/unsubscribe", { channelIds: [c.id] });
      subscriptionChanged(c, want);
      window.pp.toast(want ? "Subscribed" : "Unsubscribed", c.name, want ? ICONS.check : ICONS.close);
    } catch (e) {
      c.subscribed = !want;
      paintSub();
      window.pp.toast("Couldn't do that", e.message, ICONS.close);
    } finally {
      subBusy = false;
    }
  }

  function showLatest() {
    $("pp-ch-search").value = "";
    $("pp-ch-clear").style.display = "none";
    $("pp-ch-list-title").textContent = "Latest videos";
    videos.load({ url: `${base(channel)}/videos`, endpoint: "browse", emptyText: "No videos on this channel." });
  }
  function searchChannel(q) {
    $("pp-ch-list-title").textContent = `Results for "${q}"`;
    videos.load({ url: `${base(channel)}/search?query=${encodeURIComponent(q)}`, endpoint: "browse", query: q, emptyText: "Nothing on this channel matches that." });
  }

  function openChannel(c) {
    const fresh = channel?.id !== c.id;
    if (fresh) {
      disarm();
      channel = { ...c };
      $("pp-ch-about").classList.remove("open");
    } else if (typeof c.subscribed === "boolean") channel.subscribed = c.subscribed;
    showView("channel", { fresh });
    if (fresh) showLatest();
  }
  window.pp.openChannel = openChannel;

  registerView({
    name: "subs",
    nav: { title: "Subscriptions", icon: "users", order: 20 },
    html: `
      <form id="pp-subs-form" class="list-search-bar">
        <span class="list-search-icon">${ICONS.search}</span>
        <input id="pp-subs-filter" class="list-search-input" type="text" placeholder="Find a channel..." autocomplete="off" spellcheck="false">
      </form>
      <div class="pp-view-head">
        <h3 class="pp-view-title"><span class="pp-view-name">Subscriptions</span><span id="pp-subs-count" class="header-period-tag">0</span></h3>
        <div class="pp-tools">
          <button type="button" id="pp-subs-refresh" class="delete-video-btn popup-refresh" title="Refresh">${ICONS.refresh}</button>
        </div>
      </div>
      <ul id="pp-subs" class="popup-list"></ul>`,
    onShow() {
      if (!channels) loadChannels();
    },
    bind() {
      $("pp-subs-form").addEventListener("submit", (e) => e.preventDefault());
      $("pp-subs-filter").addEventListener("input", renderChannels);
      $("pp-subs-refresh").addEventListener("click", () => loadChannels(true));
    },
  });

  registerView({
    name: "channel",
    under: "subs",
    get title() { return channel?.name || "Channel"; },
    backToLast: true, // the Player or Subscriptions, whichever it opened from
    html: `
      <div class="pp-ch-top">
        <div class="pp-ch">
          <span id="pp-ch-face"></span>
          <div class="pp-ch-text">
            <span id="pp-ch-name" class="pp-ch-title"></span>
            <span id="pp-ch-meta" class="pp-ch-subs"></span>
          </div>
          <button type="button" id="pp-ch-sub" class="pp-sub hidden">Subscribe</button>
        </div>
        <p id="pp-ch-about" class="pp-ch-about" title="Show more or less"></p>
      </div>
      <div class="ytt-search-row">
        <form id="pp-ch-form" class="list-search-bar">
          <span class="list-search-icon">${ICONS.search}</span>
          <input id="pp-ch-search" class="list-search-input" type="text" placeholder="Search this channel..." autocomplete="off" spellcheck="false">
          <button type="button" id="pp-ch-clear" class="list-search-clear" title="Clear search" style="display:none">${ICONS.close}</button>
        </form>
        ${yttViewToggleHTML()}
      </div>
      <div id="pp-ch-chips" class="pp-fchips hidden"></div>
      <div class="pp-view-head">
        <h3 class="pp-view-title"><span id="pp-ch-list-title" class="pp-view-name">Latest videos</span></h3>
        <div class="pp-tools">
          <button type="button" id="pp-ch-search-btn" class="delete-video-btn popup-refresh" title="Refresh">${ICONS.refresh}</button>
        </div>
      </div>
      <ul id="pp-ch-videos" class="popup-list ytt-cardable"></ul>`,
    onShow() {
      if (!channel) return;
      paintChannel();
      if (videos.state) return;
      restoreFeed(
        VIDEOS_KEY,
        videos,
        showLatest,
        ({ opts }) => opts.query && ($("pp-ch-list-title").textContent = `Results for "${opts.query}"`),
        ({ opts }) => opts.url.startsWith(`${base(channel)}/`),
      );
    },
    bind() {
      window.pp.dragScroll($("pp-ch-chips"));
      $("pp-ch-sub").addEventListener("click", subscribeClick);
      $("pp-ch-about").addEventListener("click", () => $("pp-ch-about").classList.toggle("open"));
      $("pp-ch-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const q = $("pp-ch-search").value.trim();
        q ? searchChannel(q) : showLatest();
      });
      $("pp-ch-search").addEventListener("input", () => {
        $("pp-ch-clear").style.display = $("pp-ch-search").value ? "flex" : "none";
      });
      $("pp-ch-clear").addEventListener("click", showLatest);
      $("pp-ch-search-btn").addEventListener("click", () => {
        const q = $("pp-ch-search").value.trim();
        window.pp.pane.scrollTop = 0;
        q ? searchChannel(q) : showLatest();
      });
    },
  });
})();
