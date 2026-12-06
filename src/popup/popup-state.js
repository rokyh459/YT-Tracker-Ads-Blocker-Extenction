// === Popup: reopen where it was left ===
// Chrome throws the popup's page away each time it closes. What was on screen
// (view, scroll position, filters, typed text) is kept in localStorage: it can
// be written at once while the popup is closing.

const popupState = (() => {
  const KEY = "ytt_popup_state";
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {}
  const parts = {};
  let started = false;
  let timer = 0;

  function save() {
    clearTimeout(timer);
    timer = 0;
    if (!started) return;
    const now = {};
    for (const [k, get] of Object.entries(parts)) now[k] = get();
    try {
      localStorage.setItem(KEY, JSON.stringify(now));
    } catch {}
  }
  const soon = () => (timer ||= setTimeout(save, 200));
  ["scroll", "click", "input", "keyup"].forEach((t) => document.addEventListener(t, soon, { capture: true, passive: true }));
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => document.hidden && save());

  // Scroll a pane to `top` and keep it there while its content loads, until
  // it has settled or the user scrolls.
  let held = null;
  function scrollTo(pane, top) {
    held = null;
    pane.scrollTop = top;
    if (!(top > 0)) return;
    const h = (held = { pane, top });
    const giveUp = Date.now() + 8000;
    let reached = 0;
    const step = () => {
      if (held !== h) return;
      if (Math.abs(pane.scrollTop - top) > 1) {
        pane.scrollTop = top;
        reached = 0;
      } else reached ||= Date.now();
      if ((reached && Date.now() - reached > 1000) || Date.now() > giveUp) held = null;
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const letGo = () => (held = null);
  ["wheel", "touchmove", "pointerdown"].forEach((t) => window.addEventListener(t, letGo, { capture: true, passive: true }));
  window.addEventListener("keydown", (e) => /^(Arrow|Page|Home|End| )/.test(e.key) && letGo(), true);

  return {
    // Keep a value: `get` reads it when saving; returns what was saved.
    keep(key, get) {
      parts[key] = get;
      return saved[key];
    },
    // Everything is back in place: from now on, save changes.
    start: () => (started = true),
    scrollTo,
    // Where a pane is, or is on its way to.
    scrollOf: (pane) => (held?.pane === pane ? held.top : pane.scrollTop),
  };
})();

// The sheet's own views (history, analytics, settings...): called once its
// HTML is in place, before it first renders.
function restoreSheetState(sidebar) {
  const body = sidebar.querySelector(".stats-body");
  const inExtra = () => sidebar.classList.contains("popup-extra");
  const searches = ["history-search", "channel-search", "channel-videos-search"];
  const s = popupState.keep("sheet", () => ({
    view: activeView,
    back: viewHistory,
    day: selectedDayFilter,
    channel: selectedChannelForVideos,
    year: selectedHeatmapYear,
    filtersHidden: isFilterCollapsed,
    rows: loadedVideoCount,
    searches: searches.map((id) => document.getElementById(`${id}-input`)?.value || ""),
    scroll: { ...scroll, ...(inExtra() ? {} : { [shown]: popupState.scrollOf(body) }) },
  }));
  if (s) {
    activeView = s.view;
    viewHistory = s.back;
    selectedDayFilter = s.day;
    selectedChannelForVideos = s.channel;
    selectedHeatmapYear = s.year;
    isFilterCollapsed = s.filtersHidden;
    firstBatchSize = s.rows;
    searches.forEach((id, i) => {
      const input = document.getElementById(`${id}-input`);
      const clear = document.getElementById(`${id}-clear`);
      if (input) input.value = s.searches[i];
      if (clear) clear.style.display = s.searches[i] ? "flex" : "none";
    });
    [historySearchQuery, channelSearchQuery, channelVideosSearchQuery] = s.searches.map((q) => q.trim().toLowerCase());
  }

  // These views share one scroll pane too: each keeps its own spot (a
  // channel's videos only until another view is opened).
  const scroll = s?.scroll || {};
  let shown = activeView;
  let shownChannel = selectedChannelForVideos;
  const show = _switchViewInternal;
  _switchViewInternal = (view) => {
    const same = view === shown && (view !== "channel-videos" || shownChannel === selectedChannelForVideos);
    if (!same) {
      if (!inExtra()) scroll[shown] = popupState.scrollOf(body);
      delete scroll["channel-videos"];
    }
    show(view);
    shown = view;
    shownChannel = selectedChannelForVideos;
    if (!same) popupState.scrollTo(body, scroll[view] || 0);
  };
  return {
    leave: () => (scroll[shown] = popupState.scrollOf(body)),
    enter: () => popupState.scrollTo(body, scroll[shown] || 0),
  };
}
