// Bundles one spike entry and opens it in Chromium. No server: Playwright answers http://spike.test itself, so spikes can run in parallel.
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };

/** @param dir folder of the spike (served as /), @param entry tsx file in it, @param launch Playwright launch options */
export async function open(dir, entry, { launch = {}, viewport = { width: 1440, height: 900 } } = {}) {
  const out = await build({ entryPoints: [join(dir, entry)], bundle: true, write: false, outdir: dir, format: "esm", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error" });
  const built = Object.fromEntries(out.outputFiles.map((file) => ["/app" + extname(file.path), file.text]));
  const page = `<!doctype html><html lang="vi"><meta charset="utf-8"><title>spike</title><link rel="stylesheet" href="/app.css"><style>html,body,#root{height:100%;margin:0}</style><div id="root"></div><script type="module" src="/app.js"></script></html>`;
  const browser = await chromium.launch(launch);
  const context = await browser.newContext({ viewport });
  await context.route("http://spike.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: page });
    if (built[path] !== undefined) return route.fulfill({ contentType: TYPES[extname(path)], body: built[path] });
    try {
      return await route.fulfill({ contentType: TYPES[extname(path)] ?? "application/octet-stream", body: await readFile(join(dir, path)) });
    } catch {
      return route.fulfill({ status: 404, body: "" });
    }
  });
  const errors = [];
  const tab = await context.newPage();
  tab.on("pageerror", (error) => errors.push(error.message));
  tab.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await tab.goto("http://spike.test/");
  return { browser, context, page: tab, errors };
}
