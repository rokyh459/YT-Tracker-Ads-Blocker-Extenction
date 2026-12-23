// Glass overlay scrollbars (glass-scroll) for the popup's scroll panes.
import { buildCSS, createGlassScroll } from "../vendor/glass-scroll/core.js";

const style = document.createElement("style");
style.textContent = buildCSS({
  scope: "all",
  darkSelector: "[dark]",
  lightSelector: "html:not([dark])",
  theme: {
    thumbBg: "rgba(0, 0, 0, 0.28)",
    thumbBgHover: "rgba(225, 29, 72, 0.55)",
    thumbBgActive: "rgba(225, 29, 72, 0.8)",
    dark: {
      thumbBg: "rgba(255, 255, 255, 0.28)",
      thumbBgHover: "rgba(225, 29, 72, 0.6)",
      thumbBgActive: "rgba(225, 29, 72, 0.85)",
    },
  },
});
document.head.appendChild(style);

function attach(panes) {
  for (const pane of panes) {
    if (!pane || pane.dataset.glass) continue;
    pane.dataset.glass = "1";
    // glass-scroll's host contract: a positioned wrapper around the scroller,
    // whose native bar is hidden.
    let host = pane.parentElement;
    if (!host.classList.contains("gs-area")) {
      host = document.createElement("div");
      host.className = "gs-area sheet-area";
      pane.before(host);
      host.append(pane);
    }
    pane.setAttribute("data-glass-scroll", "hidden");
    const bar = createGlassScroll(pane, { axis: "y", container: host });
    // Content changes size without scrolling (lists render, views switch).
    // Once per frame at most: update() measures the pane, and the player
    // changes something under it every second.
    let frame = 0;
    const update = () => (frame ||= requestAnimationFrame(() => { frame = 0; bar.update(); }));
    new ResizeObserver(update).observe(pane);
    new MutationObserver(update).observe(pane, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
  }
}

if (window.yttPopupPanes) attach(window.yttPopupPanes);
document.addEventListener("ytt-popup-panes", (e) => attach(e.detail));
