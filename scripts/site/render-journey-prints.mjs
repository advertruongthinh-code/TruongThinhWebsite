// Rebuild the eight halftone plates from the same SVG and CSS as the About page.
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const root = "src/site";
const html = await readFile(`${root}/about/index.html`, "utf8");
const css = await Promise.all(["style", "detail"].map((file) => readFile(`${root}/${file}.css`, "utf8")));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1280 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const section = html.match(/<section class="about-journey\b[\s\S]*?<\/section>/)[0];
  await page.setContent(`<style>${css.join("\n")}</style>${section}`);
  const prints = page.locator("use[data-print]");
  if (await prints.count() !== 8) throw new Error("Expected eight print plates");
  for (const use of await prints.all()) {
    const file = await use.getAttribute("data-print");
    if (!/^\/assets\/journey\/[a-z-]+\.webp$/.test(file)) throw new Error("Invalid print filename");
    await use.evaluate((node) => {
      const source = node.closest("svg");
      if (!source) throw new Error("Missing journey SVG");
      const svg = /** @type {SVGSVGElement} */ (source.cloneNode(true));
      const { width, height } = svg.viewBox.baseVal;
      const view = node.ownerDocument.defaultView;
      if (!view || width > view.innerWidth || height > view.innerHeight) throw new Error("plate larger than the render viewport");
      svg.style.cssText = `position:fixed;inset:0;width:${width}px;height:${height}px;background:white;z-index:10`;
      node.closest(".about-journey").append(svg);
    });
    const plate = page.locator(".about-journey > svg").last();
    const png = await plate.screenshot();
    // Each plate keeps a paper margin around its drawing: ink on the outer rows means the viewBox crops the drawing or a
    // fractional size let the page underneath show through (a stray dot band under the CNC, 2026-12-13).
    const { data, info: raw } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let y = 0; y < raw.height; y++) {
      for (let x = 0; x < raw.width; x++) {
        if (x > 2 && x < raw.width - 3 && y > 2 && y < raw.height - 3) continue;
        const p = (y * raw.width + x) * 3;
        if (Math.min(data[p], data[p + 1], data[p + 2]) < 235) throw new Error(`${file}: ink on the plate edge at ${x},${y}`);
      }
    }
    await mkdir(path.dirname(root + file), { recursive: true });
    const info = await sharp(png).webp({ nearLossless: true, quality: 90, effort: 6 }).toFile(root + file);
    console.log(file, info.width, info.height, info.size);
    await plate.evaluate((svg) => svg.remove());
  }
} finally {
  await browser.close();
}
