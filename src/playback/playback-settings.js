// === Playback settings: their controls in the side sheet's Settings ===

const PLAYBACK_CHOICES = {
  quality: { auto: "Auto", ...yttPlaybackCore.QUALITIES },
  speed: Object.fromEntries(yttPlaybackCore.SPEEDS.map((s) => [s, s === 1 ? "Normal" : `${s}×`])),
};
// Numeric keys would be reordered (1 and 2 first): list them by value.
const playbackChoices = (key) =>
  key === "speed" ? yttPlaybackCore.SPEEDS.map((s) => [s, PLAYBACK_CHOICES.speed[s]]) : Object.entries(PLAYBACK_CHOICES[key]);

function playbackDropdownHTML(id, key) {
  const value = playbackSettings[key];
  return `
    <div class="custom-dropdown tiny" id="${id}" data-value="${value}">
      <div class="dropdown-trigger">
        <span>${PLAYBACK_CHOICES[key][value] || value}</span>
        <svg class="dropdown-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </div>
      <div class="dropdown-menu">
        ${playbackChoices(key).map(([v, label]) => `<div class="dropdown-item ${String(v) === String(value) ? "active" : ""}" data-value="${v}">${label}</div>`).join("")}
      </div>
    </div>`;
}

function bindPlaybackSettings() {
  document.querySelectorAll("input[data-playback]").forEach((input) => {
    input.onchange = (e) => {
      e.stopPropagation();
      playbackSettings[input.dataset.playback] = input.checked;
      savePlaybackSettings();
      renderPlaybackChannels();
    };
  });
  for (const key of ["quality", "speed"]) {
    document.getElementById(`playback-${key}-dropdown`)?.addEventListener("change", (e) => {
      playbackSettings[key] = key === "speed" ? Number(e.detail.value) : e.detail.value;
      savePlaybackSettings();
    });
  }
  renderPlaybackChannels();
}

function syncPlaybackSettingsUI() {
  document.querySelectorAll("input[data-playback]").forEach((input) => {
    input.checked = !!playbackSettings[input.dataset.playback];
  });
  for (const key of ["quality", "speed"]) {
    const dropdown = document.getElementById(`playback-${key}-dropdown`);
    if (!dropdown) continue;
    const value = String(playbackSettings[key]);
    dropdown.dataset.value = value;
    dropdown.querySelector(".dropdown-trigger span").textContent = PLAYBACK_CHOICES[key][value] || value;
    dropdown.querySelectorAll(".dropdown-item").forEach((i) => i.classList.toggle("active", i.dataset.value === value));
  }
  renderPlaybackChannels();
}

// The channels with a speed of their own; × forgets one.
function renderPlaybackChannels() {
  const box = document.getElementById("playback-channels");
  if (!box) return;
  const channels = playbackSettings.channelSpeed ? Object.entries(playbackSettings.channels || {}) : [];
  box.replaceChildren(
    ...channels
      .sort((a, b) => (a[1].name || "").localeCompare(b[1].name || ""))
      .map(([id, c]) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "playback-channel";
        chip.title = `Forget the speed for ${c.name}`;
        chip.innerHTML = `<span></span><b></b>${icons.close}`;
        chip.querySelector("span").textContent = c.name;
        chip.querySelector("b").textContent = `${c.rate}×`;
        chip.onclick = (e) => {
          e.stopPropagation();
          const { [id]: _, ...rest } = playbackSettings.channels;
          playbackSettings.channels = rest;
          savePlaybackSettings();
          renderPlaybackChannels();
        };
        return chip;
      }),
  );
}
