import assert from "node:assert/strict";
import path from "node:path";
import test, { before } from "node:test";
import { build } from "esbuild";
import { parseHTML } from "linkedom";

// The named layouts of Cài đặt (docs/designs/cms/cms-account.md R4) with a server that answers when told to.
const sent = [];
globalThis.saveLayouts = (list) => new Promise((resolve) => { sent.push({ names: list.map(({ name }) => name), answer: resolve }); });
const settle = () => new Promise((resolve) => { setTimeout(resolve, 20); });
const button = (label) => [...globalThis.document.querySelectorAll("button")].findLast((node) => (node.getAttribute("aria-label") ?? node.textContent) === label);
const click = async (label) => {
  button(label).dispatchEvent(new globalThis.window.Event("click", { bubbles: true }));
  await settle();
};
const shown = () => [...globalThis.document.querySelectorAll("li")].map((row) => row.textContent);

before(async () => {
  const { window, document } = parseHTML("<!doctype html><html><body><div id=app></div></body></html>");
  Object.assign(globalThis, { window, document });
  Object.assign(window.HTMLElement.prototype, {
    showModal() { this.setAttribute("open", ""); },
    close() { this.dispatchEvent(new window.Event("close")); },
  });
  const { outputFiles: [bundle] } = await build({
    stdin: {
      contents: `import { createRoot } from "react-dom/client";
        import { Layouts } from "./Layouts.tsx";
        export const draw = (saved) => createRoot(document.getElementById("app")).render(<Layouts saved={saved} />);`,
      loader: "tsx", resolveDir: path.resolve("src/admin/panels/settings"),
    },
    plugins: [{
      name: "server-and-dock",
      setup(on) {
        on.onResolve({ filter: /\/(account|store|controller)\.ts$/ }, ({ path: file }) => ({ path: file, namespace: "fake" }));
        on.onLoad({ filter: /./, namespace: "fake" }, () => ({ contents: "export const { saveLayouts } = globalThis; export const toast = () => {}, applyFrame = () => {}, frameNow = () => ({});" }));
      },
    }],
    bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "silent",
  });
  const { draw } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString("base64")}`);
  draw(["A", "B", "C"].map((name) => ({ name, frame: {}, updatedAt: 1 })));
  await settle();
});

test("a second change waits for the first and starts from what it left", async () => {
  for (const name of ["A", "B"]) {
    await click(`Xóa bố cục ${name}`);
    await click("Xóa bố cục");
  }
  assert.deepEqual(sent.map(({ names }) => names), [["B", "C"]]);
  sent[0].answer(true);
  await settle();
  assert.deepEqual(sent.at(-1).names, ["C"]);
  sent[1].answer(false); // refused: B is still there
  await settle();
  assert.deepEqual(shown(), ["Mặc định", "B", "C"]);
});
