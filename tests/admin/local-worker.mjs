import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { createServer } from "node:net";
import path from "node:path";
import process from "node:process";

// Local admin Worker for the admin e2e runs (cms-editor R9): D1 seeded from the repo in its own .wrangler/e2e-* folder, so a
// run never touches `pnpm cms:dev` data, on a free port. Needs `pnpm cms:build` first. The Worker signs everyone in as owner
// (CMS_LOCAL_ADMIN_EMAIL). `name` labels the log lines and the seed file.
const CONFIG = "scripts/cms/wrangler.local.toml";

export async function startLocalWorker(name) {
  const persist = path.resolve(`.wrangler/e2e-${process.pid}`);
  const seed = `.tmp/cms/${name}-seed.sql`;
  const log = `.tmp/cms/${name}-worker.log`;
  const wrangler = (...args) => {
    const result = spawnSync("pnpm", ["-s", "demo:wrangler", ...args, "--config", CONFIG, "--persist-to", persist], { stdio: "inherit", shell: process.platform === "win32" });
    if (result.status !== 0) throw new Error(`wrangler ${args.join(" ")} failed`);
  };
  const port = await new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port: free } = /** @type {import("node:net").AddressInfo} */ (server.address());
      server.close(() => resolve(free));
    });
  });
  // `wrangler dev` 4.124 ends when a connection inside it is lost: a request cut inside its body (a page that reloads or closes while it
  // saves a draft), or an idle connection of its own that closes as it is used again. This server in front of it takes each request whole,
  // passes on only a complete one, to the end of its answer, and starts wrangler again when it is gone: the data is on disk.
  const front = http.createServer(async (request, response) => {
    const body = [];
    try {
      for await (const chunk of request) body.push(chunk);
    } catch {
      return;
    }
    /** @returns {Promise<http.IncomingMessage | null>} null: no answer */
    const ask = () => new Promise((resolve) => {
      http.request({ host: "127.0.0.1", port, path: request.url, method: request.method, headers: request.headers }, resolve)
        .on("error", () => resolve(null)).end(Buffer.concat(body));
    });
    await starting;
    const asked = worker;
    let answer = await ask();
    if (ready && (!answer || (answer.statusCode ?? 500) >= 500) && await ended(asked) && !stopped) {
      answer?.resume();
      await (asked === worker ? again() : starting);
      answer = await ask();
    }
    if (!answer) return response.destroy();
    response.on("close", () => answer.resume());
    response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
    answer.pipe(response);
  });
  await new Promise((resolve) => front.listen(0, "127.0.0.1", () => resolve(undefined)));
  const baseUrl = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (front.address()).port}`;

  // `wrangler dev` sometimes exits during start-up on CI (#1303): a Worker that dies before it answers is started once more.
  // One that dies later is started by the next request (`again`), and says so.
  let worker;
  let workerExit = null;
  let ready = false;
  let stopped = false; // the run is over: a request still waiting starts nothing
  // The request that ends wrangler fails a moment before the process is gone.
  const ended = async (child) => {
    const gone = () => child.exitCode !== null || child.signalCode !== null;
    for (let i = 0; i < 20 && !gone(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
    return gone();
  };
  const startWorker = () => {
    workerExit = null;
    worker = spawn("pnpm", ["-s", "demo:wrangler", "dev", "--config", CONFIG, "--persist-to", persist, "--ip", "127.0.0.1", "--port", String(port)],
      { stdio: ["ignore", "ignore", "inherit"], shell: process.platform === "win32", detached: process.platform !== "win32", env: { ...process.env, WRANGLER_LOG_PATH: path.resolve(log) } });
    worker.on("exit", (code, signal) => { workerExit = `exit ${code ?? signal}`; });
  };
  const answers = async () => {
    for (let i = 0; i <= 60 && !workerExit; i++) {
      if (await fetch(`http://127.0.0.1:${port}/api/admin/whoami`).then((r) => r.ok, () => false)) return true;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return false;
  };
  // One start for all the requests that wait for it.
  let starting = null;
  const again = () => (starting ??= (async () => {
    console.warn(`[${name}] wrangler dev ended during the run (${workerExit}); starting it again`);
    stopWorker();
    startWorker();
    await answers();
    starting = null;
  })());
  // On POSIX the whole process group is killed even after the pnpm leader exited: wrangler and workerd can outlive it and hold
  // the port. Cleanup never throws, so it cannot hide the test's own error.
  const stopWorker = () => {
    if (!worker || (process.platform === "win32" && workerExit)) return;
    try {
      // Windows has no process groups: taskkill /T ends the shell, pnpm, wrangler and workerd under it.
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(worker.pid), "/T", "/F"], { stdio: "ignore" });
      else process.kill(-worker.pid);
    } catch (error) {
      if (error.code !== "ESRCH") console.error(`[${name}] could not stop the local Worker: ${error.message}`);
    }
  };
  // On Windows workerd can still hold the D1 files for a moment after the kill; a folder left behind is only a warning.
  const clean = () => {
    stopped = true;
    front.close();
    front.closeAllConnections();
    stopWorker();
    try {
      rmSync(persist, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch (error) {
      console.warn(`[${name}] could not remove ${persist}: ${error.code}`);
    }
  };
  try {
    mkdirSync(".tmp/cms", { recursive: true });
    rmSync(log, { force: true });
    spawnSync("node", ["scripts/cms/seed.mjs", "--out", seed], { stdio: "inherit" });
    wrangler("d1", "migrations", "apply", "DB", "--local");
    wrangler("d1", "execute", "DB", "--local", "--file", seed);
    for (let attempt = 1; ; attempt++) {
      startWorker();
      ready = await answers();
      if (ready) break;
      stopWorker();
      if (attempt === 2 || !workerExit) throw new Error(`local Worker did not start on ${baseUrl} (${workerExit ?? "timeout"}, attempt ${attempt})`);
      console.warn(`[${name}] wrangler dev ended during start-up (${workerExit}); starting it again`);
    }
  } catch (error) {
    clean();
    throw error;
  }

  return {
    baseUrl,
    // Why the Worker ended during the run, or null while it still runs.
    exited: () => workerExit,
    stop() {
      if (workerExit) {
        console.error(`[${name}] the local Worker ended during the run (${workerExit}); failures above may come from that`);
        try {
          console.error(readFileSync(log, "utf8").slice(-6000)); // on screen wrangler may give an error without its text
        } catch (error) {
          console.error(`[${name}] no log of it: ${error.code}`);
        }
      }
      clean();
    },
  };
}
