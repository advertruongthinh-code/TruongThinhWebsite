#!/usr/bin/env node
// Build the admin Worker's asset folder .admin-output after `prepare:site` (cms-editor R9, CMS plan E12, CMS React B1): a full copy
// of .site-output (so the preview iframe loads the site's own /style.css, /motion.js, /assets/... at their real URLs) without
// sw.js, plus admin/: the editor bundled by esbuild from src/admin/main.ts into admin/app.js, editor.css bundled with the ui/ files it
// imports, the static admin files, Dockview's stylesheet, an empty same-origin shell for the preview iframe and the list of content files in the repo.
// The public site is built from .site-output and never contains admin files.
import { existsSync } from "node:fs";
import { headInlineSource } from "../site/head-inline-source.mjs";
import { SLOT_PAGES } from "../site/slots.mjs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { KINDS, SECTORS } from "../site/block-pages.mjs";
import { buildAdvertisingArtifact } from "../../src/site/advertising-products/catalog.mjs";
import { renderAdvertisingTemplate } from "../site/advertising-template.mjs";
import { readFrameSource, readShellSource } from "../site/sync-site-menu.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const site = path.join(root, ".site-output");
export const ADMIN_OUTPUT = path.join(root, ".admin-output");
const admin = path.join(ADMIN_OUTPUT, "admin");
// Files of src/admin the browser loads as they are: stylesheets, the preview overlay and the two standalone pages.
const STATIC_FILES = ["page-editor.css", "overlay.js", "overlay.css", "records.html", "records.js", "status.html", "status.js"];

// What the bundle may contain: the admin, the shared core, the pure modules of the site listed here (a new one is added on purpose,
// never pulled in by accident: catalog.mjs, for example, would bring the whole Advertising manifest) and the Dockview and React packages.
const ALLOWED_DIRS = ["src/admin/", "src/cms/"];
const ALLOWED_SITE_MODULES = [
  ...["taxonomy", "media-contract", "photo-tags"].map((name) => `src/site/advertising-products/${name}.mjs`),
  "src/site/search/images.mjs", ...["keywords.mjs", "groups.json", "places.json", "score-config.json", "stopwords.json", "synonyms.json"].map((name) => `src/search/${name}`),
  ...["layout", "ask-price", "description", "detail-frame"].map((name) => `src/site/masonry/${name}.mjs`),
  ...["colors", "responsive-image"].map((name) => `src/site/media-lib/${name}.mjs`),
  ...["advertising-card-page", "block-pages", "blocks", "client-logos", "description", "hero-slides", "home-news", "home-projects", "html-elements", "lib-pure", "media-src",
    "page-finish", "page-source", "slots", "tie-orphans"].map((name) => `scripts/site/${name}.mjs`),
];
const ALLOWED_PACKAGES = ["dockview", "dockview-core"];
// React only from pnpm's store, where esbuild finds every installed package; a hoisted copy would be a second React.
const STORE_PACKAGES = ["react", "react-dom", "scheduler"];
// Two copies of dockview-core have two sets of classes that do not see each other's panels; with two Reacts the hooks fail.
const SINGLE_PACKAGES = ["dockview-core", "react"];

// Package name of an esbuild input path, from its last node_modules/ segment (pnpm keeps packages under
// node_modules/.pnpm/<name>@<version>/node_modules/<name>/); null for a repo file, also one in a node_modules folder under src/.
function packageOf(input) {
  if (!/^(?:\.\.\/)*node_modules\//.test(input)) return null;
  const at = input.lastIndexOf("node_modules/");
  const [scope, name] = input.slice(at + "node_modules/".length).split("/");
  return scope.startsWith("@") ? `${scope}/${name}` : scope;
}

// Errors for a bundle's metafile inputs (paths relative to the repo; a Windows backslash counts as `/`): a file outside the allowed
// set, or more than one copy of a package in SINGLE_PACKAGES.
// `external` lists what the bundle would load at run time: esbuild leaves https: imports out of the inputs.
export function bundleInputErrors(inputs, external = []) {
  const errors = external.map((url) => `admin bundle loads ${url} at run time: not allowed`);
  const copies = new Map(SINGLE_PACKAGES.map((name) => [name, new Set()]));
  for (const input of inputs.map((file) => file.replaceAll("\\", "/"))) {
    const pkg = packageOf(input);
    if (pkg) {
      const allowed = ALLOWED_PACKAGES.includes(pkg) || (STORE_PACKAGES.includes(pkg) && input.includes("node_modules/.pnpm/"));
      if (!allowed) errors.push(`admin bundle imports ${input}: not allowed`);
      copies.get(pkg)?.add(input.slice(0, input.lastIndexOf(`node_modules/${pkg}/`)));
    } else if (input.includes("node_modules/") || (!ALLOWED_DIRS.some((dir) => input.startsWith(dir)) && !ALLOWED_SITE_MODULES.includes(input))) {
      errors.push(`admin bundle imports ${input}: not allowed`);
    }
  }
  for (const [name, roots] of copies) if (roots.size > 1) errors.push(`admin bundle has ${roots.size} copies of ${name}: ${[...roots].join(", ")}`);
  return errors;
}

// Bundle src/admin/main.ts into admin/app.js (ESM, minified, external source map); returns the bundle's inputs.
async function bundleAdmin() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["src/admin/main.ts"],
    outfile: path.join(admin, "app.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    minify: true,
    sourcemap: true,
    charset: "utf8",
    define: { "process.env.NODE_ENV": '"production"' },
    metafile: true,
    logLevel: "silent",
  });
  const inputs = Object.keys(result.metafile.inputs).map((input) => input.replaceAll("\\", "/")).sort();
  const external = Object.values(result.metafile.outputs).flatMap((output) => output.imports).filter((item) => item.external).map((item) => item.path);
  const errors = bundleInputErrors(inputs, external);
  if (errors.length) throw new Error(errors.join("\n"));
  return inputs;
}

// Bundle editor.css with its @imports into the one stylesheet of the same name. A url() to a file has no loader and stops the build, and so
// does a stylesheet from outside src/admin or from another host: the CMS ships no font and loads nothing at run time (cms-ui-system R3).
async function bundleStyles() {
  const { metafile } = await build({ absWorkingDir: root, entryPoints: ["src/admin/editor.css"], outfile: path.join(admin, "editor.css"), bundle: true, charset: "utf8", metafile: true, logLevel: "silent" });
  const external = Object.values(metafile.outputs).flatMap((output) => output.imports).filter((item) => item.external && !item.path.startsWith("data:")).map((item) => item.path);
  const errors = bundleInputErrors(Object.keys(metafile.inputs), external);
  if (errors.length) throw new Error(errors.join("\n"));
}

// The editor puts the page HTML in window.parent.TTPreview and loads this shell per render. The shell sets the page's real path
// as its URL first, then writes the HTML itself: document.open() called by the parent would give the iframe the admin URL, and the
// site's scripts read location. A fresh load per render also drops the old page's timers and animations.
// The window of a panel of its own starts as this shell too (dock/popout.ts), and stays empty there.
const PREVIEW_SHELL = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Xem trước</title>
<script>
  const html = window.parent.TTPreview?.html(window);
  if (html) {
    history.replaceState(null, "", new URLSearchParams(location.search).get("path") || "/");
    document.open();
    document.write(html);
    document.close();
  }
</script></head><body></body></html>
`;

export async function buildAdmin() {
  if (!existsSync(path.join(site, "index.html"))) throw new Error("Run `pnpm prepare:site` before building the admin.");
  await rm(ADMIN_OUTPUT, { recursive: true, force: true });
  // The site's service worker would cache admin responses: the copy leaves it out.
  await cp(site, ADMIN_OUTPUT, { recursive: true, filter: (source) => source !== path.join(site, "sw.js") });
  await mkdir(admin, { recursive: true });
  const inputs = await bundleAdmin();
  await bundleStyles();
  for (const file of STATIC_FILES) await cp(path.join(root, "src/admin", file), path.join(admin, file));
  // The editor opens at the cms root (owner 2026-11-28): its page replaces the site copy's home (the preview reads frames from
  // admin/pages, never the copy's home), <base> keeps its relative URLs under admin/, and old /admin/ links redirect to /.
  const editor = await readFile(path.join(root, "src/admin/index.html"), "utf8");
  await writeFile(path.join(ADMIN_OUTPUT, "index.html"), editor.replace("<head>", '<head>\n    <base href="/admin/" />'));
  const redirects = path.join(ADMIN_OUTPUT, "_redirects");
  await writeFile(redirects, `/admin / 301\n/admin/ / 301\n${existsSync(redirects) ? await readFile(redirects, "utf8") : ""}`);
  const vendor = path.join(admin, "vendor/dockview");
  await mkdir(vendor, { recursive: true });
  await cp(path.join(root, "node_modules/dockview/dist/styles/dockview.css"), path.join(vendor, "dockview.css"));
  await writeFile(path.join(admin, "preview.html"), PREVIEW_SHELL);
  // Frame pages of the block-built kinds (News uses About; a project its sector) and the shared head script, for the preview.
  const frames = [...new Set([...SECTORS, ...Object.values(KINDS).map((kind) => kind.frame({ sector: SECTORS[0] }))])];
  await mkdir(path.join(admin, "pages/frames"), { recursive: true });
  for (const frame of frames) await writeFile(path.join(admin, "pages/frames", `${frame}.html`), readFrameSource(frame));
  await writeFile(path.join(admin, "head-inline.js"), headInlineSource());
  // Standard pages before any record fills them (cms-editor R3): the preview puts the menu, contact, slots and hero in itself.
  await mkdir(path.join(admin, "pages/standard"), { recursive: true });
  for (const [id, page] of Object.entries(SLOT_PAGES)) await writeFile(path.join(admin, "pages/standard", `${id}.html`), readShellSource(page));
  // Card pages: the Advertising template, and the names and paths of its list pages (the catalog itself stays out of the bundle).
  const { template } = renderAdvertisingTemplate(readShellSource("advertising-products/index.html"));
  await writeFile(path.join(admin, "pages/advertising.json"), JSON.stringify({ template, pages: buildAdvertisingArtifact().pages }));
  await cp(path.join(root, "src/site/hero-order-inline.js"), path.join(admin, "pages/hero-order-inline.js"));
  // Content files the repo build has, like the build's existsSync: the preview picks only variants that exist.
  const files = (await readdir(path.join(site, "assets/content"), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => `/${path.relative(site, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")}`)
    .sort();
  await writeFile(path.join(admin, "repo-files.json"), JSON.stringify(files));
  return { inputs, files: files.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { inputs, files } = await buildAdmin();
  console.log(`[build-admin] .admin-output: site copy, admin/app.js from ${inputs.length} modules, ${files} repo content files`);
}
