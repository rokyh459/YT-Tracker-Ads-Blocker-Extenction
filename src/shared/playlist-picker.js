// === Playlist picker and small dialogs ===
// Shared by YouTube pages, the side sheet and the popup.
//   yttOpenPlaylistPicker(video)  tick the playlists a video belongs in, or
//                                 make a new one with it
//   yttPromptModal({...})         ask for a name (and optionally a yes/no)
// Changes go to the background (PLAYLIST_* messages), the only writer.

const YTT_PL_ICON = {
  add: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="15" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="11" y2="18"/><line x1="18" y1="13" x2="18" y2="21"/><line x1="14" y1="17" x2="22" y2="17"/></svg>`,
  list: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  close: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  plus: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
};

const yttPlSend = (msg) =>
  new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (r) => {
        void chrome.runtime.lastError;
        resolve(r || { success: false, error: "No response" });
      });
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });

const yttPlToast = (eyebrow, message, icon = YTT_PL_ICON.add) => {
  if (typeof window.showActionToast === "function") window.showActionToast({ eyebrow, message, icon, duration: 2200 });
};

const yttPlEscape = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The extension's glass scrollbar on a scrolling element (`scroller`, inside
// a positioned `host`). The loader and styles are in shared/glass-auto.js.
async function yttGlassScroll(scroller, host) {
  try {
    const gs = await yttGlassLoad();
    scroller.setAttribute("data-glass-scroll", "hidden");
    const bar = gs.createGlassScroll(scroller, { axis: "y", container: host });
    new ResizeObserver(() => bar.update()).observe(scroller);
    new MutationObserver(() => bar.update()).observe(scroller, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    return bar;
  } catch {
    return null; // the native scrollbar still works
  }
}

// A dialog in the sheet's modal style. Returns { overlay, box, close }.
function yttPlDialog(className, html) {
  const overlay = document.createElement("div");
  overlay.className = "stats-modal-overlay ytt-pl-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `<div class="stats-modal ytt-pl-dialog ${className}">${html}</div>`;
  document.body.appendChild(overlay);
  const box = overlay.firstElementChild;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.classList.remove("visible");
    document.removeEventListener("keydown", onKey, true);
    if (typeof restoreIsolation === "function") restoreIsolation();
    setTimeout(() => overlay.remove(), 250);
  };
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    if (e.target?.closest?.("[data-esc-local]")) return; // the field handles it
    e.stopPropagation();
    close();
  };
  document.addEventListener("keydown", onKey, true);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
  // Clicks inside must not reach the YouTube page (links under the overlay).
  overlay.addEventListener("click", (e) => e.stopPropagation());
  requestAnimationFrame(() => {
    overlay.classList.add("visible");
    if (typeof isolateModal === "function") isolateModal(overlay);
  });
  return { overlay, box, close };
}

// Ask for a name. `check` adds a yes/no option: { label, value }.
function yttPromptModal({ title, value = "", placeholder = "Playlist name", confirmText = "Save", check = null, onConfirm }) {
  const { box, close } = yttPlDialog(
    "ytt-pl-prompt",
    `<h2 class="stats-modal-title">${yttPlEscape(title)}</h2>
     <input class="ytt-pl-input" type="text" maxlength="150" placeholder="${yttPlEscape(placeholder)}" value="${yttPlEscape(value)}" spellcheck="false">
     ${check ? `<label class="ytt-pl-check-row"><input type="checkbox" ${check.value ? "checked" : ""}><span>${yttPlEscape(check.label)}</span></label>` : ""}
     <div class="stats-modal-actions">
       <button class="modal-btn secondary" data-act="cancel">Cancel</button>
       <button class="modal-btn danger" data-act="ok">${yttPlEscape(confirmText)}</button>
     </div>`,
  );
  const input = box.querySelector(".ytt-pl-input");
  const ok = () => {
    const v = input.value.trim();
    if (!v) return input.focus();
    close();
    onConfirm(v, check ? box.querySelector(".ytt-pl-check-row input").checked : undefined);
  };
  box.querySelector('[data-act="cancel"]').onclick = close;
  box.querySelector('[data-act="ok"]').onclick = ok;
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); ok(); }
  });
  setTimeout(() => { input.focus(); input.select(); }, 60);
}

// Pick the playlists a video belongs in. Each row is a switch: ticking adds
// the video, unticking removes it, and the row itself says what happened
// (a toast would sit under the dialog's backdrop). A whole list works too:
// { id: <first video>, title, channel, videos: [...] }. A playlist counts as
// having it when it has every one of them; ticking adds the missing ones,
// and a new playlist starts with all of them, named after the list.
// Instead of `videos`, `load: async () => videos` opens the dialog at once and
// fills it when they arrive (`describe(videos)` then rewrites the sub line).
async function yttOpenPlaylistPicker(video, { focusNew = false } = {}) {
  if (!video?.id) return;
  let items = video.videos?.length ? video.videos : video.load ? [] : [video];
  let ids = new Set(items.map((v) => v.id));
  const isGroup = items.length > 1 || !!video.videos || !!video.load;
  let ready = !video.load; // the videos are known
  const thumb = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/mqdefault.jpg`;
  const { box, close } = yttPlDialog(
    "ytt-pl-picker",
    `<div class="ytt-pl-head">
       <h2 class="stats-modal-title">Save to playlist</h2>
       <button class="ytt-pl-x" title="Close">${YTT_PL_ICON.close}</button>
     </div>
     <div class="ytt-pl-video${isGroup ? " ytt-pl-group" : ""}">
       <span class="ytt-pl-video-art"><img src="${thumb}" alt="">${
         isGroup ? `<span class="ytt-pl-video-count">${YTT_PL_ICON.list}<b>${ready ? items.length : "…"}</b></span>` : ""
       }</span>
       <div class="ytt-pl-video-text">
         <span class="ytt-pl-video-title">${yttPlEscape(video.title || "This video")}</span>
         <span class="ytt-pl-video-line">
           <span class="ytt-pl-video-sub">${yttPlEscape(video.channel || "")}</span>
           <span class="ytt-pl-summary"><span class="ytt-pl-summary-icon"></span><span class="ytt-pl-summary-text"></span></span>
         </span>
       </div>
     </div>
     <input class="ytt-pl-input ytt-pl-filter ytt-pl-hide" type="text" placeholder="Find a playlist" spellcheck="false">
     <div class="ytt-pl-scroll"><ul class="ytt-pl-options"><li class="ytt-pl-empty">Loading…</li></ul></div>
     <div class="ytt-pl-foot">
       <button class="ytt-pl-new-btn" type="button">${YTT_PL_ICON.plus}<span>New playlist</span></button>
       <form class="ytt-pl-new ytt-pl-hide" data-esc-local>
         <input class="ytt-pl-input ytt-pl-new-name" type="text" maxlength="150" placeholder="Name the new playlist" spellcheck="false" data-esc-local>
         <button class="modal-btn danger" type="submit">Create</button>
         <button class="ytt-pl-x ytt-pl-new-cancel" type="button" title="Cancel">${YTT_PL_ICON.close}</button>
       </form>
       <button class="modal-btn secondary ytt-pl-done" type="button">Done</button>
     </div>`,
  );
  box.querySelector(".ytt-pl-x").onclick = close;
  const listEl = box.querySelector(".ytt-pl-options");
  yttGlassScroll(listEl, box.querySelector(".ytt-pl-scroll"));
  const filter = box.querySelector(".ytt-pl-filter");
  const nameInput = box.querySelector(".ytt-pl-new-name");
  const summary = box.querySelector(".ytt-pl-summary");
  const newBtn = box.querySelector(".ytt-pl-new-btn");
  const newForm = box.querySelector(".ytt-pl-new");
  const doneBtn = box.querySelector(".ytt-pl-done");
  // A whole list: until something is ticked or created here, the main button
  // saves it as a playlist of its own (named after it); after that it's Done.
  let changed = false;
  const paintDone = () => {
    const saveAll = isGroup && !changed;
    doneBtn.textContent = saveAll ? "Save as playlist" : "Done";
    doneBtn.classList.toggle("danger", saveAll);
    doneBtn.classList.toggle("secondary", !saveAll);
    doneBtn.disabled = saveAll && (!ready || !items.length);
  };
  const markChanged = () => {
    changed = true;
    paintDone();
  };
  doneBtn.onclick = async () => {
    if (!isGroup || changed) return close();
    if (!ready || !items.length || doneBtn.disabled) return;
    const name = (video.title || "Playlist").slice(0, 150);
    doneBtn.disabled = true;
    const r = await yttPlSend({ action: "PLAYLIST_CREATE", name, videos: items });
    if (!r.success) {
      doneBtn.disabled = false;
      summary.querySelector(".ytt-pl-summary-text").textContent = "Couldn't save";
      return;
    }
    close();
    window.showActionToast?.({ eyebrow: "Saved as playlist", message: `${name} (${count(items.length)})`, icon: YTT_PL_ICON.list, duration: 2200 });
  };
  paintDone();
  // "New playlist" turns the footer into a name field; Esc or ✕ turns it back.
  const naming = (on) => {
    newBtn.classList.toggle("ytt-pl-hide", on);
    doneBtn.classList.toggle("ytt-pl-hide", on);
    newForm.classList.toggle("ytt-pl-hide", !on);
    // A list's new playlist is named after it to start with.
    if (on && isGroup && video.title && !nameInput.value) nameInput.value = video.title.slice(0, 150);
    if (on) setTimeout(() => (nameInput.focus(), nameInput.select()), 30);
    else nameInput.value = "";
  };
  newBtn.onclick = () => naming(true);
  box.querySelector(".ytt-pl-new-cancel").onclick = () => naming(false);
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); naming(false); newBtn.focus(); }
  });
  let db = { order: [], lists: {} };

  const count = (n) => `${n} video${n === 1 ? "" : "s"}`;
  const hasAll = (pl) => {
    if (!items.length) return false;
    const have = new Set(pl.videos.map((v) => v.id));
    return items.every((v) => have.has(v.id));
  };
  const updateSummary = () => {
    const names = db.order.filter((id) => hasAll(db.lists[id])).map((id) => db.lists[id].name);
    const text = names.length ? `Saved in ${names.length === 1 ? names[0] : `${names.length} playlists`}` : "Not saved yet";
    summary.querySelector(".ytt-pl-summary-text").textContent = text;
    summary.querySelector(".ytt-pl-summary-icon").innerHTML = names.length ? YTT_PL_ICON.check : YTT_PL_ICON.add;
    summary.title = names.length > 1 ? names.join(", ") : text;
    summary.classList.toggle("on", names.length > 0);
  };

  function row(id) {
    const pl = db.lists[id];
    const inIt = () => hasAll(pl);
    const li = document.createElement("li");
    li.className = "ytt-pl-option";
    li.dataset.name = pl.name.toLowerCase();
    const first = pl.videos.find((v) => !ids.has(v.id)) || pl.videos[0];
    li.innerHTML = `
      <span class="ytt-pl-art">${first ? `<img src="https://i.ytimg.com/vi/${encodeURIComponent(first.id)}/default.jpg" alt="">` : YTT_PL_ICON.list}</span>
      <span class="ytt-pl-text">
        <span class="ytt-pl-name">${yttPlEscape(pl.name)}</span>
        <span class="ytt-pl-count"></span>
      </span>
      <span class="ytt-pl-state"></span>
      <span class="ytt-pl-box">${YTT_PL_ICON.check}</span>`;
    const paint = (note) => {
      const on = inIt();
      li.classList.toggle("on", on);
      li.setAttribute("aria-checked", on);
      li.querySelector(".ytt-pl-count").textContent = count(pl.videos.length);
      const state = li.querySelector(".ytt-pl-state");
      state.textContent = note || "";
      state.classList.toggle("show", !!note);
    };
    li.setAttribute("role", "checkbox");
    li.tabIndex = 0;
    let noteTimer = null;
    const toggle = async () => {
      if (li.classList.contains("busy")) return;
      const on = inIt();
      li.classList.add("busy");
      const have = new Set(pl.videos.map((v) => v.id));
      const missing = items.filter((v) => !have.has(v.id));
      const r = await yttPlSend(
        on ? { action: "PLAYLIST_REMOVE", id, videoIds: [...ids] } : { action: "PLAYLIST_ADD", id, videos: missing },
      );
      li.classList.remove("busy");
      if (!r.success) return li.flash("Couldn't save");
      pl.videos = on ? pl.videos.filter((v) => !ids.has(v.id)) : [...pl.videos, ...missing];
      li.flash(on ? "Removed" : isGroup ? `Added ${missing.length}` : "Saved");
      markChanged();
      updateSummary();
    };
    li.flash = (note) => {
      clearTimeout(noteTimer);
      paint(note);
      noteTimer = setTimeout(() => paint(), 1600);
    };
    li.onclick = toggle;
    li.onkeydown = (e) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); }
    };
    paint();
    return li;
  }

  const render = () => {
    listEl.innerHTML = "";
    if (!db.order.length) {
      listEl.innerHTML = `<li class="ytt-pl-empty">No playlists yet. Make the first one below.</li>`;
      naming(true);
    } else {
      for (const id of db.order) listEl.appendChild(row(id));
    }
    filter.classList.toggle("ytt-pl-hide", db.order.length < 7);
    updateSummary();
  };
  filter.addEventListener("input", () => {
    const q = filter.value.trim().toLowerCase();
    listEl.querySelectorAll(".ytt-pl-option").forEach((li) => li.classList.toggle("ytt-pl-hide", !!q && !li.dataset.name.includes(q)));
  });

  box.querySelector(".ytt-pl-new").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return nameInput.focus();
    const r = await yttPlSend({ action: "PLAYLIST_CREATE", name, videos: items });
    if (!r.success) {
      nameInput.setCustomValidity(r.error || "Couldn't create it");
      nameInput.reportValidity();
      setTimeout(() => nameInput.setCustomValidity(""), 2000);
      return;
    }
    naming(false);
    markChanged();
    const l = await yttPlSend({ action: "PLAYLIST_LIST" });
    if (!l.success) return;
    db = l.db;
    render();
    // New playlists go first in the list.
    const li = listEl.querySelector(".ytt-pl-option");
    li?.flash("Created");
    listEl.scrollTop = 0;
  });

  const listing = yttPlSend({ action: "PLAYLIST_LIST" });
  if (!ready) {
    // A list whose videos are still being read: say so in the dialog.
    newBtn.disabled = true;
    summary.querySelector(".ytt-pl-summary-text").textContent = "Loading…";
    summary.querySelector(".ytt-pl-summary-icon").innerHTML = YTT_PL_ICON.list;
    listEl.innerHTML = `<li class="ytt-pl-empty ytt-pl-loading"><span class="ytt-pl-spinner"></span>Loading the playlist's videos…</li>`;
    let error = "";
    try {
      items = (await video.load()) || [];
    } catch (e) {
      error = e?.message || "";
    }
    if (!box.isConnected) return; // closed meanwhile
    ids = new Set(items.map((v) => v.id));
    ready = true;
    newBtn.disabled = false;
    const countEl = box.querySelector(".ytt-pl-video-count b");
    if (countEl) countEl.textContent = items.length;
    paintDone();
    if (!items.length) {
      summary.querySelector(".ytt-pl-summary-text").textContent = "Nothing to save";
      summary.querySelector(".ytt-pl-summary-icon").innerHTML = YTT_PL_ICON.close;
      newBtn.disabled = true;
      listEl.innerHTML = `<li class="ytt-pl-empty">${yttPlEscape(error ? `Couldn't load it: ${error}` : "This playlist is empty or private.")}</li>`;
      return;
    }
    if (video.describe) box.querySelector(".ytt-pl-video-sub").textContent = video.describe(items);
  }
  const r = await listing;
  if (!box.isConnected) return;
  if (r.success) {
    db = r.db;
    render();
    if (focusNew) naming(true);
  } else listEl.innerHTML = `<li class="ytt-pl-empty">Couldn't load playlists.</li>`;
}

window.yttOpenPlaylistPicker = yttOpenPlaylistPicker;
window.yttPromptModal = yttPromptModal;
