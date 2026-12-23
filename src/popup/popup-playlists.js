// === Popup: Playlists ===
// The Playlists header button lists every playlist; opening one shows its
// videos. Playlists are stored by the background (PLAYLIST_* messages) and
// re-render from storage changes, so edits made on YouTube show up live.

(() => {
  const { ICONS, send, el, $, toast, iconBtn, emptyState, videoRow, registerView, showView } = window.pp;

  let plDb = { order: [], lists: {} };
  let openPl = popupState.keep("playlist", () => openPl) || null; // id shown in the playlist view
  let plSelecting = false;    // picking playlists to merge or delete
  const plPicked = new Set();
  let vSelecting = false;     // picking videos to remove
  const vPicked = new Set();

  const plLabel = (n) => `${n} video${n === 1 ? "" : "s"}`;
  const plSend = async (msg, failTitle) => {
    const r = await send(msg);
    if (!r?.success) toast(failTitle || "Something went wrong", r?.error || "Try again", ICONS.close);
    return r?.success ? r : null;
  };
  const metaText = (pl) => [plLabel(pl.videos.length), pl.source ? "From YouTube" : ""].filter(Boolean).join(" · ");

  function playlistRow(pl) {
    const li = el("li", "history-item pp-pl-row");
    const wrap = el("div", "popup-thumb-wrap pp-pl-art");
    const first = pl.videos[0];
    if (first) {
      const img = el("img", "history-thumb");
      img.src = `https://i.ytimg.com/vi/${first.id}/mqdefault.jpg`;
      img.loading = "lazy";
      wrap.append(img);
    } else {
      const ph = el("div", "history-thumb pp-pl-blank");
      ph.innerHTML = ICONS.playlists;
      wrap.append(ph);
    }
    const count = el("span", "pp-pl-count");
    count.innerHTML = `${ICONS.playlists}<b>${pl.videos.length}</b>`;
    wrap.append(count);
    if (plSelecting) wrap.append(el("span", "pp-check"));
    const info = el("div", "history-info");
    const title = el("span", "video-title", pl.name);
    title.title = pl.name;
    const meta = el("div", "video-meta");
    const sub = el("span", "video-channel", metaText(pl));
    meta.append(sub);
    if (!plSelecting && pl.videos.length) {
      const acts = el("div", "item-actions");
      acts.append(
        iconBtn("play", "Play all", () => playPlaylist(pl.id), "primary"),
        iconBtn("shuffle", "Shuffle", () => playPlaylist(pl.id, 0, true)),
      );
      sub.style.paddingRight = "60px";
      meta.append(acts);
    }
    info.append(title, meta);
    li.append(wrap, info);
    li.title = plSelecting ? "Select" : "Open";
    li.classList.toggle("picked", plPicked.has(pl.id));
    li.addEventListener("click", () => {
      if (!plSelecting) return openPlaylist(pl.id);
      plPicked.has(pl.id) ? plPicked.delete(pl.id) : plPicked.add(pl.id);
      renderPlaylists();
    });
    return li;
  }

  // The select-all checkbox: empty, partly (−) or fully (✓) ticked, with a
  // label saying how many are picked.
  function paintSelectAll(btn, picked, total) {
    const all = total > 0 && picked === total;
    btn.classList.toggle("some", picked > 0 && !all);
    btn.classList.toggle("all", all);
    btn.setAttribute("aria-checked", all ? "true" : picked ? "mixed" : "false");
    btn.querySelector(".pp-selall-label").textContent = !picked ? "Select all" : all ? `All ${total} selected` : `${picked} of ${total} selected`;
  }

  function renderPlaylists() {
    const ids = plDb.order.filter((id) => plDb.lists[id]);
    for (const id of [...plPicked]) if (!plDb.lists[id]) plPicked.delete(id);
    $("pp-pl-total").textContent = ids.length;
    $("pp-playlists").replaceChildren(
      ...(ids.length
        ? ids.map((id) => playlistRow(plDb.lists[id]))
        : [
            emptyState({
              icon: "playlists",
              title: "No playlists yet",
              text: "Start one here, or save any video with its playlist button: on YouTube, in your history, or in Browse.",
              actions: [
                { label: "New playlist", primary: true, onClick: newPlaylist },
                { label: "Save from YouTube", onClick: askImport },
              ],
            }),
          ]),
    );
    $("pp-pl-bar").classList.toggle("hidden", !plSelecting);
    $("pp-pl-select").classList.toggle("primary", plSelecting);
    paintSelectAll($("pp-pl-all"), plPicked.size, ids.length);
    $("pp-pl-merge").disabled = plPicked.size < 2;
    $("pp-pl-merge").title = plPicked.size < 2 ? "Pick two or more to merge" : `Merge ${plPicked.size} playlists into one`;
    $("pp-pl-delete").disabled = !plPicked.size;
    $("pp-pl-delete").textContent = plPicked.size ? `Delete ${plPicked.size}` : "Delete";
    if (openPl) renderOpenPlaylist();
  }

  function openPlaylist(id) {
    const fresh = openPl !== id;
    openPl = id;
    vSelecting = false;
    vPicked.clear();
    renderOpenPlaylist();
    showView("playlist", { fresh });
  }

  function renderOpenPlaylist() {
    const pl = plDb.lists[openPl];
    if (!pl) {
      // Deleted (here or in another tab): back to the list.
      openPl = null;
      if (window.pp.isActive("playlist")) showView("playlists");
      return;
    }
    if (window.pp.isActive("playlist")) $("view-title-text").textContent = pl.name;
    $("pp-pl-name").textContent = pl.name;
    $("pp-pl-meta").textContent = metaText(pl);
    $("pp-pl-sync").classList.toggle("hidden", !pl.source);
    $("pp-pl-playall").disabled = $("pp-pl-shuffle").disabled = !pl.videos.length;
    $("pp-v-bar").classList.toggle("hidden", !vSelecting);
    $("pp-v-select").classList.toggle("primary", vSelecting);
    for (const id of [...vPicked]) if (!pl.videos.some((v) => v.id === id)) vPicked.delete(id);
    paintSelectAll($("pp-v-all"), vPicked.size, pl.videos.length);
    $("pp-v-remove").disabled = !vPicked.size;
    $("pp-v-remove").textContent = vPicked.size ? `Remove ${vPicked.size}` : "Remove";
    $("pp-pl-videos").replaceChildren(
      ...(pl.videos.length
        ? pl.videos.map((v, i) => {
            if (vSelecting) {
              const row = videoRow(v, [], () => {
                vPicked.has(v.id) ? vPicked.delete(v.id) : vPicked.add(v.id);
                renderOpenPlaylist();
              });
              row.querySelector(".popup-thumb-wrap").append(el("span", "pp-check"));
              row.classList.toggle("picked", vPicked.has(v.id));
              row.title = "Select";
              return row;
            }
            return videoRow(
              v,
              [
                iconBtn("play", "Play from here", () => playPlaylist(pl.id, i), "primary"),
                iconBtn("close", "Remove from playlist", () => removeVideos(pl.id, [v.id])),
              ],
              () => playPlaylist(pl.id, i),
            );
          })
        : [
            emptyState({
              icon: "playlistAdd",
              title: "This playlist is empty",
              text: "Use the playlist button on any video to add it here.",
              actions: [{ label: "Find videos", primary: true, onClick: () => showView("home") }],
            }),
          ]),
    );
  }

  async function playPlaylist(id, index = 0, shuffle = false) {
    const pl = plDb.lists[id];
    if (!pl?.videos.length) return;
    const videos = pl.videos.map(({ id, title, channel, length }) => ({ id, title, channel, length }));
    if (shuffle) {
      for (let i = videos.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [videos[i], videos[j]] = [videos[j], videos[i]];
      }
      index = 0;
    }
    await send({ action: "PLAYER_PLAY_LIST", videos, index, source: { id, name: pl.name } });
    showView("player", { fresh: true });
    window.pp.refreshPlayer();
  }

  async function removeVideos(id, videoIds) {
    const r = await plSend({ action: "PLAYLIST_REMOVE", id, videoIds }, "Couldn't remove");
    if (r) toast("Removed", `${plLabel(r.removed)} from ${plDb.lists[id]?.name || "playlist"}`, ICONS.trash);
  }

  async function importPlaylist(link) {
    toast("Saving playlist", "Reading it from YouTube…", ICONS.link);
    const r = await plSend({ action: "PLAYLIST_IMPORT_YT", url: link }, "Couldn't save playlist");
    if (!r) return;
    toast(
      r.updated ? "Playlist updated" : "Playlist saved",
      r.updated ? `${r.title}: ${r.added} new` : `${r.title} (${plLabel(r.added)})`,
      ICONS.playlists,
    );
    openFresh(r.id);
  }

  // Open a playlist that was just made (re-read first: the storage change
  // that carries it may not have arrived yet).
  async function openFresh(id) {
    const r = await send({ action: "PLAYLIST_LIST" });
    if (r?.success) plDb = r.db;
    renderPlaylists();
    openPlaylist(id);
  }

  function newPlaylist() {
    yttPromptModal({
      title: "New playlist",
      confirmText: "Create",
      onConfirm: async (name) => {
        const r = await plSend({ action: "PLAYLIST_CREATE", name }, "Couldn't create");
        if (r) openFresh(r.id);
      },
    });
  }
  function askImport() {
    yttPromptModal({
      title: "Save a YouTube playlist",
      placeholder: "Paste the playlist link",
      confirmText: "Save",
      onConfirm: (link) => importPlaylist(link),
    });
  }

  // Hooks for the Player view and Browse.
  Object.assign(window.pp, {
    playlistName: (id) => plDb.lists[id]?.name || null,
    openPlaylist,
    importPlaylist,
  });

  registerView({
    name: "playlists",
    nav: { title: "Playlists", icon: "playlists", order: 30 },
    html: `
      <div class="pp-view-head">
        <h3 class="pp-view-title"><span class="pp-view-name">Your playlists</span><span id="pp-pl-total" class="header-period-tag">0</span></h3>
        <div class="pp-tools">
          ${yttViewToggleHTML()}
          <button class="delete-video-btn popup-refresh" id="pp-pl-import" title="Save a YouTube playlist">${ICONS.link}</button>
          <button class="delete-video-btn popup-refresh" id="pp-pl-select" title="Select playlists to merge or delete">${ICONS.select}</button>
          <button class="delete-video-btn popup-refresh" id="pp-pl-new" title="New playlist">${ICONS.plus}</button>
        </div>
      </div>
      <div id="pp-pl-bar" class="pp-select-bar hidden">
        <button class="pp-selall" id="pp-pl-all" role="checkbox"><span class="pp-box"></span><span class="pp-selall-label"></span></button>
        <button class="header-pill-btn" id="pp-pl-merge">Merge</button>
        <button class="header-pill-btn muted" id="pp-pl-delete">Delete</button>
        <button class="pp-bar-x" id="pp-pl-cancel" title="Done selecting">${ICONS.close}</button>
      </div>
      <ul id="pp-playlists" class="popup-list ytt-cardable"></ul>`,
    bind,
  });

  registerView({
    name: "playlist",
    under: "playlists",
    get title() { return plDb.lists[openPl]?.name || "Playlist"; },
    backTitle: "All playlists",
    html: `
      <div class="pp-view-head">
        <h3 class="pp-view-title"><span id="pp-pl-name" class="pp-view-name"></span><span id="pp-pl-meta" class="header-period-tag"></span></h3>
        <div class="pp-tools">
          ${yttViewToggleHTML()}
          <button class="delete-video-btn popup-refresh hidden" id="pp-pl-sync" title="Get new videos from YouTube">${ICONS.refresh}</button>
          <button class="delete-video-btn popup-refresh" id="pp-pl-rename" title="Rename">${ICONS.edit}</button>
          <button class="delete-video-btn popup-refresh" id="pp-v-select" title="Select videos to remove">${ICONS.select}</button>
          <button class="delete-video-btn popup-refresh" id="pp-pl-remove" title="Delete playlist">${ICONS.trash}</button>
        </div>
      </div>
      <div class="popup-pill-row pp-pl-play">
        <button class="header-pill-btn" id="pp-pl-playall">Play all</button>
        <button class="header-pill-btn muted" id="pp-pl-shuffle">Shuffle</button>
      </div>
      <div id="pp-v-bar" class="pp-select-bar hidden">
        <button class="pp-selall" id="pp-v-all" role="checkbox"><span class="pp-box"></span><span class="pp-selall-label"></span></button>
        <button class="header-pill-btn" id="pp-v-remove">Remove</button>
        <button class="pp-bar-x" id="pp-v-cancel" title="Done selecting">${ICONS.close}</button>
      </div>
      <ul id="pp-pl-videos" class="popup-list ytt-cardable"></ul>`,
  });

  function bind() {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes.ytt_playlists) return;
      plDb = changes.ytt_playlists.newValue || { order: [], lists: {} };
      renderPlaylists();
      window.pp.refreshPlayer(); // its list title may be a renamed playlist
    });
    send({ action: "PLAYLIST_LIST" }).then((r) => {
      if (r?.success) plDb = r.db;
      renderPlaylists();
      window.pp.refreshPlayer();
    });

    $("pp-pl-new").addEventListener("click", newPlaylist);
    $("pp-pl-import").addEventListener("click", askImport);
    const endSelect = () => {
      plSelecting = false;
      plPicked.clear();
      renderPlaylists();
    };
    $("pp-pl-select").addEventListener("click", () => {
      plSelecting = !plSelecting;
      plPicked.clear();
      renderPlaylists();
    });
    $("pp-pl-cancel").addEventListener("click", endSelect);
    $("pp-pl-all").addEventListener("click", () => {
      const ids = plDb.order.filter((id) => plDb.lists[id]);
      const all = plPicked.size === ids.length;
      plPicked.clear();
      if (!all) ids.forEach((id) => plPicked.add(id));
      renderPlaylists();
    });
    $("pp-pl-merge").addEventListener("click", () => {
      const ids = plDb.order.filter((id) => plPicked.has(id)); // in display order
      if (ids.length < 2) return;
      yttPromptModal({
        title: `Merge ${ids.length} playlists`,
        value: ids.map((id) => plDb.lists[id].name).join(" + ").slice(0, 150),
        confirmText: "Merge",
        check: { label: "Delete the original playlists", value: false },
        onConfirm: async (name, deleteOriginals) => {
          const r = await plSend({ action: "PLAYLIST_MERGE", ids, name, deleteOriginals }, "Couldn't merge");
          if (!r) return;
          endSelect();
          toast("Merged", name, ICONS.playlists);
          openFresh(r.id);
        },
      });
    });
    $("pp-pl-delete").addEventListener("click", () => {
      const ids = [...plPicked];
      if (!ids.length) return;
      showConfirmModal({
        title: ids.length === 1 ? "Delete playlist?" : `Delete ${ids.length} playlists?`,
        message: ids.length === 1 ? `"${yttPlEscape(plDb.lists[ids[0]].name)}" will be deleted.` : "They will be deleted. The videos stay on YouTube.",
        confirmText: "Delete",
        onConfirm: async () => {
          if (await plSend({ action: "PLAYLIST_DELETE", ids }, "Couldn't delete")) {
            endSelect();
            toast("Deleted", ids.length === 1 ? "Playlist deleted" : `${ids.length} playlists deleted`, ICONS.trash);
          }
        },
      });
    });

    // One playlist
    $("pp-pl-playall").addEventListener("click", () => playPlaylist(openPl));
    $("pp-pl-shuffle").addEventListener("click", () => playPlaylist(openPl, 0, true));
    $("pp-pl-rename").addEventListener("click", () => {
      const pl = plDb.lists[openPl];
      if (!pl) return;
      yttPromptModal({
        title: "Rename playlist",
        value: pl.name,
        onConfirm: (name) => plSend({ action: "PLAYLIST_RENAME", id: pl.id, name }, "Couldn't rename"),
      });
    });
    $("pp-pl-remove").addEventListener("click", () => {
      const pl = plDb.lists[openPl];
      if (!pl) return;
      showConfirmModal({
        title: "Delete playlist?",
        message: `"${yttPlEscape(pl.name)}" and its list of ${plLabel(pl.videos.length)} will be deleted.`,
        confirmText: "Delete",
        onConfirm: async () => {
          if (await plSend({ action: "PLAYLIST_DELETE", ids: [pl.id] }, "Couldn't delete")) toast("Deleted", pl.name, ICONS.trash);
        },
      });
    });
    $("pp-pl-sync").addEventListener("click", async (e) => {
      const pl = plDb.lists[openPl];
      if (!pl?.source) return;
      const b = e.currentTarget;
      b.classList.add("spinning");
      const r = await plSend({ action: "PLAYLIST_IMPORT_YT", listId: pl.source.listId }, "Couldn't update");
      b.classList.remove("spinning");
      if (r) toast("Updated from YouTube", r.added ? `${plLabel(r.added)} added` : "Already up to date", ICONS.refresh);
    });
    const endVSelect = () => {
      vSelecting = false;
      vPicked.clear();
      renderOpenPlaylist();
    };
    $("pp-v-select").addEventListener("click", () => {
      vSelecting = !vSelecting;
      vPicked.clear();
      renderOpenPlaylist();
    });
    $("pp-v-cancel").addEventListener("click", endVSelect);
    $("pp-v-all").addEventListener("click", () => {
      const pl = plDb.lists[openPl];
      if (!pl) return;
      const all = vPicked.size === pl.videos.length;
      vPicked.clear();
      if (!all) pl.videos.forEach((v) => vPicked.add(v.id));
      renderOpenPlaylist();
    });
    $("pp-v-remove").addEventListener("click", () => {
      const ids = [...vPicked];
      if (!ids.length) return;
      showConfirmModal({
        title: `Remove ${plLabel(ids.length)}?`,
        message: `They will be removed from "${yttPlEscape(plDb.lists[openPl]?.name)}".`,
        confirmText: "Remove",
        onConfirm: async () => {
          await removeVideos(openPl, ids);
          endVSelect();
        },
      });
    });
  }
})();
