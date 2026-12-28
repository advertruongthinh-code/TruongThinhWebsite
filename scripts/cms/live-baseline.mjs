// The baseline of the staging HUD (docs/designs/cms/cms-staging-hud.md R4): commit, content time and version of the live site. Throws when
// the live site does not answer with a usable build-info.json.
import { VERSION } from "../site/build-version.mjs";
import { PUBLIC_ORIGIN } from "../site/lib-pure.mjs";

// The live site is public: no Access header is sent.
export async function liveBaseline() {
  const response = await fetch(`${PUBLIC_ORIGIN}/build-info.json`, { headers: { "User-Agent": "tt-cms-ci" }, redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (response.status !== 200) throw new Error(`live build-info.json: HTTP ${response.status}`);
  const { commit, snapshotAt, version } = await response.json();
  // The commit goes into a git argument.
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("live build-info.json: bad commit");
  // It is copied into two public files.
  if (snapshotAt && !/^\d{4}-\d\d-\d\dT[\d:.]{8,15}Z$/.test(snapshotAt)) throw new Error("live build-info.json: bad snapshotAt");
  // A build from before the numbers (versioning R1) has none.
  return { state: snapshotAt ? "ok" : "no-cms", commit, ...(snapshotAt && { snapshotAt }), ...(VERSION.test(version) && { version }) };
}
