// File side of the page sources (site-shell R4): menu.json, contact.json, client-logos.json and the shell partials are read here and put in
// place of the markers of the source pages by page-source.mjs; nothing is written back into src/site.
import { readFileSync } from "node:fs";
import path from "node:path";
import { contentDirOf, loadBlockContent } from "./content-files.mjs";
import { readJsonSync, siteRoot } from "./lib.mjs";
import { replaceCounted } from "./lib-pure.mjs";
import { fillPageSource, linkContext } from "./page-source.mjs";
import { renderDataParts, renderShell } from "./shell.mjs";

export const MENU_PAGES = ["index.html", "residential/index.html", "commercial/index.html", "advertising-products/index.html", "about/index.html", "privacy/index.html", "404.html"];

const readContent = (name) => readJsonSync(path.join(contentDirOf(siteRoot), name));
const menu = readContent("menu.json");
// Contact links and CTA buttons (K8): every page source fills them from contact.json here, so block pages get them too.
export const contact = readContent("contact.json");
const clientLogos = readContent("client-logos.json");
const links = linkContext(loadBlockContent(siteRoot), contact);

// Source page (path relative to src/site) with the shell and data parts in place, before any record fills it.
export const readShellSource = (relativePath) => renderShell(renderDataParts(readFileSync(path.join(siteRoot, relativePath), "utf8")), relativePath);
export const readPageSource = (relativePath) => fillPageSource(readShellSource(relativePath), relativePath, { menu, clientLogos, links });

// Frame page of the block-built kinds (KINDS in block-pages). Only News uses About, and its pages close with the home page's contact
// invitation (news R6, owner 2026-12-25).
export const readFrameSource = (frame) => {
  const source = readPageSource(`${frame}/index.html`);
  if (frame !== "about") return source;
  const invitation = readPageSource("index.html").match(/<div class="site-invitation[\s\S]*?<\/div>/)[0];
  return replaceCounted(source, "</main>", () => `</main>\n\n      ${invitation}`, "news invitation");
};
