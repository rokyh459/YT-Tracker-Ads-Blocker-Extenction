// === Popup bootstrap: mounts the real side sheet inside the extension popup ===
// Replaces init/bootstrap.js in the popup bundle (build.js). Everything the
// side sheet offers (history, filters, channels, analytics, backup, settings)
// runs from the same code as on YouTube; popup.js then adds Browse and Player.

(async () => {
  await initState();

  const sidebar = document.createElement("div");
  sidebar.id = "stats-sidebar";
  sidebar.className = "open ytt-popup";
  sidebar.tabIndex = -1;
  sidebar.insertAdjacentHTML("beforeend", getSidebarHTML());
  document.body.appendChild(sidebar);

  // The charts' hover tooltip (on YouTube, injectStatsUI makes it).
  if (!document.getElementById("stats-tooltip")) {
    const tooltip = document.createElement("div");
    tooltip.id = "stats-tooltip";
    tooltip.className = "stats-tooltip";
    document.body.appendChild(tooltip);
  }

  // The sheet's open/close logic expects its floating toggle button.
  const btn = document.createElement("div");
  btn.id = "stats-toggle-btn";
  btn.hidden = true;
  document.body.appendChild(btn);

  window.yttSheetScroll = restoreSheetState(sidebar);
  bindSidebarEvents(sidebar, btn, { isDragging: false });
  isStatsOpen = true;
  renderStats();

  window.yttPopupSidebar = sidebar;
  document.dispatchEvent(new CustomEvent("ytt-popup-ready", { detail: sidebar }));
})();
