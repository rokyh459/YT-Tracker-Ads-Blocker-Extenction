// === GitHub Sync: the settings card (Backup & Restore view) ===
// The background (src/sync/github-sync.js) does the work; this card edits its
// settings, runs "Sign in with GitHub" and shows how the last sync went. No
// token ever reaches the page; it only learns who is signed in.

// Icons in the sheet's style (24-unit grid, 2px stroke, round joins).
const ghSvg = (body) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ghIcons = {
  github: ghSvg(`<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path>`),
  sync: ghSvg(`<polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>`),
  repo: ghSvg(`<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>`),
  monitor: ghSvg(`<rect x="2" y="3" width="20" height="14" rx="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line>`),
  clock: ghSvg(`<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>`),
  check: ghSvg(`<polyline points="20 6 9 17 4 12"></polyline>`),
  upload: ghSvg(`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line>`),
  copy: ghSvg(`<rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>`),
};
const ghSyncIcon = ghIcons.github;
const GH_UNITS = { minutes: "min", hours: "hr", days: "days" };

function githubSyncSectionHTML() {
  // Same anatomy as every other row in the sheet: icon, label, description,
  // then the control (beside it, or below it for a vertical row).
  const info = (icon, label, desc, descId = "") => `
      <div class="settings-item-info">
        <div class="label-with-icon">
          <span class="item-icon">${icon}</span>
          <span class="settings-item-label">${label}</span>
        </div>
        <span class="settings-item-desc"${descId ? ` id="${descId}"` : ""}>${desc}</span>
      </div>`;
  const field = (label, id, placeholder, wide = false, extra = "") => `
      <label class="gh-field${wide ? " gh-field-wide" : ""}">
        <span>${label}</span>
        <input type="text" id="${id}" class="settings-text-input" placeholder="${placeholder}" spellcheck="false" autocomplete="off"${extra}>
      </label>`;
  return `
    <div class="settings-section" id="gh-sync-section">
      <h4 class="section-title">GitHub Sync</h4>
      <div class="settings-card">
        <div class="settings-item">
          ${info(ghIcons.sync, "Sync Automatically", "Combine your history, playlists and settings across browsers")}
          <label class="toggle-switch"><input type="checkbox" id="gh-enabled"><span class="toggle-slider"></span></label>
        </div>

        <div class="settings-item" id="gh-account-row">
          ${info(ghIcons.github, "GitHub Account", "Not signed in", "gh-account-desc")}
          <div class="gh-row-action" id="gh-account-action"></div>
        </div>
        <div class="settings-item vertical" id="gh-code-row" hidden>
          <div class="gh-code-box">
            <span class="settings-item-desc">Enter this code on GitHub and approve. This page keeps waiting.</span>
            <code class="gh-code" id="gh-code"></code>
            <div class="gh-code-actions">
              <button id="gh-cancel" class="small-action-btn secondary">Cancel</button>
              <button id="gh-open" class="small-action-btn">${ghIcons.copy} Copy & open GitHub</button>
            </div>
          </div>
        </div>

        <div class="settings-item vertical">
          ${info(ghIcons.repo, "Repository", "A private repo that holds the sync file", "gh-repo-desc")}
          <div class="gh-fields">
            ${field("Owner / name", "gh-repo", "your-name/youtube-data", true)}
            ${field("Branch", "gh-branch", "main")}
            ${field("File", "gh-path", "ytt-sync.json")}
          </div>
        </div>

        <div class="settings-item vertical">
          ${info(ghIcons.monitor, "This Browser", "Its name in the sync file")}
          <input type="text" id="gh-device" class="settings-text-input" placeholder="e.g. Laptop" maxlength="40" spellcheck="false">
        </div>

        <div class="settings-item vertical">
          ${info(ghIcons.clock, "Sync Every", "Also syncs when the browser starts")}
          <div class="settings-input-group side-by-side">
            <div class="interval-input-wrapper">
              <button class="interval-btn minus" id="gh-interval-minus">−</button>
              <input type="number" id="gh-interval-value" class="interval-value" value="15" min="1" style="width: 100%;">
              <button class="interval-btn plus" id="gh-interval-plus">+</button>
            </div>
            <div class="custom-dropdown tiny" id="gh-interval-unit-dropdown" data-value="minutes">
              <div class="dropdown-trigger">
                <span>min</span>
                <svg class="dropdown-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
              </div>
              <div class="dropdown-menu">
                ${Object.entries(GH_UNITS).map(([v, l]) => `<div class="dropdown-item" data-value="${v}">${l}</div>`).join("")}
              </div>
            </div>
          </div>
        </div>

        <div class="settings-item vertical">
          <div class="gh-status" id="gh-status" data-state="idle">
            <span class="gh-dot"></span>
            <span class="gh-status-text"><span class="gh-status-main"></span><span class="gh-status-sub"></span></span>
          </div>
          <div class="gh-actions">
            <button id="gh-test" class="small-action-btn secondary" title="Check the account and repo">${ghIcons.check} Test</button>
            <button id="gh-push" class="small-action-btn secondary" title="Upload this browser's data without taking in the others'">${ghIcons.upload} Back up</button>
            <button id="gh-sync" class="small-action-btn" title="Upload, and take in the other browsers' data">${ghIcons.sync} Sync now</button>
          </div>
        </div>
      </div>
    </div>`;
}

function ghSend(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (r) => {
        if (chrome.runtime.lastError) resolve({ success: false, error: chrome.runtime.lastError.message });
        else resolve(r || { success: false, error: "No answer from the extension" });
      });
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });
}

function ghAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ts).toLocaleString();
}

function bindGithubSyncUI() {
  const $ = (id) => document.getElementById(id);
  const section = $("gh-sync-section");
  if (!section) return;
  let note = null; // a one-off message (Test result) shown instead of the status

  let lastApp = null;
  const renderStatus = (status = {}) => {
    const box = $("gh-status");
    if (!box) return;
    ["gh-test", "gh-push", "gh-sync"].forEach((id) => $(id) && ($(id).disabled = !!status.running));
    let state = "idle";
    let main = "Not synced yet";
    let sub = "";
    if (status.running) [state, main] = ["running", "Syncing…"];
    else if (note) [state, main] = [note.error ? "error" : "ok", note.text];
    else if (status.lastError) [state, main, sub] = ["error", "Last sync failed", status.lastError];
    else if (status.lastSync) {
      [state, main] = ["ok", `Synced ${ghAgo(status.lastSync)}`];
      sub = status.devices?.length ? `Browsers: ${status.devices.join(", ")}` : "";
    }
    box.dataset.state = state;
    box.querySelector(".gh-status-main").textContent = main;
    box.querySelector(".gh-status-sub").textContent = sub;
    // Point at the install page only when the app is what's missing.
    const desc = $("gh-repo-desc");
    const err = note?.text || status.lastError || "";
    if (desc) {
      desc.textContent = "A private repo that holds the sync file";
      if (lastApp?.installUrl && /isn't installed|install the app/i.test(err)) {
        const a = document.createElement("a");
        a.href = lastApp.installUrl;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "Install the app on it";
        desc.append(". ", a);
      }
    }
  };

  const save = (settings) => ghSend({ action: "GITHUB_SAVE_SETTINGS", settings });

  // ─── Account: signed out / waiting for the code / signed in ───
  let pollTimer = null;
  const stopPoll = () => {
    clearInterval(pollTimer);
    pollTimer = null;
  };
  const renderAccount = (r) => {
    const action = $("gh-account-action");
    if (!action) return stopPoll();
    lastApp = r.app || null;
    const s = r.settings || {};
    const desc = $("gh-account-desc");
    const pending = !s.signedIn && r.pending?.userCode ? r.pending : null;
    $("gh-code-row").hidden = !pending;
    action.hidden = !!pending;

    if (s.signedIn) {
      stopPoll();
      desc.textContent = "Signed in as ";
      const who = document.createElement("span");
      who.className = "gh-login";
      who.textContent = s.login ? "@" + s.login : "GitHub";
      desc.append(who);
      action.innerHTML = `<button id="gh-signout" class="small-action-btn secondary">Sign out</button>`;
      $("gh-signout").onclick = async () => {
        await ghSend({ action: "GITHUB_SIGN_OUT" });
        refresh();
      };
      return;
    }
    if (pending) {
      desc.textContent = "Waiting for you to approve on GitHub…";
      $("gh-code").textContent = pending.userCode;
      $("gh-open").onclick = async () => {
        try {
          await navigator.clipboard.writeText(pending.userCode);
        } catch {}
        window.open(pending.url, "_blank", "noopener");
      };
      $("gh-cancel").onclick = async () => {
        await ghSend({ action: "GITHUB_SIGN_IN_CANCEL" });
        refresh();
      };
      if (!pollTimer) pollTimer = setInterval(refresh, 2000);
      return;
    }
    stopPoll();
    const ready = !r.app || r.app.ready;
    desc.textContent = r.pending?.error || (ready ? "Not signed in" : "Sign-in isn't set up in this build");
    action.innerHTML = `<button id="gh-signin" class="small-action-btn">${ghIcons.github} Sign in</button>`;
    $("gh-signin").disabled = !ready;
    $("gh-signin").onclick = async () => {
      $("gh-signin").disabled = true;
      const res = await ghSend({ action: "GITHUB_SIGN_IN" });
      if (!res.success) {
        $("gh-signin").disabled = false;
        desc.textContent = res.error;
        return;
      }
      refresh();
    };
  };

  const fill = (r) => {
    const s = r.settings;
    $("gh-enabled").checked = !!s.enabled;
    if (document.activeElement !== $("gh-repo")) $("gh-repo").value = s.repo || "";
    $("gh-branch").value = s.branch || "";
    $("gh-path").value = s.path || "";
    $("gh-device").value = s.deviceName || "";
    $("gh-interval-value").value = s.intervalValue || 15;
    const dd = $("gh-interval-unit-dropdown");
    dd.dataset.value = s.intervalUnit || "minutes";
    dd.querySelector(".dropdown-trigger span").textContent = GH_UNITS[dd.dataset.value] || "min";
    dd.querySelectorAll(".dropdown-item").forEach((i) => i.classList.toggle("active", i.dataset.value === dd.dataset.value));
  };

  let wasSignedIn = null;
  async function refresh() {
    if (!$("gh-sync-section")) return stopPoll();
    const r = await ghSend({ action: "GITHUB_GET_SETTINGS" });
    if (!r.success) return renderStatus({ lastError: r.error });
    // Fill the form once, and again when signing in fills the repo.
    if (wasSignedIn === null || wasSignedIn !== r.settings.signedIn) fill(r);
    wasSignedIn = r.settings.signedIn;
    renderAccount(r);
    renderStatus(r.status);
  }
  refresh();

  $("gh-enabled").addEventListener("change", (e) => save({ enabled: e.target.checked }));
  for (const [id, key] of [["gh-repo", "repo"], ["gh-branch", "branch"], ["gh-path", "path"], ["gh-device", "deviceName"]])
    $(id).addEventListener("change", (e) => save({ [key]: e.target.value.trim() }));

  const interval = $("gh-interval-value");
  const setInterval_ = (v) => {
    interval.value = Math.max(1, Math.min(999, parseInt(v, 10) || 1));
    save({ intervalValue: +interval.value });
  };
  $("gh-interval-minus").addEventListener("click", (e) => (e.stopPropagation(), setInterval_(+interval.value - 1)));
  $("gh-interval-plus").addEventListener("click", (e) => (e.stopPropagation(), setInterval_(+interval.value + 1)));
  interval.addEventListener("change", () => setInterval_(interval.value));
  $("gh-interval-unit-dropdown").addEventListener("change", (e) => save({ intervalUnit: e.detail.value }));

  const run = async (action) => {
    note = null;
    renderStatus({ running: true });
    const r = await ghSend({ action });
    if (!r.success) note = { text: r.error, error: true };
    else if (r.message) note = { text: r.message, error: /PUBLIC/.test(r.message) };
    const s = await ghSend({ action: "GITHUB_STATUS" });
    renderStatus(s.status || {});
    note = null;
  };
  $("gh-test").addEventListener("click", () => run("GITHUB_TEST"));
  $("gh-push").addEventListener("click", () => run("GITHUB_PUSH_NOW"));
  $("gh-sync").addEventListener("click", () => run("GITHUB_SYNC_NOW"));

  // Automatic syncs update the line too (the sheet can be re-rendered, so the
  // one listener calls whichever card is current).
  window.yttGhRenderStatus = renderStatus;
  if (!window.yttGhStatusListener) {
    window.yttGhStatusListener = true;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.ytt_github_sync_status) window.yttGhRenderStatus?.(changes.ytt_github_sync_status.newValue || {});
    });
  }
}
