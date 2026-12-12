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
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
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
      svg.style.cssText = `position:fixed;inset:0;width:${width}px;height:${height}px;background:white;z-index:10`;
      node.closest(".about-journey").append(svg);
    });
    const plate = page.locator(".about-journey > svg").last();
    const png = await plate.screenshot();
    await mkdir(path.dirname(root + file), { recursive: true });
    const info = await sharp(png).webp({ nearLossless: true, quality: 90, effort: 6 }).toFile(root + file);
    console.log(file, info.width, info.height, info.size);
    await plate.evaluate((svg) => svg.remove());
  }
} finally {
  await browser.close();
}
