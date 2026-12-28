import { Fragment } from "react";
import { CMS_RELEASES } from "../../../cms/version.ts";
import { useCmsVersion } from "../../app/version.ts";
import { useBuildStatus } from "../status-store.ts";
import { versionOf } from "../status-words.ts";

// What runs where, and what is new in the CMS (versioning R4).
export function About() {
  const cms = useCmsVersion();
  const { status } = useBuildStatus();
  const rows: [string, string, string | null | undefined][] = [
    ["CMS", cms.version, cms.commit],
    ["Staging", versionOf(status?.staging), status?.staging?.commit],
    ["Site chính", versionOf(status?.live), status?.live?.commit],
  ];
  return (
    <section className="settings-me" aria-label="Giới thiệu">
      <h2>Giới thiệu</h2>
      <dl>
        {rows.map(([name, version, commit]) => <Fragment key={name}><dt>{name}</dt><dd>{version}{commit && ` · commit ${commit.slice(0, 7)}`}</dd></Fragment>)}
      </dl>
      <h3>Có gì mới trong CMS</h3>
      {CMS_RELEASES.map(({ v, date, items }) => <p key={v}>{v} ({date.split("-").reverse().join("/")}): {items.join("; ")}.</p>)}
    </section>
  );
}
