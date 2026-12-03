# YouTube Time Tracker

A premium, accessibility-first Chrome extension designed to help you take control of your YouTube viewing habits. It monitors your watch time with high precision, blocks digital noise, and encourages healthy, productive breaks with motivational cues.

## 🚀 Key Features

### 1. Advanced Shorts Blocker
- **Intelligent De-clutter**: Automatically removes distraction-heavy Shorts segments from your Home feed, Subscription feed, and Sidebar.
- **Direct Block**: If you navigate directly to a `/shorts/` URL, the extension intercepts it with a custom "SHORTS BLOCKED" overlay.
- **Focused Navigation**: Automatically reorders the YouTube sidebar to prioritize content over mindless discovery.

### 2. Stats & Analytics Dashboard
- **Channel Attribution**: Now tracks and displays the **Channel Name** for every video in your history.
- **Dynamic Visuals**: Beautiful bar graphs for 7-day trends and conic-gradient pie charts for weekly distribution.
- **Quick Insights**: Instantly see your highest activity days and average watch time per video.

### 3. High-Performance History & Navigation
- **Infinite Scrolling**: Silky smooth rendering for thousands of entries. Loads content in batches to prevent UI lag.
- **Date-Based Navigation**: A premium glassmorphism-styled date navigator with navigation arrows and a calendar popover.
- **Custom Retention Policy**: Set your own data storage limits (7 days to 1 Year or Unlimited). Automatic background cleanup keeps your dataset lean.
- **One-Click Resume**: Click any video in your history to jump back to exactly where you left off.

### 4. Smart Break Reminder
- **Live Countdown Badge**: A dynamic timer badge on the toggle button shows you exactly how much time is left until your next break.
- **High Urgency States**: The badge turns red and counts down in seconds when you're within the last minute of your session.
- **Focused Intervention**: A fully focus-trapped modal pauses your video and provides a moment of mindfulness with motivational quotes and custom "Go to Work" prompts.

### 5. Secure Backup & Sync
- **IndexedDB Powered**: Robust local database support for high-capacity backups (100% private).
- **Periodic Autobackup**: Automatically creates a safety backup of your history and settings based on your schedule.
- **Manual Import/Export**: Export your data to JSON for safe-keeping or migration across devices.
- **Double-Counting Protection**: Intelligent background sync ensures that "Time on YouTube" reflects real clock time, even with 10+ tabs open at once.
- **GitHub Sync**: Keep your history, playlists and settings in a private GitHub repo and combine them across browsers (see below).

#### Setting up GitHub Sync
1. Create a **private** repo on GitHub (it can be empty), e.g. `your-name/youtube-data`.
2. Open **Backup & Restore → GitHub Sync**, click **Sign in with GitHub**, enter the code it shows at github.com/login/device and approve.
3. Make sure the repo field is right, name this browser, and click **Test**.
4. Do the same on your other browsers with the same repo.

Sign-in uses a GitHub App that can only read and write the contents of the repos you install it on. For a build of your own, register one at <https://github.com/settings/apps/new>: tick **Enable Device Flow**, untick **Webhook → Active**, untick **Expire user authorization tokens**, give it **Repository permissions → Contents: Read and write**, then install it on the sync repo only and put its Client ID and slug in `GH_APP` in `src/sync/github-sync.js`.

Each browser uploads only the time it recorded itself, so combined totals are never counted twice. Deleting a video or clearing history carries over to the other browsers. Settings and playlists follow the most recent change. It syncs when the browser starts and on the interval you pick (15 minutes by default); **Sync now** syncs straight away, and **Back up now** only uploads. Everything is kept in one file (`ytt-sync.json`), and the repo's commit history holds its earlier versions.

### 6. Focus Mode
- **Video Only**: Strips a watch page down to the player alone — no masthead, no guide rail, no title or description, no comments, no suggestions.
- **Zero-Flicker**: Applied from a cached fast path at `document_start`, so a hard reload never flashes the page chrome in before hiding it.
- **Watch Pages Only**: Automatically lifts when you navigate back to a feed, so you are never left without a way to navigate.
- **One Key Out**: `Alt+Z` toggles it, and the confirmation toast names the key that undoes it.

### 7. Premium UI/UX
- **Native Aesthetic**: A theme-aware interface with glassmorphism effects that blends perfectly with YouTube's styles.
- **Total Scroll Management**: Automatically hides the YouTube scrollbar and locks page scrolling when the sidebar or modals are active.
- **Draggable & Resizable**: Move the toggle button anywhere and pull the sidebar width to suit your workspace (300px to 800px).

### 8. Customizable Hotkeys & Shortcuts
- **Full Keyboard Control**: Instantly open views, toggle features, and adjust page dimming with fast keyboard shortcuts.
- **Interactive Remapping**: Click any shortcut in the extension settings to remap it to your preferred key combo.

---

## ⌨️ Keyboard Shortcuts

YouTube Time Tracker includes custom global and in-page hotkeys for rapid navigation and feature control. You can customize any keybinding from the **Settings > Hotkeys & Shortcuts** panel (`Alt+Y`).

### Navigation Shortcuts

<table width="100%">
  <thead>
    <tr>
      <th align="left" width="25%">Action</th>
      <th align="center" width="20%">Default Keybind</th>
      <th align="left" width="55%">Description</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>Watch History</b></td>
      <td align="center"><code>Alt + Q</code></td>
      <td>Open the Watch History timeline</td>
    </tr>
    <tr>
      <td><b>Analytics Stats</b></td>
      <td align="center"><code>Alt + W</code></td>
      <td>View watch trends, distribution charts, and heatmap</td>
    </tr>
    <tr>
      <td><b>Channels View</b></td>
      <td align="center"><code>Alt + E</code></td>
      <td>Open watch time breakdown by channel</td>
    </tr>
    <tr>
      <td><b>Backups & Sync</b></td>
      <td align="center"><code>Alt + R</code></td>
      <td>Manage backups, export, and import data</td>
    </tr>
    <tr>
      <td><b>Settings Menu</b></td>
      <td align="center"><code>Alt + T</code></td>
      <td>Open general configuration preferences</td>
    </tr>
    <tr>
      <td><b>Hotkeys / Shortcuts</b></td>
      <td align="center"><code>Alt + Y</code></td>
      <td>Open shortcut remapping settings page</td>
    </tr>
  </tbody>
</table>

<br>

### Feature & Control Shortcuts

<table width="100%">
  <thead>
    <tr>
      <th align="left" width="25%">Action</th>
      <th align="center" width="20%">Default Keybind</th>
      <th align="left" width="55%">Description</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>Toggle Sidebar</b></td>
      <td align="center"><code>Alt + S</code></td>
      <td>Open or close the time tracker sidebar</td>
    </tr>
    <tr>
      <td><b>Floating Video (PiP)</b></td>
      <td align="center"><code>Alt + F</code></td>
      <td>Toggle Chrome's picture-in-picture, also for the popup's background player with no YouTube tab open (<code>Ctrl+Shift+F</code> on Linux)</td>
    </tr>
    <tr>
      <td><b>Shorts Blocker</b></td>
      <td align="center"><code>Alt + B</code></td>
      <td>Instantly toggle Shorts filter on/off</td>
    </tr>
    <tr>
      <td><b>Dislike Counter</b></td>
      <td align="center"><code>Alt + D</code></td>
      <td>Toggle visibility of video dislike count</td>
    </tr>
    <tr>
      <td><b>Hide Suggestions</b></td>
      <td align="center"><code>Alt + H</code></td>
      <td>Toggle hiding YouTube recommended videos feed</td>
    </tr>
    <tr>
      <td><b>Focus Mode</b></td>
      <td align="center"><code>Alt + Z</code></td>
      <td>Hide everything but the video — navbar, details, comments and suggestions</td>
    </tr>
    <tr>
      <td><b>Toggle Base Opacity</b></td>
      <td align="center"><code>Alt + U</code></td>
      <td>Dim or undim YouTube background page</td>
    </tr>
    <tr>
      <td><b>Increase Opacity</b></td>
      <td align="center"><code>Alt + =</code></td>
      <td>Increase YouTube page brightness (+5% opacity)</td>
    </tr>
    <tr>
      <td><b>Decrease Opacity</b></td>
      <td align="center"><code>Alt + -</code></td>
      <td>Decrease YouTube page brightness (-5% opacity)</td>
    </tr>
    <tr>
      <td><b>Manual Backup</b></td>
      <td align="center"><code>Alt + I</code></td>
      <td>Save a snapshot backup of your current history & settings</td>
    </tr>
    <tr>
      <td><b>Cancel / Close</b></td>
      <td align="center"><code>Esc</code></td>
      <td>Cancel keybind remapping recording or close active modals</td>
    </tr>
  </tbody>
</table>

---

## 🛠 Technical Architecture

The project is built with a **Domain-Driven Design (DDD)** folder structure to ensure maximum reliability and clean code separation.

- **`src/shared/`**: Centralized theme tokens, state management, and IndexedDB wrappers.
- **`src/shorts-blocker/`**: Dedicated logic for DOM manipulation and navigation interception.
- **`src/stats-tracker/`**: High-performance UI rendering, batch processing, and precisely-timed tracking engines.
- **`src/break-reminder/`**: Temporal logic for session monitoring and background quote pre-fetching.
- **`src/init/`**: Responsive design overrides and bootstrapping logic.

### Optimization & Build
To maintain speed and stability, the project uses a custom **`build.js`** environment:
- Concatenates 17+ modular source files into optimized `release/content.js` and `release/background.js` bundles.
- Enforces a strict **300-line maintainability limit** across all source files.
- Uses **ES6+ features** and leverages **Service Worker bundling** for maximum reliability in Manifest V3.

---

## 📦 Installation (Development)

1. Clone this repository or download the source code.
2. Ensure you have [Node.js](https://nodejs.org/) installed.
3. Run the optimized build script (optional: `release/` is committed, so a clone loads as is):
   ```bash
   node build.js
   ```
4. Open Chrome and head to `chrome://extensions`.
5. Enable **Developer mode** and "Load unpacked".
6. Select the `release/` folder (the whole extension: manifest, icons, bundles).

---

## ⚙️ Customization

Open the Sidebar and click the **Settings** icon to:
- Toggle the **Shorts Blocker** and **Break Reminder**.
- Fine-tune your **Reminder Interval** (5 to 120 minutes).
- Set your **Data Retention Duration** (7 days to Unlimited).
- Configure your **Periodic Backup** intervals and **Work URL**.
- Clear your entire local history with an accessible confirm-click.

---

## 🔒 Privacy & Accessibility

- **100% Local**: All data, including history, backups, and settings, stays on your device — unless you turn on GitHub Sync, which sends it only to the repo you choose. The sign-in token is stored only in this browser, never shown to web pages, and never included in backups.
- **Unlimited Storage**: Leverages high-capacity browser systems (IndexedDB) and removing the standard 10MB quota for a seamless long-term experience.
- **No External Tracking**: No telemetry or third-party tracking. Quotes are fetched anonymously.
- **Accessibility First**: Implements ARIA roles, focus trapping, and keyboard-standard navigation for all interactive components.
