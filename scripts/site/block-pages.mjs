// Block-built pages (projects R3, news R3, layout-library R4): header, menu and footer frame come from an existing page,
// the <main> body is the block list from src/site/content/<kind>.json. Routes use VI and EN slugs, one shared source file.
import { NEWS_GROUPS, newsTeaser, renderBlocks } from "./blocks.mjs";
import { homeNewsSet } from "./home-news.mjs";
import { absoluteSrc } from "./media-src.mjs";
import { GROUP_SLUG_EN, PUBLIC_ORIGIN, TITLE_SUFFIX, alternateLinks, breadcrumbLd, collectionLd, escapeHtml, groupSlug, homePath, localePrefix, localizedLd } from "./lib-pure.mjs";
import { layoutErrors } from "../../src/cms/layouts.mjs";
import { LINK, hrefAttrs, resolveLink } from "../../src/cms/links.mjs";

export { NEWS_GROUPS };

// The sector is also the sector page directory, used as its frame and namespace.
export const SECTORS = ["residential", "commercial"];
// Sector short names (menu group titles, project filter chips).
export const SECTOR_LABEL = { residential: { vi: "Nhà ở", en: "Residential" }, commercial: { vi: "Kinh doanh", en: "Commercial" } };

// Per page kind: route directory, frame page, namespace, JSON-LD type, parent breadcrumb entry.
export const KINDS = {
  projects: { dir: "projects", frame: (page) => page.sector, namespace: "project", schema: "Article", parent: { vi: "Công trình", en: "Projects" } },
  // The About page is not on the navbar, so the frame underlines no item; drop the menu's aria-current.
  news: { dir: "news", frame: () => "about", namespace: "news", schema: "BlogPosting", parent: { vi: "Tin tức", en: "News" } },
};

export const pageHref = (kind, locale, page) => `${localePrefix(locale)}/${KINDS[kind].dir}/${locale === "vi" ? page.slugVi : page.slugEn}/`;
export const projectHref = (locale, project) => pageHref("projects", locale, project);
// One source file per page; the VI and EN routes both point at it, localeHtml switches the language.
export const pageSource = (kind, page) => `${KINDS[kind].dir}/${page.id}/index.html`;
export const blockRoutes = (content) => Object.keys(KINDS).flatMap((kind) => (content[kind] ?? []).flatMap((page) => ["vi", "en"].map((locale) => [pageHref(kind, locale, page), pageSource(kind, page)])));

const jsonLd = (kind, page) => localizedLd((locale) => {
  const url = `${PUBLIC_ORIGIN}${pageHref(kind, locale, page)}`;
  return [
    {
      "@type": KINDS[kind].schema, "@id": `${url}#article`, headline: page.title[locale], description: page.description[locale], inLanguage: locale,
      image: absoluteSrc(page.cover.src, PUBLIC_ORIGIN), mainEntityOfPage: url,
      ...(page.published ? { datePublished: page.published, dateModified: page.updated ?? page.published } : {}),
      author: { "@type": "Organization", name: "Trường Thịnh", url: `${PUBLIC_ORIGIN}/` },
    },
    breadcrumbLd([["Trường Thịnh", homePath(locale)], [KINDS[kind].parent[locale], `${localePrefix(locale)}/${KINDS[kind].dir}/`], [page.title[locale], pageHref(kind, locale, page)]]),
  ];
});

// Each anchor in the frame page must match exactly the expected number of times; if the frame changes the build stops instead of emitting a page missing SEO.
const replaceCounted = (html, pattern, replacement, name, expected = 1) => {
  const count = typeof pattern === "string" ? html.split(pattern).length - 1 : (html.match(new RegExp(pattern.source, `${pattern.flags}g`)) ?? []).length;
  if (count !== expected) throw new Error(`frame template anchor "${name}" matched ${count} times`);
  if (!expected) return html;
  return typeof pattern === "string" ? html.replaceAll(pattern, replacement) : html.replace(pattern, replacement);
};

// News article head (news R3) like an Espacio article (measured 2026-11-11): white, centred "Tin tức / group" crumb, large left title,
// centred date matching the JSON-LD datePublished.
const articleHead = (page) => {
  const group = NEWS_GROUPS[page.group];
  const [year, month, day] = page.published.split("-");
  return [
    '<header class="blk blk-article-head blk-article-head--post section-gap" data-header-tone="ink">',
    // Opening motion like Espacio (owner 2026-11-14): the crumb rises line by line at once, the title 0.3s later, the date fades word by word at 0.9s.
    // The group label links to the group page: group pages have no filter chip on the list page (news R2, owner 2026-11-09).
    `  <p class="blk-article-head__crumb" data-motion-lines><a class="blk-article-head__news" href="/news/" data-en-href="/en/news/" data-en="News">Tin tức</a><span class="blk-article-head__slash" aria-hidden="true">/</span><a class="blk-article-head__group" href="/news/${page.group}/" data-en-href="/en/news/${groupSlug(page.group, "en")}/" data-en="${escapeHtml(group.en)}">${escapeHtml(group.vi)}</a></p>`,
    `  <h1 class="blk-article-head__title" data-motion-lines data-motion-delay="0.3" data-en="${escapeHtml(page.title.en)}">${escapeHtml(page.title.vi)}</h1>`,
    `  <p class="blk-article-head__date" data-motion-words data-motion-delay="0.9"><time datetime="${page.published}">${day}/${month}/${year}</time></p>`,
    "</header>\n",
  ].join("\n");
};

export const renderBlockPage = (kind, template, page, ctx) => {
  const frame = KINDS[kind].frame(page);
  const head = [
    // Search title (projects R3): optional `seoTitle` puts the type keyword first; the h1 keeps the display name.
    `<title data-en="${escapeHtml((page.seoTitle ?? page.title).en)}${TITLE_SUFFIX}">${escapeHtml((page.seoTitle ?? page.title).vi)}${TITLE_SUFFIX}</title>`,
    ...alternateLinks(pageHref(kind, "vi", page), pageHref(kind, "en", page)),
    `<meta property="og:image" content="${absoluteSrc(page.cover.src, PUBLIC_ORIGIN)}" />`,
    jsonLd(kind, page),
  ].join("\n    ");
  const heroScript = /<script>\s*\/\/ detail-pages R5:[\s\S]*?<\/script>\s*/;
  return [
    // Drop the hero slide-picker script of the sector page: block-built pages have no slideshow. The About page has no such script.
    [heroScript, "", "hero slide script", heroScript.test(template) ? 1 : 0],
    [/<title\b[^>]*>[\s\S]*?<\/title>/, () => head, "title"],
    [/(<meta\s+name="description"\s+content=")[^"]*("\s+data-en-content=")[^"]*"/, (_match, before, middle) => `${before}${escapeHtml(page.description.vi)}${middle}${escapeHtml(page.description.en)}"`, "meta description"],
    [`data-barba-namespace="${frame}"`, `data-barba-namespace="${KINDS[kind].namespace}"`, "namespace"],
    [`href="/${frame}/" data-language-option="vi"`, `href="${pageHref(kind, "vi", page)}" data-language-option="vi"`, "language vi"],
    [`href="/en/${frame}/" data-language-option="en"`, `href="${pageHref(kind, "en", page)}" data-language-option="en"`, "language en"],
    // A project page belongs to Projects, not to its sector frame: move the navbar mark and the menu mark to Projects;
    // like an advertising card detail, the underline stays hidden until hover (owner 2026-11-13, detail.css `is-project-detail`).
    ...(kind === "projects" ? [
      [' aria-current="page"', "", "frame current page", 2],
      ['<li class="selected">', "<li>", "nav selected"],
      ['<li><a href="/projects/"', '<li class="selected"><a href="/projects/" aria-current="page"', "nav projects"],
      ['class="menu-group__title" href="/projects/"', 'class="menu-group__title" href="/projects/" aria-current="page"', "menu projects"],
      ['class="detail-page"', 'class="detail-page is-project-detail"', "body project detail"],
    ] : []),
    [/<main id="noi-dung">[\s\S]*?<\/main>/, () => `<main id="noi-dung">\n${kind === "news" ? articleHead(page) : ""}${renderBlocks(page, ctx)}\n      </main>`, "main"],
    ...(kind === "news" ? [[' aria-current="page"', "", "menu current page"]] : []),
  ].reduce((html, [pattern, replacement, name, expected]) => replaceCounted(html, pattern, replacement, name, expected), template);
};
export const renderProjectPage = (template, project, ctx) => renderBlockPage("projects", template, project, ctx);

// News list page (news R2): newest first, 12 posts per page. The filter row is "Tất cả" plus each group that has posts (owner
// 2026-11-15, replacing the year chips); old year pages redirect to /news/ (NEWS_YEAR_REDIRECTS). A group page with fewer than
// NEWS_GROUP_INDEX_MIN posts is noindex, follow (thin page). Every post has EN (cms-content R2), so VI and EN lists match.
const NEWS_PAGE_SIZE = 12;
// Reserved first path segments under /news/ in both locales.
const NEWS_GROUP_SLUGS = Object.keys(NEWS_GROUPS).flatMap((group) => [group, GROUP_SLUG_EN[group]]);
const newsLists = (news) => {
  const sorted = news.toSorted((left, right) => right.published.localeCompare(left.published) || left.id.localeCompare(right.id));
  const lists = [
    { posts: sorted },
    ...Object.keys(NEWS_GROUPS).map((group) => ({ group, posts: sorted.filter((post) => post.group === group) })).filter((list) => list.posts.length),
  ];
  const groups = lists.flatMap(({ group }) => (group ? [group] : []));
  return lists.flatMap(({ group = null, posts }) => {
    const count = Math.max(1, Math.ceil(posts.length / NEWS_PAGE_SIZE));
    // The group segment of the path is the English slug on an EN page (bilingual-required R3); bases and paths hold both locales.
    const bases = Object.fromEntries(["vi", "en"].map((locale) => [locale, `/news/${group ? `${groupSlug(group, locale)}/` : ""}`]));
    return Array.from({ length: count }, (_, index) => ({
      group, groups, total: posts.length, number: index + 1, count, bases,
      paths: Object.fromEntries(Object.entries(bases).map(([locale, base]) => [locale, index ? `${base}page/${index + 1}/` : base])),
      posts: posts.slice(index * NEWS_PAGE_SIZE, (index + 1) * NEWS_PAGE_SIZE),
    }));
  });
};
export const newsListPages = (news, locale = "vi") => newsLists(news).map((listPage) => ({ ...listPage, locale, base: listPage.bases[locale], path: listPage.paths[locale] }));
// Year filter pages were removed (owner 2026-11-15): each year that has posts keeps its old path as a redirect to /news/.
export const NEWS_GROUP_INDEX_MIN = 5;
export const newsYearRedirects = (news) => [...new Set(news.map((post) => post.published.slice(0, 4)))].map((year) => [`/news/${year}/`, "/news/"]);
export const newsListSource = (listPage) => `${localePrefix(listPage.locale ?? "vi")}${listPage.path}index.html`.slice(1);
export const newsListRoutes = (news) => ["vi", "en"].flatMap((locale) => newsListPages(news, locale).map((listPage) => [`${localePrefix(locale)}${listPage.path}`, newsListSource(listPage)]));

// News card following Espacio /en/news: one cover image and the title only (owner 2026-11-11: title, no kicker); large (first post), regular and horizontal variants.
// Classes are written out in full so the orphan-selectors test sees where each CSS variant is produced. The large card is above the fold, so its image
// loads immediately (LCP); the other cards are lazy. The title text is wrapped in an inline span so the hover underline follows the text width.
const NEWS_CARD_VARIANT = { main: " blk-news-card--main", row: " blk-news-card--row" };
const newsCard = (post, variant = "") => {
  // The large card image is the LCP: load early, sizes set to half the page on desktop so an oversized variant is not fetched.
  const loading = variant === "main" ? 'loading="eager" fetchpriority="high" sizes="(max-width: 960px) 100vw, 50vw"' : 'loading="lazy"';
  return [
    `<a class="blk-news-card${NEWS_CARD_VARIANT[variant] ?? ""}" href="${pageHref("news", "vi", post)}" data-en-href="${pageHref("news", "en", post)}">`,
    `<span class="blk-news-card__media"><img src="${post.cover.src}" width="${post.cover.width}" height="${post.cover.height}" alt="${escapeHtml(post.cover.altVi)}" data-en-alt="${escapeHtml(post.cover.altEn)}" ${loading} /></span>`,
    `<span class="blk-news-card__title"><span class="blk-news-card__text" data-en="${escapeHtml(post.title.en)}">${escapeHtml(post.title.vi)}</span></span>`,
    "</a>",
  ].join("");
};

// Home News strip (news R4, owner 2026-11-11: News only on the home page, like espaciohomedesign.com/en right under the hero):
// 3 cells of teasers (group, title, "Read more" on hover) over the whole home set.
// Every post of the home set is a link in the HTML, dealt newest first into 3 cells (post i in cell i % 3). The first post of each cell shows;
// the others are idle, stacked in the same grid area, so every cell is as tall as the tallest post without JavaScript (news R4).
export const renderHomeNews = (news) => {
  const posts = homeNewsSet(news);
  if (!posts.length) return "";
  return [
    '<section class="home-news section-gap" aria-labelledby="home-news-title" data-header-tone="ink">',
    '  <h2 class="sr-only" id="home-news-title" data-en="News">Tin tức</h2>',
    '  <div class="home-news__grid">',
    ...[0, 1, 2].flatMap((cell) => [
      '  <div class="home-news__cell">',
      ...posts.filter((_, index) => index % 3 === cell).map((post, round) => newsTeaser(post, { idle: round > 0 })),
      "  </div>",
    ]),
    "  </div>",
    "</section>",
  ].join("\n");
};

// List page frame (News, Projects) built on the About page: SEO head, namespace, language-switch link, h1 and filter row.
const renderListFrame = (template, { paths, title, kicker, h1, description, namespace, filterLabel, chips, body, noindex = false, image, ld }) => {
  const head = [
    `<title data-en="${escapeHtml(title.en)}${TITLE_SUFFIX}">${escapeHtml(title.vi)}${TITLE_SUFFIX}</title>`,
    ...alternateLinks(paths.vi, `/en${paths.en}`),
    ...(noindex ? ['<meta name="robots" content="noindex, follow" />'] : []),
    ...(image ? [`<meta property="og:image" content="${absoluteSrc(image, PUBLIC_ORIGIN)}" />`] : []),
    ...(ld ? [ld] : []),
  ].join("\n    ");
  const chipLinks = chips.map(({ href, enHref, label, current }) => `<a class="blk-news-filter__chip" ${hrefAttrs(href, enHref)}${current ? ' aria-current="true"' : ""} data-en="${escapeHtml(label.en)}">${escapeHtml(label.vi)}</a>`).join("");
  const main = [
    // White head with a small kicker over a large centred title and centred filters like Espacio /en/news (owner 2026-11-14).
    // Opening motion: the kicker and title block zooms from 1.1 to 1 in 2.5s while both fade in word by word after 0.6s.
    '<header class="blk blk-article-head blk-article-head--list section-gap" data-header-tone="ink">',
    '  <div class="blk-article-head__titles" data-motion-hero-wrapper-zoom>',
    `  <p class="blk-article-head__kicker" data-motion-words data-motion-delay="0.6" data-en="${escapeHtml(kicker.en)}">${escapeHtml(kicker.vi)}</p>`,
    // Espacio fills the title to the column width (fillText); --chars-vi/--chars-en let CSS size each locale's title the same way.
    `  <h1 class="blk-article-head__title" data-motion-words data-motion-delay="0.6" style="--chars-vi: ${[...h1.vi].length}; --chars-en: ${[...h1.en].length}" data-en="${escapeHtml(h1.en)}">${escapeHtml(h1.vi)}</h1>`,
    "  </div>",
    `  <nav class="blk-news-filter" aria-label="${escapeHtml(filterLabel.vi)}" data-en-aria-label="${escapeHtml(filterLabel.en)}">${chipLinks}</nav>`,
    "</header>",
    body,
  ].join("\n");
  return [
    [/<title\b[^>]*>[\s\S]*?<\/title>/, () => head, "title"],
    [/(<meta\s+name="description"\s+content=")[^"]*("\s+data-en-content=")[^"]*"/, (_match, before, middle) => `${before}${escapeHtml(description.vi)}${middle}${escapeHtml(description.en)}"`, "meta description"],
    ['data-barba-namespace="about"', `data-barba-namespace="${namespace}"`, "namespace"],
    ['href="/about/" data-language-option="vi"', `href="${paths.vi}" data-language-option="vi"`, "language vi"],
    ['href="/en/about/" data-language-option="en"', `href="/en${paths.en}" data-language-option="en"`, "language en"],
    // Drop the menu's aria-current before inserting the page body, because the pagination bar also uses aria-current="page".
    [' aria-current="page"', "", "menu current page"],
    [/<main id="noi-dung">[\s\S]*?<\/main>/, () => `<main id="noi-dung">\n${main}\n      </main>`, "main"],
  ].reduce((html, [pattern, replacement, name]) => replaceCounted(html, pattern, replacement, name), template);
};

// Espacio layout: the first post is a large card in the left column, the next 4 posts form a 2x2 grid in the right column, the rest are horizontal cards below that grid.
const newsListBody = (posts) => {
  const [first, ...rest] = posts;
  if (!first) return "";
  return [
    '<div class="blk-news-list__grid">',
    `<div class="blk-news-list__main">${newsCard(first, "main")}</div>`,
    '<div class="blk-news-list__side">',
    `<div class="blk-news-list__quad">${rest.slice(0, 4).map((post) => newsCard(post)).join("")}</div>`,
    ...rest.slice(4).map((post) => newsCard(post, "row")),
    "</div>",
    "</div>",
  ].join("");
};

export const renderNewsListPage = (template, listPage) => {
  const name = listPage.group ? NEWS_GROUPS[listPage.group].title : { vi: "Tin tức tư vấn nội thất và quảng cáo", en: "Interior and signage advice" };
  const suffix = listPage.number > 1 ? { vi: ` — trang ${listPage.number}`, en: ` — page ${listPage.number}` } : { vi: "", en: "" };
  const pager = listPage.count > 1 ? `<nav class="blk-news-pager" aria-label="Trang" data-en-aria-label="Pages">${Array.from({ length: listPage.count }, (_, index) => {
    const pagePath = index ? `${listPage.base}page/${index + 1}/` : listPage.base;
    return `<a href="${pagePath}"${index + 1 === listPage.number ? ' aria-current="page"' : ""}>${index + 1}</a>`;
  }).join("")}</nav>` : "";
  return renderListFrame(template, {
    paths: listPage.paths, kicker: { vi: "Tư vấn và xu hướng", en: "Advice and trends" }, h1: listPage.group ? NEWS_GROUPS[listPage.group] : { vi: "Tin tức", en: "News" },
    namespace: "news", noindex: Boolean(listPage.group) && listPage.total < NEWS_GROUP_INDEX_MIN,
    title: { vi: name.vi + suffix.vi, en: name.en + suffix.en },
    description: { vi: `${name.vi}. Bài viết từ xưởng nội thất và quảng cáo Trường Thịnh ở Vĩnh Long, miền Tây.`, en: `${name.en}. Articles from the Trường Thịnh interior and signage workshop in Vinh Long, Mekong Delta.` },
    filterLabel: { vi: "Nhóm bài viết", en: "Article groups" },
    chips: [null, ...listPage.groups].map((group) => ({ href: `/news/${group ? `${group}/` : ""}`, enHref: `/en/news/${group ? `${groupSlug(group, "en")}/` : ""}`, label: group ? NEWS_GROUPS[group].chip : { vi: "Tất cả", en: "All" }, current: group === listPage.group })),
    body: `<section class="blk blk-news-list section-gap" data-header-tone="ink">${newsListBody(listPage.posts)}${pager}</section>`,
    image: listPage.posts[0]?.cover.src,
    ld: localizedLd((locale) => collectionLd({ path: `${localePrefix(locale)}${listPage.paths[locale]}`, name: name[locale], description: `${name[locale]}.`,
      items: listPage.posts.map((post) => [post.title[locale], pageHref("news", locale, post)]),
      crumbs: [["Trường Thịnh", homePath(locale)], [KINDS.news.parent[locale], `${localePrefix(locale)}/news/`], ...(listPage.group ? [[name[locale], `${localePrefix(locale)}${listPage.bases[locale]}`]] : [])] })),
  });
};

// Fields specific to each kind: sector and project type; group, publish date and slug must not collide with News group and pagination pages.
// Project card (projects R2, owner 2026-11-09): the author sets the card frame (width, height) then picks the card images; every image
// fits the frame ratio exactly, no leftover area. Without `card` the card has only the cover image.
const isSize = (value) => Number.isSafeInteger(value) && value > 0;
const cardErrors = (card, at) => {
  if (card === undefined) return [];
  if (!isSize(card?.width) || !isSize(card?.height)) return [`${at}: card.width and card.height must be positive integers`];
  if (!Array.isArray(card.media) || !card.media.length) return [`${at}: card.media must have at least one image`];
  return card.media.flatMap((media, index) => [
    ...(media?.src && media.altVi && media.altEn ? [] : [`${at}: card.media[${index}] is missing src, altVi or altEn`]),
    ...(isSize(media?.width) && isSize(media?.height) && BigInt(media.width) * BigInt(card.height) === BigInt(media.height) * BigInt(card.width)
      ? [] : [`${at}: card.media[${index}] khác tỷ lệ khung thẻ ${card.width}x${card.height}`]),
  ]);
};
const pageLayoutErrors = (kind, page, at) => layoutErrors(kind, page).map(({ message }) => `${at}: ${message}`);
export const kindFieldErrors = (kind, page, at) => {
  if (kind === "projects") return [
    ...(SECTORS.includes(page.sector) ? [] : [`${at}: sector phải là ${SECTORS.join(", ")}`]),
    ...(PROJECT_TYPES[page.type]?.sector === page.sector ? [] : [`${at}: type phải là loại thuộc mảng ${page.sector}: ${Object.keys(PROJECT_TYPES).filter((type) => PROJECT_TYPES[type].sector === page.sector).join(", ")}`]),
    // id is also the source file directory (projects/<id>/index.html); colliding with a filter slug would overwrite the filter page.
    ...[...new Set([page.id, page.slugVi, page.slugEn])].filter((slug) => FILTER_SLUGS.includes(slug)).map((slug) => `${at}: id hoặc slug ${slug} trùng đường dẫn lọc công trình`),
    ...(page.seoTitle === undefined ? [] : ["vi", "en"].filter((side) => !page.seoTitle?.[side]?.trim?.()).map((side) => `${at}.seoTitle: missing ${side.toUpperCase()} text`)),
    ...cardErrors(page.card, at),
    // The Zalo CTA block is always the last block, right above the footer (owner 2026-11-22).
    ...(page.blocks?.some((block) => block.type === "contact-quick") && page.blocks.at(-1)?.type !== "contact-quick" ? [`${at}: contact-quick (CTA) must be the last block`] : []),
    // Layout locked by media count (cms-content R5).
    ...pageLayoutErrors(kind, page, at),
  ];
  const errors = [];
  if (!Object.hasOwn(NEWS_GROUPS, page.group)) errors.push(`${at}: group phải là ${Object.keys(NEWS_GROUPS).join(", ")}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(page.published ?? "")) errors.push(`${at}: published phải là YYYY-MM-DD`);
  // id is also the source file directory (news/<id>/index.html); colliding with a group, year or pagination page would overwrite the list page.
  for (const slug of new Set([page.id, page.slugVi, page.slugEn])) if (slug === "page" || NEWS_GROUP_SLUGS.includes(slug) || /^\d{4}$/.test(slug ?? "")) errors.push(`${at}: id hoặc slug ${slug} trùng đường dẫn nhóm, năm hoặc phân trang`);
  return [...errors, ...pageLayoutErrors(kind, page, at)];
};

// All-projects page (projects R2): staggered grid like Advertising products, clicking a card opens the project page.
// Filtering by sector or type uses dedicated pages with crawlable paths; filter slugs must not collide with project slugs.
export const PROJECT_FILTERS = { residential: "nha-o", commercial: "kinh-doanh" };
// Project types (projects R2): key is the filter page slug; the site menu links to every type page even if a type has no projects yet.
export const PROJECT_TYPES = {
  // Labels and order follow the Nhà ở and Kinh doanh hero kickers (owner 2026-11-15): residential first, then commercial.
  "nha-pho": { sector: "residential", label: { vi: "Nhà phố", en: "Townhouses" } },
  "can-ho": { sector: "residential", label: { vi: "Căn hộ", en: "Apartments" } },
  "homestay-khach-san": { sector: "residential", label: { vi: "Homestay", en: "Homestays" } },
  "quan-cafe": { sector: "commercial", label: { vi: "Cafe", en: "Cafes" } },
  "nha-hang": { sector: "commercial", label: { vi: "Nhà hàng", en: "Restaurants" } },
  "showroom-cua-hang": { sector: "commercial", label: { vi: "Showroom", en: "Showrooms" } },
  "van-phong": { sector: "commercial", label: { vi: "Văn phòng", en: "Offices" } },
};
export const projectTypeHref = (type, locale) => `${localePrefix(locale)}/projects/${groupSlug(type, locale)}/`;
const FILTER_SLUGS = [...Object.values(PROJECT_FILTERS), ...Object.keys(PROJECT_TYPES)].flatMap((slug) => [slug, GROUP_SLUG_EN[slug]]);

// Site menu (content/menu.json, cms-content R7, K8): exactly 6 groups { title, aria?, link, items }, at most 12 items
// each; an item's label may be empty only on a project or news link (the record title is used).
export const MENU_GROUPS = 6;
export const MENU_ITEMS = 12;
const isLabel = (value) => value !== null && typeof value === "object" && [value.vi, value.en].every((text) => typeof text === "string" && text.trim());
export const menuShapeErrors = (menu, at) => {
  if (!Array.isArray(menu?.groups) || menu.groups.length !== MENU_GROUPS) return [`${at}: menu phải có đúng ${MENU_GROUPS} nhóm`];
  return menu.groups.flatMap((group, index) => {
    const where = `${at}: nhóm ${index + 1}`;
    if (!isLabel(group?.title) || !LINK.test(group?.link ?? "") || (group.aria !== undefined && !isLabel(group.aria))) return [`${where} cần title VI/EN, link đúng cú pháp, aria VI/EN nếu có`];
    if (!Array.isArray(group.items) || group.items.length > MENU_ITEMS) return [`${where} có tối đa ${MENU_ITEMS} mục con`];
    return group.items.flatMap((entry, itemIndex) => (LINK.test(entry?.link ?? "") && (isLabel(entry.label) || (entry.label === undefined && /^page:(project|news)\//.test(entry.link)))
      ? [] : [`${where}, mục ${itemIndex + 1} cần link đúng cú pháp và label VI/EN (bỏ trống được khi trỏ công trình hay tin)`]));
  });
};
// ctx as resolveLink takes it; contact links are left out (an empty channel renders a disabled item).
export const menuLinkErrors = (menu, ctx, at) => (menu?.groups ?? []).flatMap((group, index) => [group, ...(group?.items ?? [])]
  .filter(({ link } = {}) => typeof link === "string" && !link.startsWith("contact:") && resolveLink(link, ctx) === null)
  .map(({ link }) => `${at}: nhóm ${index + 1}: ${link} trỏ trang không còn`));
export const menuErrors = (menu, ctx, at) => {
  const shape = menuShapeErrors(menu, at);
  return shape.length ? shape : menuLinkErrors(menu, ctx, at);
};
