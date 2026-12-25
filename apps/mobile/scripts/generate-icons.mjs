// Renders docs/design/logo/icon.svg to PNG assets. Usage: npm run icons
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Resvg } from "@resvg/resvg-js";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const svg = readFileSync(resolve(here, "../../../docs/design/logo/icon.svg"), "utf8");
const fontFile = require.resolve("@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf");

function render(source, size) {
  return new Resvg(source, {
    fitTo: { mode: "width", value: size },
    font: { fontFiles: [fontFile], loadSystemFonts: false, defaultFontFamily: "Inter" },
  })
    .render()
    .asPng();
}

const out = (name) => resolve(here, "../assets", name);

// Full icon (rounded square included).
writeFileSync(out("icon.png"), render(svg, 1024));
writeFileSync(out("favicon.png"), render(svg, 48));

// Adaptive foreground: no background rect, artwork scaled into the 66% safe zone.
const noBg = svg.replace(/<rect[^>]*\/>/, "");
const inner = noBg.replace(/<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const foreground = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100"><g transform="translate(17 17) scale(0.66)">${inner}</g></svg>`;
writeFileSync(out("adaptive-icon.png"), render(foreground, 1024));

// Splash: the two coins only (no rounded square), shown on the splash background.
const coinsOnly = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">${inner}</svg>`;
writeFileSync(out("splash-icon.png"), render(coinsOnly, 1024));

// Blank splash icon: the Android 12+ system splash shows no coins (the animated splash draws them).
writeFileSync(
  out("splash-icon-blank.png"),
  render(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"></svg>`, 1024),
);

// Adaptive background: the 135 degree gradient of icon.svg, square (the launcher masks it).
const gradient = svg.match(/<linearGradient[\s\S]*?<\/linearGradient>/)[0];
const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100"><defs>${gradient}</defs><rect width="100" height="100" fill="url(#mm)"/></svg>`;
writeFileSync(out("adaptive-icon-background.png"), render(bg, 1024));
