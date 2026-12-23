/**
 * Icon generator for Watch Console.
 *
 * Renders the SVG masters in ../icons to the PNGs the manifest uses:
 * icon.svg for 48 and 128, icon-small.svg (fewer details, thicker lines)
 * for 16 and 32. Needs rsvg-convert (librsvg).
 *
 * Usage: node tools/generate-icons.js
 */

const { execFileSync } = require("child_process");
const path = require("path");

const DIR = path.join(__dirname, "..", "icons");
const SIZES = { 16: "icon-small.svg", 32: "icon-small.svg", 48: "icon.svg", 128: "icon.svg" };

for (const [size, svg] of Object.entries(SIZES)) {
  const out = path.join(DIR, `icon${size}.png`);
  execFileSync("rsvg-convert", ["-w", size, "-h", size, path.join(DIR, svg), "-o", out]);
  console.log(`✅ icons/icon${size}.png from ${svg}`);
}
