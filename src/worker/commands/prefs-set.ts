// POST /api/admin/prefs-set { theme?, workspace?, layouts? } (docs/designs/cms/cms-account.md R4): each key present replaces its value.
// Named layouts are edited by the client on the whole array; one editing place per account (R3) means no cross overwrite.
import { HttpError, isPlainObject, json, readJson } from "../http.ts";
import type { Command } from "../command.ts";

const THEMES = ["light", "dark", "system"];
const MAX_WORKSPACE = 48_000;
const MAX_LAYOUTS = 40_000;
const MAX_LAYOUT_COUNT = 20;
const RESERVED = "mặc định";

const layoutName = (name: unknown) => (typeof name === "string" ? name.normalize("NFC").trim() : "");

function layoutsText(layouts: unknown) {
  if (!Array.isArray(layouts) || layouts.length > MAX_LAYOUT_COUNT) return null;
  const seen = new Set();
  const clean = [];
  for (const layout of layouts) {
    const name = layoutName(layout?.name);
    const key = name.toLowerCase();
    if (!isPlainObject(layout) || name.length < 1 || name.length > 40 || key === RESERVED || seen.has(key)
      || !isPlainObject(layout.frame) || !Number.isInteger(layout.updatedAt) || (layout.updatedAt as number) < 0) return null;
    seen.add(key);
    clean.push({ name, frame: layout.frame, updatedAt: layout.updatedAt });
  }
  const text = JSON.stringify(clean);
  return text.length <= MAX_LAYOUTS ? text : null;
}

export default {
  method: "POST",
  quiet: true,
  async run(request, env, _ctx, actor) {
    const body = await readJson<{ theme?: string; workspace?: unknown; layouts?: unknown }>(request);
    const sets = [];
    if (body.theme !== undefined) {
      if (!THEMES.includes(body.theme)) throw new HttpError(400, { error: "theme" });
      sets.push(["theme", body.theme]);
    }
    if (body.workspace !== undefined) {
      const text = isPlainObject(body.workspace) ? JSON.stringify(body.workspace) : null;
      if (!text || text.length > MAX_WORKSPACE) throw new HttpError(400, { error: "workspace" });
      sets.push(["workspace", text]);
    }
    if (body.layouts !== undefined) {
      const text = layoutsText(body.layouts);
      if (!text) throw new HttpError(400, { error: "layouts" });
      sets.push(["layouts", text]);
    }
    if (!sets.length) throw new HttpError(400, { error: "empty" });
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO account_prefs (email) VALUES (?)").bind(actor.email),
      env.DB.prepare(`UPDATE account_prefs SET ${sets.map(([column]) => `${column} = ?`).join(", ")} WHERE email = ?`).bind(...sets.map(([, value]) => value), actor.email),
    ]);
    return json({ ok: true });
  },
} satisfies Command;
