// === Reminders: system notifications (background) ===
// The break and backup reminders also show as system notifications, so they
// reach you when the YouTube tab is hidden, and when you watch in the popup
// or the background player with no YouTube tab open.
//
// - Break, YouTube tab: the tab keeps its own timer and modal; when the modal
//   opens it asks for the notification (REMINDER_NOTIFY).
// - Break, popup / background player: timed here from the player's status
//   heartbeat (breakBeat, called by player-bg.js). The player pauses, the
//   notification shows, and an open popup shows the break modal.
// - Backup: the tab still shows its card when one is open; an alarm here
//   covers the time when none is.

const REMINDER_ICON = "icons/icon128.png";
const BREAK_NOTE = "ytt-break";
const BACKUP_NOTE = "ytt-backup-reminder";
const REMINDER_CHECK_ALARM = "ytt_reminder_check";
const POPUP_OPEN_KEY = "ytt_popup_open"; // storage.session: a view the popup opens on

// Where the last break came from: { tabId } or { player: true }.
let breakFrom = null;
let playerWatchStart = null;
let playerBreakAt = 0; // when the player's break started; 0 = none pending

function breakIntervalMinutes() {
  const s = breakSettings || {};
  const value = Number(s.intervalValue ?? s.intervalMinutes ?? 15) || 15;
  if (s.intervalUnit === "hours") return value * 60;
  if (s.intervalUnit === "seconds") return value / 60;
  return value;
}

function breakIntervalLabel() {
  const s = breakSettings || {};
  const value = Number(s.intervalValue ?? s.intervalMinutes ?? 15) || 15;
  const unit = s.intervalUnit === "hours" ? "hour" : s.intervalUnit === "seconds" ? "second" : "minute";
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

function showReminderNotification(id, options) {
  // Recreated, not updated: an update doesn't pop up again.
  chrome.notifications.clear(id, () => {
    chrome.notifications.create(id, {
      type: "basic",
      iconUrl: REMINDER_ICON,
      priority: 2,
      requireInteraction: true,
      ...options,
    }, () => void chrome.runtime.lastError);
  });
}

function clearReminderNotification(id) {
  chrome.notifications.clear(id, () => void chrome.runtime.lastError);
}

function notifyBreak(from) {
  breakFrom = from;
  showReminderNotification(BREAK_NOTE, {
    title: "Time for a break!",
    message: `You've been watching for ${breakIntervalLabel()} straight.`,
    buttons: [{ title: "Keep watching" }, { title: "Go to work" }],
  });
}

function notifyBackupReminder() {
  showReminderNotification(BACKUP_NOTE, {
    title: "Back up your data",
    message: "It's time to download a fresh backup of your watch history and settings.",
    buttons: [{ title: "Back up now" }, { title: "Later" }],
  });
}

// ─── Break: popup and background player ───
// Same rules as the tab's timer: it counts while the video plays, and pausing
// resets it.
function breakBeat(status) {
  if (!breakSettings?.enabled || !status || status.paused || !status.videoId) {
    playerWatchStart = null;
    return;
  }
  if (status.adShowing) return;
  if (playerBreakAt) {
    // Played again some other way (the popup's controls, a shortcut) while
    // the break was up: that's Keep watching. (Not the beats still in flight
    // from before the pause.)
    if (Date.now() - playerBreakAt > 3000) playerBreakEnd(false);
    return;
  }
  if (!playerWatchStart) {
    playerWatchStart = Date.now();
    return;
  }
  const elapsed = (Date.now() - playerWatchStart) / 60000;
  if (elapsed < breakIntervalMinutes()) return;
  playerBreakAt = Date.now();
  playerCommand({ cmd: "pause" });
  notifyBreak({ player: true });
  breakToPopup();
}

// The popup (open now, or opened later from the notification) shows the
// break modal, with a quote.
async function breakToPopup() {
  if (!playerBreakAt || !popupPage) return;
  const port = popupPage;
  const quote = await fetchZenQuote().catch(() => null);
  try { port.postMessage({ type: "break", quote }); } catch {}
}

function playerBreakEnd(keepWatching) {
  // The notification, unless a tab's break has taken it over since.
  if (!breakFrom || breakFrom.player) {
    breakFrom = null;
    clearReminderNotification(BREAK_NOTE);
  }
  playerWatchStart = null;
  playerBreakAt = 0;
  try { popupPage?.postMessage({ type: "break-end" }); } catch {}
  if (keepWatching) playerCommand({ cmd: "play" });
}

function breakGoToWork() {
  const url = breakSettings?.workUrl || "https://www.google.com";
  const from = breakFrom;
  if (from?.tabId) {
    // The tab's own button: it leaves YouTube as it always has.
    chrome.tabs.sendMessage(from.tabId, { action: "BREAK_GO_WORK" }, () => void chrome.runtime.lastError);
    focusTab(from.tabId);
    breakFrom = null;
    clearReminderNotification(BREAK_NOTE);
    return;
  }
  playerBreakEnd(false);
  chrome.tabs.create({ url });
}

function breakKeepWatching() {
  const from = breakFrom;
  if (from?.tabId) {
    chrome.tabs.sendMessage(from.tabId, { action: "BREAK_KEEP_WATCHING" }, () => void chrome.runtime.lastError);
    breakFrom = null;
    clearReminderNotification(BREAK_NOTE);
    return;
  }
  playerBreakEnd(true);
}

// ─── Backup reminder ───
function backupReminderMs() {
  const s = backupSettings || {};
  const value = Number(s.reminderInterval) || 24;
  const minutes = {
    seconds: 1 / 60, minutes: 1, hours: 60, days: 1440, weeks: 10080,
  }[s.reminderUnit || "hours"] ?? 60;
  return value * minutes * 60000;
}

async function checkBackupReminderBg() {
  if (!backupSettings?.reminderEnabled) return;
  const now = Date.now();
  if (now - (backupSettings.lastReminderTime || 0) < backupReminderMs()) return;
  // Read again: a tab may have just shown it and saved the time.
  const { ytt_backup_settings: saved } = await storage.local.get("ytt_backup_settings");
  if (saved && now - (saved.lastReminderTime || 0) < backupReminderMs()) return;
  backupSettings = { ...backupSettings, ...(saved || {}), lastReminderTime: now };
  await storage.local.set({ ytt_backup_settings: backupSettings });
  notifyBackupReminder();
  broadcastBackupReminder();
}

async function openBackupFromNotification() {
  clearReminderNotification(BACKUP_NOTE);
  const ytTabs = await chrome.tabs.query({ url: "*://*.youtube.com/*" });
  const tab = ytTabs.find((t) => t.active) || ytTabs[0];
  if (tab) {
    // Its backup card is already up (or comes up now) with the download.
    chrome.tabs.sendMessage(tab.id, { action: "SHOW_BACKUP_REMINDER" }, () => void chrome.runtime.lastError);
    focusTab(tab.id);
    return;
  }
  await chrome.storage.session.set({ [POPUP_OPEN_KEY]: "backup" });
  openPopupWindow();
}

// ─── Helpers ───
function focusTab(tabId) {
  chrome.tabs.update(tabId, { active: true }, (tab) => {
    if (chrome.runtime.lastError || !tab) return;
    chrome.windows.update(tab.windowId, { focused: true }, () => void chrome.runtime.lastError);
  });
}

// The toolbar popup, on the last Chrome window. Chrome refuses it when it
// can't focus that window (often under Wayland); then the popup page opens
// in a window of the popup's own size (440×600), not a tab.
const POPUP_SIZE = { width: 440, height: 600 };
async function openPopupWindow() {
  const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
  if (win?.id) await chrome.windows.update(win.id, { focused: true }).catch(() => {});
  try {
    await chrome.action.openPopup(win?.id ? { windowId: win.id } : {});
    return;
  } catch (e) {
    console.warn("YTT: Couldn't open the toolbar popup:", e?.message || e);
  }
  const url = chrome.runtime.getURL("popup/popup.html");
  // One at a time: a second click brings the open one forward.
  const [open] = await chrome.tabs.query({ url }).catch(() => []);
  if (open) {
    chrome.windows.update(open.windowId, { focused: true }, () => void chrome.runtime.lastError);
    return;
  }
  // Near the toolbar's corner of the last window, as the popup would be.
  const left = win ? Math.max(0, win.left + win.width - POPUP_SIZE.width - 16) : undefined;
  const top = win ? win.top + 80 : undefined;
  chrome.windows.create({ url, type: "popup", focused: true, ...POPUP_SIZE, left, top });
}

// ─── Events ───
chrome.notifications.onButtonClicked.addListener((id, index) => {
  loadPromise.then(() => {
    if (id === BREAK_NOTE) index === 0 ? breakKeepWatching() : breakGoToWork();
    else if (id === BACKUP_NOTE) {
      if (index === 0) openBackupFromNotification();
      else clearReminderNotification(BACKUP_NOTE);
    }
  });
});

chrome.notifications.onClicked.addListener((id) => {
  loadPromise.then(() => {
    if (id === BREAK_NOTE) {
      // Back to where you were watching, with the break modal up.
      if (breakFrom?.tabId) focusTab(breakFrom.tabId);
      else openPopupWindow();
    } else if (id === BACKUP_NOTE) openBackupFromNotification();
  });
});

// No onClosed: with the system's own notifications (Linux), a click closes
// it too, and that mustn't end the break before the popup shows it. The
// player's break ends from the modal, a button, or playing again.

// Messages from the tabs and the popup (background.js routes them here).
function handleReminderMessage(request, sender) {
  if (request.action === "REMINDER_NOTIFY") {
    if (request.kind === "break" && sender.tab) notifyBreak({ tabId: sender.tab.id });
    else if (request.kind === "backup") notifyBackupReminder();
  } else if (request.action === "REMINDER_CLEAR") {
    if (request.kind === "break") {
      if (sender.tab && breakFrom?.tabId && breakFrom.tabId !== sender.tab.id) return { success: true };
      breakFrom = null;
      clearReminderNotification(BREAK_NOTE);
    } else if (request.kind === "backup") clearReminderNotification(BACKUP_NOTE);
  } else if (request.action === "REMINDER_BREAK_DONE") {
    // From the popup's break modal: the player's break.
    playerBreakEnd(!request.goWork);
    if (request.goWork) chrome.tabs.create({ url: breakSettings?.workUrl || "https://www.google.com" });
  }
  return { success: true };
}

chrome.alarms.create(REMINDER_CHECK_ALARM, { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REMINDER_CHECK_ALARM) loadPromise.then(checkBackupReminderBg);
});
