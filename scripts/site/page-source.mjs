// The data-filled parts of a page source: menu, navbar list, contact links, client logos, office JSON-LD, and for the standard pages
// (home, residential, commercial, about) their slots, project strip, home News and hero. Pure module, no Node built-ins: the build
// (sync-site-menu.mjs, prepare-static-assets.mjs) reads the files, the editor preview (src/cms/preview-data.ts) gets them over HTTP.
import { ADVERTISING_CLUSTERS } from "../../src/site/advertising-products/taxonomy.mjs";
import { hrefAttrs, resolveLink } from "../../src/cms/links.ts";
import { PROJECT_FILTERS, PROJECT_TYPES, SECTORS, newestFirst, renderHomeNews } from "./block-pages.mjs";
import { renderBlocks } from "./blocks.mjs";
import { fillClientLogos } from "./client-logos.mjs";
import { expandHero } from "./hero-slides.mjs";
import { PUBLIC_ORIGIN, alternateLinks, escapeHtml, groupSlug, ldScript, localePrefix, localized, replaceCounted } from "./lib-pure.mjs";
import { fillContact, fillSlots } from "./slots.mjs";

// Head office as Google Maps lists it (owner 2026-11-29): VI and EN text both find it on Maps, the link opens the place itself.
export const OFFICE = {
  name: "Quảng Cáo - Nội Thất TRƯỜNG THỊNH",
  // No-break spaces keep each place name on one line when the footer wraps.
  address: { vi: "E16 Đường Cảnh\u00a0Quan, Khu đô\u00a0thị Hưng\u00a0Phú, Phường Phú\u00a0Tân, tỉnh Vĩnh\u00a0Long", en: "E16 Đường Cảnh\u00a0Quan, Khu Đô\u00a0Thị Hưng\u00a0Phú Phố đi\u00a0bộ, Phú\u00a0Tân, Vĩnh\u00a0Long 930000, Vietnam" },
  postal: { streetAddress: "E16 Đường Cảnh Quan, Khu Đô Thị Hưng Phú", addressLocality: "Phú Tân", addressRegion: "Vĩnh Long", postalCode: "930000", addressCountry: "VN" },
  geo: { latitude: 10.2575424, longitude: 106.377428 },
  mapsHref: "https://www.google.com/maps?cid=6639589751384683438",
};
const navMarker = /( *)<!-- menu-nav -->/;
const desktopMarker = /( *)<!-- desktop-nav -->/;
// Navbar (site-shell R4): the first four menu groups, named by their aria (full name) or title.
const DESKTOP_GROUPS = 4;

// A VI-to-EN route that only changes the prefix is swapped by the runtime itself; a different slug needs data-en-href.
const option = ({ vi, en, label, marks }) => localized("a", label, `${marks} class="menu-option" ${hrefAttrs(vi, en)}`);
// Outside links (https, contact channels) open in a new tab; a contact channel without a link stays as a disabled item.
const outside = (href, label, marks) => {
  const en = label.en && label.en !== label.vi ? ` data-en="${escapeHtml(label.en)}"` : "";
  if (!href) return `<a${marks} class="menu-option" role="link" aria-disabled="true" tabindex="-1"${en}>${escapeHtml(label.vi)}</a>`;
  return `<a${marks} class="menu-option" href="${escapeHtml(href)}"${href.startsWith("https://") ? ' target="_blank" rel="noreferrer"' : ""}${en}>${escapeHtml(label.vi)}</a>`;
};

// The record a page:project/<id> or page:news/<id> link points to: its title is the label an item may leave empty.
const recordOf = (link, ctx) => {
  const [, kind, id] = link.match(/^page:(project|news)\/(.+)$/) ?? [];
  return kind ? (kind === "project" ? ctx.projects : ctx.news).get(id) : undefined;
};
// `at`: the name of an entry in the menu that is open in the CMS (preview-data.ts); the build has none. A label that the page named there lends is not typed here.
const marksOf = (at, text) => (at ? ` data-place="${at}"${text ? ` data-text="${at}.${text}"` : ""}` : "");
const item = ({ label, link, at }, ctx) => {
  const marks = marksOf(at, label && "label");
  const target = resolveLink(link, ctx);
  if (link.startsWith("contact:") || link.startsWith("https://")) return outside(target?.vi, label, marks);
  // A link whose target is gone (trashed project, unknown page) drops the item; the group stays.
  if (!target) return null;
  const record = recordOf(link, ctx);
  return option({ vi: target.vi, en: target.en, label: label ?? record.title, marks });
};

// The News group lists its newest posts under its own items (site-shell R4, owner 2026-12-26); 3, so the box is as tall as its neighbours.
const NEWEST_POSTS = 3;
const newestPosts = (ctx) => newestFirst([...ctx.news.values()]).slice(0, NEWEST_POSTS).map(({ id }) => ({ link: `page:news/${id}` }));

const group = (number, { title, aria, link, items, at }, ctx) => {
  const target = resolveLink(link, ctx);
  const entries = link === "page:news" ? [...items, ...newestPosts(ctx)] : items;
  return [
    `          <div${marksOf(at)} class="menu-group">`,
    `            <span class="menu-group__number">${String(number).padStart(2, "0")}</span>`,
    // aria-label keeps the full name when the title is only a short group name.
    `            <a class="menu-group__title"${target ? ` ${hrefAttrs(target.vi, target.en)}` : ""}${aria ? ` aria-label="${escapeHtml(aria.vi)}" data-en-aria-label="${escapeHtml(aria.en)}"` : ""}>`,
    `              <span${at ? ` data-text="${at}.title"` : ""} data-vi="${escapeHtml(title.vi)}" data-en="${escapeHtml(title.en)}">${escapeHtml(title.vi)}</span>`,
    "            </a>",
    '            <div class="menu-group__links">',
    ...entries.map((entry) => item(entry, ctx)).filter(Boolean).map((markup) => `              ${markup}`),
    "            </div>",
    "          </div>",
  ].join("\n");
};

export const renderMenuNav = (menu, ctx) => [
  '<nav\n          class="menu-nav"\n          aria-label="Menu toàn trang"\n          data-en-aria-label="Full-site menu"\n        >',
  ...menu.groups.map((entry, index) => group(index + 1, entry, ctx)),
  "        </nav>",
].join("\n");

export const renderDesktopList = (menu, ctx, indent) => [
  "<ul>",
  ...menu.groups.slice(0, DESKTOP_GROUPS).map(({ title, aria, link }) => {
    const { vi, en } = aria ?? title;
    return `${indent}  <li><a href="${resolveLink(link, ctx)?.vi ?? "#"}" data-vi="${escapeHtml(vi)}" data-en="${escapeHtml(en)}">${escapeHtml(vi)}</a></li>`;
  }),
  `${indent}</ul>`,
].join("\n");

// Head office for Google (bilingual plan PR 4): one LocalBusiness on the homepage, VI and EN alike; no opening hours (owner).
// sameAs lists the social channels contact.json has a link for.
export const officeLd = (contact) => ldScript([{
  "@type": "LocalBusiness", "@id": `${PUBLIC_ORIGIN}/#office`, name: OFFICE.name, url: `${PUBLIC_ORIGIN}/`,
  telephone: contact.channels.office.href.slice(4), address: { "@type": "PostalAddress", ...OFFICE.postal },
  geo: { "@type": "GeoCoordinates", ...OFFICE.geo }, hasMap: OFFICE.mapsHref,
  sameAs: ["facebook", "tiktok", "youtube"].map((key) => contact.channels[key].href).filter((href) => href.startsWith("https://")),
}]);

// What links resolve against (cms-plan part 2 K1): published projects and News by id, the clusters, the project types and the contact record.
export const linkContext = ({ projects, news }, contact) => ({
  projects: new Map(projects.map((page) => [page.id, page])), news: new Map(news.map((page) => [page.id, page])),
  clusters: ADVERTISING_CLUSTERS.map(({ id, slugVi, slugEn }) => ({ slug: id, slugVi, slugEn })), projectTypes: Object.keys(PROJECT_TYPES), contact,
});

// Page source with the shell in place (readShellSource) and the menu, navbar list, contact links and logos put in from their records. draft: see fillSlots.
export const fillPageSource = (shellSource, relativePath, { menu, clientLogos, links, draft }) => {
  const { contact } = links;
  const source = fillClientLogos(fillContact(shellSource, contact), clientLogos, relativePath, { draft });
  if (!navMarker.test(source)) throw new Error(`${relativePath} is missing <!-- menu-nav -->`);
  if (!desktopMarker.test(source)) throw new Error(`${relativePath} is missing <!-- desktop-nav -->`);
  const nav = renderMenuNav(menu, links);
  // A page's own group title, or its menu item (About), carries a static aria-current; pages built from blocks remove it in block-pages.
  const section = relativePath.split("/")[1] ? relativePath.split("/")[0] : null;
  const current = section ? nav.replace(new RegExp(`class="menu-(?:group__title|option)" href="/${section}/"`), '$& aria-current="page"') : nav;
  const markCurrent = (list) => section ? list.replace(`<li><a href="/${section}/"`, `<li class="selected"><a href="/${section}/" aria-current="page"`) : list;
  return (relativePath === "index.html" ? replaceCounted(source, "</head>", () => `  ${officeLd(contact)}\n  </head>`, "office ld") : source)
    .replace(navMarker, (_match, indent) => `${indent}${current}`)
    .replace(desktopMarker, (_match, indent) => `${indent}${markCurrent(renderDesktopList(menu, links, indent))}`);
};

export const standardPageHref = (id, locale) => `${localePrefix(locale)}/${id === "home" ? "" : `${id}/`}`;

// Project strip (projects R1, page-home R8): Residential and Commercial list their sector's projects in projects.json order and link to the
// sector filter; the home page lists the projects picked in content/home-projects.json and links to all projects.
const STRIP_MORE = { residential: { vi: "Xem các công trình nhà ở", en: "See our residential projects" }, commercial: { vi: "Xem các công trình kinh doanh", en: "See our commercial projects" } };
const projectStrip = (id, homeProjects, links) => {
  const sector = SECTORS.includes(id);
  const projectIds = sector ? [...links.projects.values()].filter((project) => project.sector === id).map((project) => project.id) : homeProjects.ids;
  if (!projectIds.length) return "";
  const cta = { type: "cta-arrow", text: sector ? STRIP_MORE[id] : { vi: "Xem tất cả công trình", en: "See all projects" },
    hrefVi: sector ? `/projects/${PROJECT_FILTERS[id]}/` : "/projects/", hrefEn: sector ? `/en/projects/${groupSlug(PROJECT_FILTERS[id], "en")}/` : "/en/projects/" };
  return renderBlocks({ blocks: [{ type: "project-slider", projectIds, photos: sector ? {} : homeProjects.photos }, cta] }, links);
};

// A standard page (SLOT_PAGES id) from its filled source: slots, project strip, News, self canonical and hreflang, hero. finishPage and
// localeHtml come after it. pageCopy: page-copy.json; hero: { data, orderScript } of expandHero; warn hears of slots the page lost; draft: see fillSlots.
export const renderStandardPage = (id, source, { pageCopy, homeProjects, hero, links, warn, draft }) => {
  let html = fillSlots(source, pageCopy[id], { warn, draft, links });
  if (id === "home" || SECTORS.includes(id)) html = replaceCounted(html, "<!-- project-strip -->", () => projectStrip(id, homeProjects, links), `${id} project strip`);
  if (id === "home") html = replaceCounted(html, "<!-- home-news -->", () => renderHomeNews([...links.news.values()]), "home news");
  html = replaceCounted(html, "</title>", () => `</title>\n    ${alternateLinks(standardPageHref(id, "vi"), standardPageHref(id, "en")).join("\n    ")}`, `${id} canonical`);
  return expandHero(html, hero.data, hero.orderScript);
};
