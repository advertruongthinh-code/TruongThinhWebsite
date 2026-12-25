import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

// cms-ui-system R1: only ui/tokens.css names a colour. Not CMS interface, or not in the design system yet:
const EXCEPT = new Set([
  "ui/tokens.css",
  "overlay.css", // drawn on the public page inside the preview
  "records.html", "status.html", // temporary standalone pages with their own <style>, replaced by panels later
]);
const LITERAL = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi;
const NAMED = /:[^;{}]*\b(?:white|black|gr[ae]y|silver|red|blue|green|yellow|orange|purple|pink|brown)\b(?=[^-\w])[^;{}]*[;}]/gi;
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/<!--[\s\S]*?-->/g, "");

test("no colour literal in src/admin outside ui/tokens.css", () => {
  const files = readdirSync("src/admin", { recursive: true }).map((file) => String(file).replaceAll("\\", "/"))
    .filter((file) => /\.(?:css|html|js|mjs|ts|tsx)$/.test(file) && !EXCEPT.has(file));
  assert.ok(files.includes("editor.css") && files.includes("ui/ui.css"));
  const found = files.flatMap((file) => {
    const text = withoutComments(readFileSync(path.join("src/admin", file), "utf8"));
    return [...(text.match(LITERAL) ?? []), ...(file.endsWith(".css") ? text.match(NAMED) ?? [] : [])].map((hit) => `${file}: ${hit.trim()}`);
  });
  assert.deepEqual(found, []);
});

test("every var() in the admin stylesheets has a value", () => {
  const css = ["ui/tokens.css", "ui/ui.css", "ui/dockview-theme.css", "editor.css", "page-editor.css"].map((file) => withoutComments(readFileSync(path.join("src/admin", file), "utf8"))).join("\n");
  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name));
  const missing = [...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name).filter((name) => !defined.has(name));
  assert.deepEqual([...new Set(missing)], []);
});
