import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

// Admin build output (cms-editor R9, CMS plan E12, CMS React B1): the public build has no admin; .admin-output carries the site
// copy without sw.js and the editor as one esbuild bundle admin/app.js whose inputs pass the metafile guard.
const built = existsSync(".site-output/index.html");

test("the public build has no admin files", { skip: !built && "site not built" }, () => {
  assert.equal(existsSync(".site-output/admin"), false);
  // Directory READMEs of src/site document the source and never ship (docs-system R12).
  assert.equal(existsSync(".site-output/README.md"), false);
  assert.equal(existsSync(".site-output/masonry/README.md"), false);
});

test("build-admin writes .admin-output with the editor bundle and no service worker", { skip: !built && "site not built" }, async () => {
  const { ADMIN_OUTPUT, buildAdmin, bundleInputErrors } = await import("../../scripts/cms/build-admin.mjs");
  const { inputs } = await buildAdmin();
  assert.equal(existsSync(path.join(ADMIN_OUTPUT, "sw.js")), false);
  // The editor is the root page (base admin/) and loads only the bundle; /admin/ redirects to it.
  const editor = readFileSync(path.join(ADMIN_OUTPUT, "index.html"), "utf8");
  assert.match(editor, /<base href="\/admin\/" \/>[\s\S]*<script type="module" src="\.\/app\.js"><\/script>/);
  assert.doesNotMatch(editor, /dockview\.min\.js|src="\.\/editor\.js"/);
  assert.equal(existsSync(path.join(ADMIN_OUTPUT, "admin/index.html")), false);
  assert.match(readFileSync(path.join(ADMIN_OUTPUT, "_redirects"), "utf8"), /^\/admin \/ 301\n\/admin\/ \/ 301\n/);
  for (const file of ["admin/app.js", "admin/app.js.map", "admin/editor.css", "admin/page-editor.css", "admin/overlay.js", "admin/overlay.css",
    "admin/records.html", "admin/records.js", "admin/status.html", "admin/status.js", "admin/preview.html", "admin/head-inline.js",
    "admin/pages/hero-order-inline.js", "admin/pages/advertising.json", "admin/pages/standard/home.html", "admin/pages/standard/residential.html", "admin/pages/standard/commercial.html", "admin/pages/standard/about.html",
    "admin/repo-files.json", "admin/pages/frames/about.html", "admin/pages/frames/residential.html", "admin/pages/frames/commercial.html",
    "admin/vendor/dockview/dockview.css"]) {
    assert.equal(existsSync(path.join(ADMIN_OUTPUT, file)), true, file);
  }
  // Nothing else is published next to the bundle: no source, no README, no old browser copy.
  assert.deepEqual(readdirSync(path.join(ADMIN_OUTPUT, "admin")).sort(), ["app.js", "app.js.map", "editor.css", "head-inline.js", "overlay.css", "overlay.js",
    "page-editor.css", "pages", "preview.html", "records.html", "records.js", "repo-files.json", "status.html", "status.js", "vendor"]);
  assert.equal(existsSync(path.join(ADMIN_OUTPUT, "admin/vendor/dockview/dockview.min.js")), false);
  const app = readFileSync(path.join(ADMIN_OUTPUT, "admin/app.js"), "utf8");
  assert.match(app, /sourceMappingURL=app\.js\.map\s*$/);
  assert.doesNotMatch(app, /window\.dockview|["']\.\.?\/lib\//, "no global Dockview and no admin/lib import left");
  assert.doesNotMatch(app, /\b(?:from|import)\s*\(?\s*["']node:/);
  assert.ok(inputs.includes("src/admin/main.ts") && inputs.includes("src/admin/app/Editor.tsx"));
  assert.ok(inputs.some((input) => input.endsWith("node_modules/dockview-core/dist/package/main.esm.mjs")));
  assert.deepEqual(bundleInputErrors(inputs), []);
  // The React frame is in the bundle, as React's production build.
  assert.ok(inputs.includes("src/admin/app/main.tsx") && inputs.some((input) => input.endsWith("node_modules/react-dom/cjs/react-dom-client.production.js")));
  assert.ok(!inputs.some((input) => input.endsWith(".development.js")));
  const files = JSON.parse(readFileSync(path.join(ADMIN_OUTPUT, "admin/repo-files.json"), "utf8"));
  assert.ok(files.length > 0 && files.every((file) => file.startsWith("/assets/content/")));
});

test("the bundle guard refuses files outside the admin set and a second dockview-core", async () => {
  const { bundleInputErrors } = await import("../../scripts/cms/build-admin.mjs");
  const core = (version) => `node_modules/.pnpm/dockview-core@${version}/node_modules/dockview-core/dist/package/main.esm.mjs`;
  assert.deepEqual(bundleInputErrors(["src/admin/main.ts", "src/cms/contract.mjs", "src/site/advertising-products/taxonomy.mjs",
    "scripts/site/blocks.mjs", "node_modules/.pnpm/dockview@8.10.0/node_modules/dockview/dist/package/main.esm.mjs", core("8.10.0")]), []);
  assert.deepEqual(bundleInputErrors(["scripts/cms/build-admin.mjs"]), ["admin bundle imports scripts/cms/build-admin.mjs: not allowed"]);
  assert.deepEqual(bundleInputErrors(["scripts/site/build-image-variants.mjs"]), ["admin bundle imports scripts/site/build-image-variants.mjs: not allowed"]);
  for (const file of ["src/worker/node_modules/dockview/index.js", "src/admin/node_modules/evil/i.js", "src/cms/node_modules/dockview/i.js"]) {
    assert.deepEqual(bundleInputErrors([file]), [`admin bundle imports ${file}: not allowed`]);
  }
  assert.deepEqual(bundleInputErrors([], ["https://cdn.example/x.js"]), ["admin bundle loads https://cdn.example/x.js at run time: not allowed"]);
  assert.deepEqual(bundleInputErrors(["src/worker/auth.mjs"]), ["admin bundle imports src/worker/auth.mjs: not allowed"]);
  assert.deepEqual(bundleInputErrors(["node_modules/.pnpm/sharp@0.35.6/node_modules/sharp/lib/index.js"]),
    ["admin bundle imports node_modules/.pnpm/sharp@0.35.6/node_modules/sharp/lib/index.js: not allowed"]);
  assert.match(bundleInputErrors([core("8.10.0"), core("8.9.0")]).join("\n"), /admin bundle has 2 copies of dockview-core/);
  // Windows paths, a hoisted package, a scoped package and a site module that is not on the list.
  assert.deepEqual(bundleInputErrors(["src\\admin\\main.ts", "node_modules\\dockview\\dist\\package\\main.esm.mjs"]), []);
  assert.deepEqual(bundleInputErrors(["node_modules/react/index.js"]), ["admin bundle imports node_modules/react/index.js: not allowed"]);
  assert.deepEqual(bundleInputErrors(["node_modules/.pnpm/@scope+pkg@1.0.0/node_modules/@scope/pkg/index.js"]),
    ["admin bundle imports node_modules/.pnpm/@scope+pkg@1.0.0/node_modules/@scope/pkg/index.js: not allowed"]);
  // React, react-dom and scheduler come from pnpm's store only, in one copy.
  const store = (name, version) => `node_modules/.pnpm/${name}@${version}/node_modules/${name}/index.js`;
  assert.deepEqual(bundleInputErrors([store("react", "19.2.9"), store("react-dom", "19.2.9"), store("scheduler", "0.27.0")]), []);
  assert.match(bundleInputErrors([store("react", "19.2.9"), store("react", "19.1.0")]).join("\n"), /admin bundle has 2 copies of react:/);
  assert.deepEqual(bundleInputErrors(["src/site/advertising-products/catalog.mjs"]),
    ["admin bundle imports src/site/advertising-products/catalog.mjs: not allowed"]);
});

// Every admin URL the editor code and its page ask for is in the build: a file the browser loads at run time and the build no
// longer copies would only fail in the browser.
test("every /admin/ file the admin code and page load exists in .admin-output", { skip: !built && "site not built" }, async () => {
  const { ADMIN_OUTPUT, buildAdmin } = await import("../../scripts/cms/build-admin.mjs");
  await buildAdmin();
  const sources = readdirSync("src/admin", { recursive: true }).map(String).filter((file) => /\.(?:js|mjs|ts|html)$/.test(file))
    .map((file) => readFileSync(path.join("src/admin", file), "utf8"));
  const wanted = new Set();
  for (const source of sources) {
    for (const [, file] of source.matchAll(/["'`]\/admin\/([a-z0-9/._-]+\.(?:js|css|html|json))(?=[?"'`])/gi)) wanted.add(file);
  }
  for (const [, file] of readFileSync("src/admin/index.html", "utf8").matchAll(/(?:src|href)="\.\/([^"]+)"/g)) wanted.add(file);
  assert.ok(wanted.has("app.js") && wanted.has("overlay.js") && wanted.has("preview.html"), [...wanted].join(", "));
  for (const file of wanted) assert.equal(existsSync(path.join(ADMIN_OUTPUT, "admin", file)), true, `admin/${file}`);
});
