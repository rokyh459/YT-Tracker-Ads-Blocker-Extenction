// === List / card layout switch ===
// One two-way switch (rows | cards) over the watch history and the popup's
// video lists (Home, Search, a channel, playlists). Rows put the thumbnail
// beside the text; cards are a grid with the thumbnail on top. The choice is
// shared by every list, remembered (chrome.storage.local) and follows along in
// other tabs and the popup. Lists opt in with the class `ytt-cardable`; the
// layout comes from html[data-ytt-view] (view-mode.css).

const YTT_VIEW_KEY = "ytt_list_view";
let yttViewMode = "list";

const yttViewIcons = {
  list: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="7" height="5" rx="1.5"/><rect x="3" y="15" width="7" height="5" rx="1.5"/><line x1="14" y1="6.5" x2="21" y2="6.5"/><line x1="14" y1="17.5" x2="21" y2="17.5"/></svg>`,
  cards: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>`,
};

// The switch's markup, for templates. Clicks are handled below for every copy.
function yttViewToggleHTML() {
  const btn = (mode, title) =>
    `<button type="button" class="ytt-view-opt" data-mode="${mode}" title="${title}" aria-label="${title}" aria-pressed="${yttViewMode === mode}">${yttViewIcons[mode]}</button>`;
  return `<div class="ytt-view-toggle" role="group" aria-label="Layout" data-active="${yttViewMode}">${btn("list", "List view")}${btn("cards", "Card view")}</div>`;
}

function yttApplyViewMode(mode) {
  yttViewMode = mode === "cards" ? "cards" : "list";
  document.documentElement.dataset.yttView = yttViewMode;
  document.querySelectorAll(".ytt-view-toggle").forEach((t) => {
    t.dataset.active = yttViewMode;
    t.querySelectorAll(".ytt-view-opt").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === yttViewMode)));
  });
  document.dispatchEvent(new CustomEvent("ytt-view-mode", { detail: yttViewMode }));
}

// The videos on screen in lists that change layout, at most `max` of them.
function yttVisibleCardItems(max = 40) {
  const vh = window.innerHeight;
  const out = [];
  for (const list of document.querySelectorAll(".ytt-cardable")) {
    for (const li of list.children) {
      if (!li.classList.contains("history-item")) continue;
      const r = li.getBoundingClientRect();
      if (r.height && r.bottom > 0 && r.top < vh) out.push(li);
      if (out.length >= max) return out;
    }
  }
  return out;
}

// Keep the first video on screen where it is when the layout changes height.
function yttScrollAnchor() {
  const li = yttVisibleCardItems(1)[0];
  if (!li) return () => {};
  let pane = li.parentElement;
  while (pane && pane !== document.body && !/(auto|scroll)/.test(getComputedStyle(pane).overflowY)) pane = pane.parentElement;
  if (!pane || pane === document.body) return () => {};
  const before = li.getBoundingClientRect().top;
  return () => {
    pane.scrollTop += li.getBoundingClientRect().top - before;
  };
}

// Switch with an animation (FLIP): note where each video on screen is,
// switch, then play each one from its old place and size to its new one.
// The picture slides and resizes, the text fades in. It all happens inside
// the list's own scroll pane, so nothing slides over the header. Reduced
// motion: it just switches.
const YTT_VIEW_EASE = "cubic-bezier(0.2, 0, 0, 1)";
const YTT_VIEW_MS = 380;
function yttThumbOf(li) {
  return li.querySelector(".popup-thumb-wrap") || li.querySelector(".history-thumb");
}
function yttTextOf(li) {
  const info = li.querySelector(".history-info");
  if (!info) return [];
  return getComputedStyle(info).display === "contents" ? [...info.children] : [info];
}
function yttSetViewMode(mode) {
  const next = mode === "cards" ? "cards" : "list";
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (next === yttViewMode || reduce || typeof Element.prototype.animate !== "function") {
    yttApplyViewMode(next);
  } else {
    const before = new Map();
    for (const li of yttVisibleCardItems(60)) {
      li.getAnimations?.({ subtree: true }).forEach((an) => an.cancel());
      const thumb = yttThumbOf(li);
      before.set(li, { box: li.getBoundingClientRect(), thumb: thumb?.getBoundingClientRect() });
    }
    const restoreScroll = yttScrollAnchor();
    // The rows' own CSS transitions (padding, borders...) would all fire at
    // once on the swap: off for that moment.
    const root = document.documentElement;
    root.classList.add("ytt-view-switching");
    yttApplyViewMode(next);
    restoreScroll();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("ytt-view-switching")));
    const timing = { duration: YTT_VIEW_MS, easing: YTT_VIEW_EASE };
    for (const li of yttVisibleCardItems(60)) {
      const old = before.get(li);
      const text = yttTextOf(li);
      if (!old) {
        // Wasn't on screen before: just fades in.
        li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
        continue;
      }
      const box = li.getBoundingClientRect();
      const dx = old.box.left - box.left;
      const dy = old.box.top - box.top;
      li.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], timing);
      const thumb = yttThumbOf(li);
      if (thumb && old.thumb) {
        const t = thumb.getBoundingClientRect();
        if (t.width && t.height) {
          const tx = old.thumb.left - t.left - dx;
          const ty = old.thumb.top - t.top - dy;
          thumb.animate(
            [
              { transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${old.thumb.width / t.width}, ${old.thumb.height / t.height})` },
              { transformOrigin: "0 0", transform: "none" },
            ],
            timing,
          );
        }
      }
      text.forEach((el) =>
        el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { duration: YTT_VIEW_MS, easing: "ease-out" }),
      );
    }
  }
  // Saved as `next` (the animated switch applies it a frame later); other
  // tabs and the popup pick it up from the storage change.
  try {
    chrome.storage.local.set({ [YTT_VIEW_KEY]: next }).catch(() => {});
  } catch {}
}

(() => {
  yttApplyViewMode("list");
  try {
    chrome.storage.local.get(YTT_VIEW_KEY).then((r) => yttApplyViewMode(r?.[YTT_VIEW_KEY])).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[YTT_VIEW_KEY]) return;
      yttApplyViewMode(changes[YTT_VIEW_KEY].newValue);
    });
  } catch {}
  // Capture phase: the sheet stops some clicks from bubbling.
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest?.(".ytt-view-toggle .ytt-view-opt");
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.mode !== yttViewMode) yttSetViewMode(b.dataset.mode);
    },
    true,
  );
})();
