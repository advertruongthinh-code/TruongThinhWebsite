// Files under /assets/vendor/ are cached for a year: the version in the name is the installed one (static-release R4), in the files
// and in everything that names them. Needs .site-output, which the fast suite builds.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { installedVersions, vendorAssets, withInstalledVersions } from "../../scripts/site/vendor-assets.mjs";

const output = new URL("../../.site-output/", import.meta.url);

test("a bumped package renames its files and the references to them, nothing else", () => {
  assert.equal(withInstalledVersions('import("/assets/vendor/swiper-1.0.0/swiper.mjs"); src="/assets/vendor/hls.light-1.0.0.min.js"; "1.0.0"', { swiper: "2.0.0", "hls.light": "3.1.0" }),
    'import("/assets/vendor/swiper-2.0.0/swiper.mjs"); src="/assets/vendor/hls.light-3.1.0.min.js"; "1.0.0"');
  assert.equal(withInstalledVersions("/assets/vendor/other-1.0.0.js", { swiper: "2.0.0" }), "/assets/vendor/other-1.0.0.js");
});

test("the built site serves and names vendor files by the installed version", () => {
  for (const [, destination] of vendorAssets) assert.ok(existsSync(new URL(withInstalledVersions(destination), output)), destination);
  const files = readdirSync(output, { recursive: true }).map(String)
    .filter((file) => /^(?:[^\\/]+|media-lib[\\/].+|en[\\/]index|advertising-products[\\/][^\\/]+)\.(?:html|m?js|css)$/.test(file));
  const named = new Set(files.flatMap((file) => readFileSync(new URL(file.replaceAll("\\", "/"), output), "utf8").match(/assets\/vendor\/[\w./-]+/g) ?? []));
  assert.ok(named.size >= 10, `found ${named.size} vendor paths`);
  for (const name of named) {
    assert.ok(existsSync(new URL(name, output)), `${name} is served`);
    assert.equal(withInstalledVersions(name), name, `${name} carries the installed version of ${JSON.stringify(installedVersions)}`);
  }
});
