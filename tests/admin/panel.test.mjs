import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { build } from "esbuild";
import { parseHTML } from "linkedom";

// A React panel draws into its stable host element, and a panel that fails shows one sentence there while the next panel stays.
test("a failing React panel shows a message in its own host only", async () => {
  const { window, document } = parseHTML("<!doctype html><html><body><div id=app></div></body></html>");
  Object.assign(globalThis, { window, document, localStorage: { getItem: () => null }, reportError: () => {} });
  const { outputFiles: [bundle] } = await build({
    stdin: {
      contents: `import { createRoot } from "react-dom/client";
        import { flushSync } from "react-dom";
        import { Panel } from "./Panel.tsx";
        import { panelHost } from "./panel-hosts.ts";
        const Broken = () => { throw new Error("broken panel"); };
        flushSync(() => createRoot(document.getElementById("app"), { onCaughtError() {} }).render(<><Panel id="log"><Broken /></Panel><Panel id="trash"><p>Còn chạy</p></Panel></>));
        export { panelHost };`,
      loader: "tsx", resolveDir: path.resolve("src/admin/app"),
    },
    bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  });
  const { panelHost } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString("base64")}`);
  assert.equal(panelHost("log"), panelHost("log"));
  assert.equal(panelHost("log").querySelector("[role=alert] .empty__title").textContent, "Bảng này gặp lỗi");
  assert.equal(panelHost("trash").textContent, "Còn chạy");
});
