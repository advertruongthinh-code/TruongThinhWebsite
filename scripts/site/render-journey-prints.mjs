// Rebuild the eight halftone plates, and their lines-only twins, from the same SVG and CSS as the About page.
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
  const prints = page.locator("[data-print]");
  if (await prints.count() !== 9) throw new Error("Expected nine print plates");
  // Two plates per drawing (owner 2026-12-14: lines and halftone as separate layers): the full print, and a lines plate
  // with every halftone screen and brush off and every screened or solid fill turned to paper, so the print mask can
  // draw the lines without showing a dot and lay every fill in the print passes after.
  // Solid ink fills (handles, slots, vents) also wait for the print passes (owner 2026-12-14): paper on the lines plate.
  await page.addStyleTag({ content: ".journey-lines-only :is(.about-journey__ht, .about-journey__brush) { display: none; }"
    // The strokeless black dashes (fk w0) are the seam of milestone 9, line work drawn as fills: they stay ink.
    + " .journey-lines-only :is(.about-journey__ln--ink, .about-journey__ln--fk:not(.about-journey__ln--w0), .about-journey__ln--fd) { fill: var(--paper); }"
    // The 2020 sheet: its screened parts turn to paper too.
    + " .journey-lines-only :is(.about-journey__part, .about-journey__board) { fill: var(--paper) !important; }" });
  for (const use of await prints.all()) {
    const file = await use.getAttribute("data-print");
    if (!/^\/assets\/journey\/[a-z-]+\.webp$/.test(file ?? "")) throw new Error("Invalid print filename");
    for (const lines of [false, true]) {
      const out = lines ? file.replace(/\.webp$/, "-lines.webp") : file;
      await use.evaluate((node, onlyLines) => {
        const source = node.closest("svg");
        if (!source) throw new Error("Missing journey SVG");
        const drawing = (node.tagName === "use" ? node.ownerDocument.getElementById((node.getAttribute("href") ?? "").slice(1)) : node);
        if (!drawing) throw new Error("Missing journey drawing");
        drawing.classList.toggle("journey-lines-only", onlyLines);
        // Screened fills read --ht-* from the drawing's own style: point them at paper for the lines plate.
        for (const name of [...drawing.style].filter((prop) => prop.startsWith("--ht-"))) {
          if (onlyLines) {
            drawing.dataset[`keep${name.slice(5).replace(/-/g, "_")}`] = drawing.style.getPropertyValue(name);
            drawing.style.setProperty(name, "var(--paper)");
          } else {
            const kept = drawing.dataset[`keep${name.slice(5).replace(/-/g, "_")}`];
            if (kept) drawing.style.setProperty(name, kept);
          }
        }
        const svg = /** @type {SVGSVGElement} */ (source.cloneNode(true));
        const { width, height } = svg.viewBox.baseVal;
        const view = node.ownerDocument.defaultView;
        // The 2020 sheet is drawn 2.52x larger: render it at the same pixels per drawing unit as the others.
        const unit = source.classList.contains("about-journey__sheet-svg") ? 2.52 : 1;
        svg.style.cssText = `position:fixed;inset:0;width:${Math.round(width / unit)}px;height:${Math.round(height / unit)}px;background:white;z-index:10`;
        if (!view || width / unit > view.innerWidth || height / unit > view.innerHeight) throw new Error("plate larger than the render viewport");
        node.closest(".about-journey").append(svg);
      }, lines);
      const plate = page.locator(".about-journey > svg").last();
      const png = await plate.screenshot();
      // Each plate keeps a paper margin around its drawing: ink on the outer rows means the viewBox crops the drawing or a
      // fractional size let the page underneath show through (a stray dot band under the CNC, 2026-12-13).
      const { data, info: raw } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let yy = 0; yy < raw.height; yy++) {
        for (let xx = 0; xx < raw.width; xx++) {
          if (xx > 2 && xx < raw.width - 3 && yy > 2 && yy < raw.height - 3) continue;
          const p = (yy * raw.width + xx) * 3;
          if (Math.min(data[p], data[p + 1], data[p + 2]) < 235) throw new Error(`${out}: ink on the plate edge at ${xx},${yy}`);
        }
      }
      await mkdir(path.dirname(root + out), { recursive: true });
      const info = await sharp(png).webp({ nearLossless: true, quality: 90, effort: 6 }).toFile(root + out);
      console.log(out, info.width, info.height, info.size);
      await plate.evaluate((svg) => svg.remove());
    }
    await use.evaluate((node, keep) => {
      const drawing = (node.tagName === "use" ? node.ownerDocument.getElementById((node.getAttribute("href") ?? "").slice(1)) : node);
      drawing?.classList.remove("journey-lines-only");
      if (drawing) for (const key of Object.keys(drawing.dataset)) if (key.startsWith(keep)) delete drawing.dataset[key];
    }, "keep");
  }
} finally {
  await browser.close();
}
