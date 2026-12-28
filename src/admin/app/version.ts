// Version of the running CMS (docs/designs/shared/versioning.md R4). Its build number is in the build-info.json beside it, which carries the
// number of the site it was built with: one commit, one build number.
import { useEffect, useState } from "react";
import { CMS_RELEASES } from "../../cms/version.ts";
import { loadBuildInfo } from "../site-context.js";

const [{ v }] = CMS_RELEASES;

export function useCmsVersion() {
  const [build, setBuild] = useState({ version: v, commit: null as string | null });
  useEffect(() => {
    loadBuildInfo().then(({ version, commit }: { version: string; commit: string | null }) => setBuild({ version: version.replace(/^[^+]*/, v), commit }), () => {}); // without the file: the number alone
  }, []);
  return build;
}
