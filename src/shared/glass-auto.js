// === Glass scrollbars everywhere in the extension's own UI ===
// glass-scroll (vendor/glass-scroll/core.js) draws an overlay thumb for a
// scrolling element. yttGlassAuto(root) finds every element under `root` that
// scrolls (now or later) and gives it one, so no list in the sheet, the popup
// or our dialogs shows a native scrollbar. YouTube's own scrollers are never
// passed in, so they keep theirs.
//
// The overlays live in one fixed layer on <body> and are placed over their
// element by its on-screen box, so nothing is inserted next to the element
// and no layout (or :first-child / :last-child rule) changes.

let yttGlassModule = null;
function yttGlassLoad() {
  // The extension was reloaded or updated: this tab still runs the old copy,
  // which can't load anything of the extension's any more. Do nothing (no
  // "Unsafe attempt to load URL" error) until the page is reloaded.
  if (!chrome.runtime?.id) return yttGlassModule || new Promise(() => {});
  yttGlassModule ||= import(chrome.runtime.getURL("vendor/glass-scroll/core.js")).then((gs) => {
    // The popup's scroll.js adds the styles itself; on YouTube add only ours
    // (not "all": YouTube's scrollbars stay as they are).
    if (location.protocol !== "chrome-extension:" && !document.getElementById("ytt-glass-scroll-css")) {
      const style = document.createElement("style");
      style.id = "ytt-glass-scroll-css";
      style.textContent = gs.buildCSS({
        scope: "own",
        hideDocument: false,
        darkSelector: "html[dark]",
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
      (document.head || document.documentElement).appendChild(style);
    }
    return gs;
  });
  return yttGlassModule;
}

const yttGlass = {
  bars: new Map(), // element -> { bar, root }
  checked: new WeakSet(),
  roots: new Set(),
  layer: null,
  frame: 0,
};

// Top z-index and last in <body>, so it paints over the sheet (2147483646)
// and our dialogs (2147483647). It's moved back to the end when something new
// is added after it.
function yttGlassLayer() {
  let layer = yttGlass.layer;
  if (!layer) {
    layer = yttGlass.layer = document.createElement("div");
    layer.id = "ytt-glass-layer";
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;contain:layout style;";
  }
  if (document.body.lastElementChild !== layer) document.body.appendChild(layer);
  return layer;
}

// Does this element scroll, with a scrollbar we should replace?
function yttGlassAxis(el) {
  if (el.hasAttribute("data-glass-scroll") || el.closest(".gs-root")) return null;
  const cs = getComputedStyle(el);
  if (cs.scrollbarWidth === "none") return null; // deliberately hidden (chart tracks)
  const y = /auto|scroll/.test(cs.overflowY);
  const x = /auto|scroll/.test(cs.overflowX);
  if (!x && !y) return null;
  // overflow-x:auto alone makes overflow-y compute to auto too; only take the
  // vertical axis when the element is meant to scroll that way.
  if (x && y && cs.overflowY !== cs.overflowX) return cs.overflowY === "auto" ? "y" : "x";
  return x && y ? "both" : y ? "y" : "x";
}

// Put each overlay over its element, clipped to whatever scrolls around it.
// Runs every frame while anything scrolls, so it measures every element
// first and only then writes: a write between two measurements makes the
// browser lay the page out again for each one. Unchanged styles aren't
// written again.
function yttGlassPlace() {
  yttGlass.frame = 0;
  const placed = [];
  for (const [el, entry] of yttGlass.bars) {
    if (!el.isConnected) {
      entry.bar.destroy();
      entry.root.remove();
      yttGlass.bars.delete(el);
      continue;
    }
    const shown = el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : el.offsetParent !== null;
    const r = shown ? el.getBoundingClientRect() : null;
    if (!r || !r.width || !r.height) {
      placed.push([entry, null]);
      continue;
    }
    // Clip to scrolling/clipping ancestors (a list inside the scrolled sheet).
    let top = r.top, left = r.left, bottom = r.bottom, right = r.right;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (o.overflowX === "visible" && o.overflowY === "visible") continue;
      const pr = p.getBoundingClientRect();
      top = Math.max(top, pr.top);
      left = Math.max(left, pr.left);
      bottom = Math.min(bottom, pr.bottom);
      right = Math.min(right, pr.right);
    }
    const clip = bottom <= top || right <= left ? "inset(100%)" : `inset(${top - r.top}px ${r.right - right}px ${r.bottom - bottom}px ${left - r.left}px)`;
    placed.push([entry, `${r.top}|${r.left}|${r.width}|${r.height}|${clip}`, r, clip]);
  }
  for (const [entry, key, r, clip] of placed) {
    const s = entry.root.style;
    if (!key) {
      if (entry.key !== "none") { entry.key = "none"; s.display = "none"; }
      continue;
    }
    if (entry.key !== key) {
      entry.key = key;
      s.display = "";
      s.top = `${r.top}px`;
      s.left = `${r.left}px`;
      s.width = `${r.width}px`;
      s.height = `${r.height}px`;
      s.clipPath = clip;
    }
  }
  for (const [entry, key] of placed) if (key) entry.bar.update();
}
const yttGlassSchedule = () => {
  if (!yttGlass.frame) yttGlass.frame = requestAnimationFrame(yttGlassPlace);
};

async function yttGlassAttach(el, axis) {
  const gs = await yttGlassLoad();
  if (yttGlass.bars.has(el) || !el.isConnected) return;
  const root = document.createElement("div");
  root.className = "gs-root";
  // Placed by yttGlassPlace(); the library's fixed full-screen default is undone.
  root.style.cssText = "position:fixed;right:auto;bottom:auto;display:none;";
  yttGlassLayer().appendChild(root);
  el.setAttribute("data-glass-scroll", "hidden");
  const bar = gs.createGlassScroll(el, { axis, root });
  yttGlass.bars.set(el, { bar, root });
  new ResizeObserver(yttGlassSchedule).observe(el);
  el.addEventListener("scroll", yttGlassSchedule, { passive: true });
  yttGlassSchedule();
}

function yttGlassScan(root) {
  const els = [root, ...root.querySelectorAll("*")];
  for (const el of els) {
    if (yttGlass.checked.has(el)) continue;
    yttGlass.checked.add(el);
    const axis = yttGlassAxis(el);
    if (axis) yttGlassAttach(el, axis).catch(() => {}); // the native bar still works
  }
}

// Watch `root` (the sheet, the popup, a dialog) for scrolling elements.
function yttGlassAuto(root) {
  if (!root || yttGlass.roots.has(root)) return;
  yttGlass.roots.add(root);
  if (yttGlass.layer) yttGlassLayer();
  let timer = 0;
  const added = new Set(); // elements added since the last scan
  const scan = () => {
    timer = 0;
    // Only what was added: every element is checked once anyway, so going
    // through the whole tree again (thousands of nodes in the popup) finds
    // nothing new.
    const roots = [...added].filter((n) => n.isConnected && root.contains(n));
    added.clear();
    roots.forEach((n) => yttGlassScan(n));
    yttGlassSchedule();
  };
  if (root.isConnected) yttGlassScan(root);
  yttGlassSchedule();
  // New content arrives all the time (the history list ticks every second):
  // look at it at most every half second. A class or style change only
  // moves the overlays; new elements are also scanned for scrollers.
  new MutationObserver((muts) => {
    // Our own overlays move every frame while scrolling; they aren't news.
    if (muts.every((m) => yttGlass.layer?.contains(m.target))) return;
    for (const m of muts) {
      for (const n of m.addedNodes) if (n.nodeType === 1 && !yttGlass.layer?.contains(n)) added.add(n);
    }
    if (added.size && !timer) timer = setTimeout(scan, 500);
    yttGlassSchedule();
  }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });

  if (!yttGlass.listening) {
    yttGlass.listening = true;
    addEventListener("scroll", yttGlassSchedule, { capture: true, passive: true });
    addEventListener("resize", yttGlassSchedule, { passive: true });
    addEventListener("transitionend", yttGlassSchedule, { capture: true, passive: true });
  }
}

// Our dialogs and menus that are added straight to <body> (not inside the sheet).
function yttGlassWatchBody(match) {
  const check = (n) => n.nodeType === 1 && n.id !== "ytt-glass-layer" && match(n) && yttGlassAuto(n);
  [...document.body.children].forEach(check);
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(check))).observe(document.body, { childList: true });
}
