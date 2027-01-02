// Old public paths that moved (media-card R7, projects R2, news R2): one list feeds the Cloudflare _redirects file (real 301),
// the HTML fallback pages and the preview server routes (static-release R9).
import { ADVERTISING_PRODUCT_REDIRECTS } from "../../src/site/advertising-products/catalog.mjs";
import { MERGED_CARD_REDIRECTS } from "../../src/site/advertising-products/media-manifest.mjs";
import { KINDS, newsListPages, newsYearRedirects } from "./block-pages.mjs";
import { RENAMED_FILTER_SLUGS, projectListPages } from "./project-list.mjs";
import { groupSlug, localePrefix } from "./lib.mjs";

// One 301 per old slug of a page that is still in the projected files; a trashed page falls through to the static 404 (cms R3).
export const slugRedirects = (redirects, content) => redirects.flatMap(({ type, locale, slug, id }) => {
  const kind = type === "news" ? "news" : "projects";
  const page = (content[kind] ?? []).find((entry) => entry.id === id);
  const at = (value) => `${localePrefix(locale)}/${KINDS[kind].dir}/${value}/`;
  const current = page && (locale === "vi" ? page.slugVi : page.slugEn);
  return current && current !== slug ? [[at(slug), at(current)]] : [];
});

// EN group pages (News groups, project filters) moved from the Vietnamese slug to the English one (bilingual-required R3): one 301
// per EN page that existed, taken from the VI list pages; the older renamed filter slugs go straight to the new EN slug.
const groupRedirects = (content) => [
  ...newsListPages(content.news).filter(({ group }) => group).map(({ paths }) => [paths.vi, paths.en]),
  ...projectListPages(content.projects).filter(({ filter }) => filter.slug).map(({ paths }) => [paths.vi, paths.en]),
  ...Object.entries(RENAMED_FILTER_SLUGS).map(([from, to]) => [`/projects/${from}/`, `/projects/${groupSlug(to, "en")}/`]),
].map(([from, to]) => [`/en${from}`, `/en${to}`]);

export const legacyRedirects = (content, redirects = []) => [
  ...Object.entries(MERGED_CARD_REDIRECTS).map(([from, to]) => [`/advertising-products/p/${from}/`, `/advertising-products/p/${to}/`]),
  ...newsYearRedirects(content.news),
].flatMap(([from, to]) => ["vi", "en"].map((locale) => [`${localePrefix(locale)}${from}`, `${localePrefix(locale)}${to}`])).concat(
  Object.entries(RENAMED_FILTER_SLUGS).map(([from, to]) => [`/projects/${from}/`, `/projects/${to}/`]),
  groupRedirects(content),
  ADVERTISING_PRODUCT_REDIRECTS.map(([locale, from, to]) => [`${localePrefix(locale)}/advertising-products/${from}/`, `${localePrefix(locale)}/advertising-products/${to}/`]),
  slugRedirects(redirects, content),
);

// The old Sapo site on the same domain (seo R4): new page -> old paths of its 84-URL sitemap that match it. An old path without a
// matching page stays a 404. Old links have no trailing slash; _redirects matches the path exactly.
export const OLD_SITE_PATHS = {
  "/": ["frontpage"],
  "/about/": ["gioi-thieu", "lien-he", "noi-that-truong-thinh-tien-phong-ung-dung-cong-nghe-moi"],
  "/privacy/": ["chinh-sach"],
  "/residential/": [
    "no-i-tha-t", "pho-ng-kha-ch", "pho-ng-ngu", "phong-ngu", "pho-ng-be-p", "ha-ng-trang-tri", "va-t-lie-u-no-i-tha-t", "go", "nhua-gia-go",
    "phu-kien-nganh-noi-that", "tu-giay-go-cong-nghie-p-mdf-phu-melamine-800x330x915-mm",
    "kenh-ban-hang-quay-lai-danh-sach-san-pham-tu-giay-go-cong-nghie-p-mdf-phu-melamine-800x330x915-mm-mau-000",
    "tu-giay-go-cong-nghie-p-mdf-phu-melamine-800x340x450-mm-mau-002", "tu-ao-go-cong-nghie-p-mdf-phu-melamine-800x450x1600-mm-mau-000",
    "ke-tivi-hien-dai-140cmx40cmx141cm", "tu-tivi-dai-150cm-x25cm-x25cm", "ke-tivi-hien-dai-cho-moi-gia-dinh",
    "ke-sach-go-tu-dung-100cm-x30cm-x-80cm", "ke-sach-chu-u-chong-tham-cao-cap-147-x-74-x-20-cm", "ke-sach-tai-lieu-de-ban",
    "ke-sach-treo-3-tang-chong-tham-cao-cap-120-x-80-x-18-cm", "ke-sach-kiem-ban-hoc-go-chong-tham-cao-cap",
    "ke-sach-treo-chu-l-chong-tham-cao-cap-80-x-60-x-20-cm", "mieng-go-lam-ke-da-nang-nhieu-size-go-mdf-day-18mm-phu-malamine-chong-nuoc-chong-xuoc",
    "ke-to-ong-treo-tuong-go-mdf-co-lon-co-phu-kien-lap-di-kem",
    "kham-pha-phong-cach-modern-luxury-voi-noi-that-truong-thinh-dang-cap-va-tinh-te-cho-khong-gian-song-cua-ban",
    "cham-dut-kieu-nha-ve-sinh-truyen-thong-su-thay-doi-can-thiet", "do-go-cong-nghiep-su-lua-chon-hoan-hao-cho-moi-khong-gian",
    "noi-that-truong-thinh-mang-den-can-bep-hien-dai-va-day-cam-hung-1", "voi-khong-gian-3x4m-lam-sao-ban-co-the-thiet-ke-phong-ngu-tien-nghi",
    "thiet-ke-phong-ngu-hien-dai-tinh-te-khong-gian-nghi-ngoi-ly-tuong-cho-moi-gia-dinh", "thiet-ke-phong-ngu-dang-cap-bien-giac-mo-thanh-hien-thuc",
  ],
  "/commercial/": ["tai-sao-nen-chon-noi-that-dong-theo-yeu-cau", "lam-the-nao-de-cua-hang-ban-tro-nen-noi-bat"],
  "/projects/nha-pho/": ["dep-va-hien-dai-ket-hop-phong-cach-trong-thiet-ke-nha-pho"],
  "/projects/quan-cafe/": ["quan-cafe-san-vuon-yen-binh-noi-thu-gian-ly-tuong-giua-long-thanh-pho"],
  "/projects/van-phong/": ["pho-ng-la-m-vie-c", "thi-cong-voi-tam-huyet-nhung-buoc-diem-xuyet-cho-van-phong-moi"],
  "/news/": ["tin-tuc", "xu-huong-thiet-ke-noi-that-nam-2024"],
  "/advertising-products/": ["qua-ng-ca-o", "va-t-lie-u-qua-ng-ca-o", "nhu-a"],
  "/advertising-products/bang-hieu-quang-cao/": [
    "bie-n-hie-u", "truong-thinh-dia-chi-hang-dau-cho-quang-cao-va-bien-hieu-tai-ben-tre", "in-bang-hieu-tot-nhat-tai-ben-tre-dia-chi-dang-tin-cay",
  ],
  "/advertising-products/bang-hieu-quang-cao/bang-hieu-alu-mat-dung/": ["aluminium", "pano"],
  "/advertising-products/bang-hieu-quang-cao/chu-noi/": ["mica", "inox", "formex", "formex-3mm", "form-5mm", "formex-10mm"],
  "/advertising-products/bang-hieu-quang-cao/hop-den/": ["ho-p-de-n", "hop-den-in-2-mat"],
  "/advertising-products/man-hinh-bang-led/": ["den-led"],
  "/advertising-products/in-an-decal/": ["ca-c-loa-i-a-n-pha-m"],
  "/advertising-products/in-an-decal/decal-in-bat-tranh-canvas/": [
    "decal", "tranh-canvas", "tranh-canvas-bo-3-tranh", "tranh-do-ng-lu-c", "tranh-dong-luc", "tranh-dong-que", "hoa-moc-lan",
    "tranh-treo-tuong-muon-di-nhanh-hay-di-mot-minh-muon-di-xa-hay-di-cung-nhau-3", "tranh-treo-tuong-thay-doi-hoac-chap-nhan-ban-se-bi-sa-thai-3",
    "met-moi-voi-nhung-buc-tuong-trong-trai-ban-muon-tim-kiem-mot-cach-de-lam-moi-khong-gian-song-cua-minh-tranh-canvas-chinh-la-cau-tra-loi-hoan-hao",
  ],
  "/advertising-products/bien-van-phong/": ["bang-wifi-go-decor-quan", "bang-bao-cam-hut-thuoc-nosmoking-dan-tuong"],
  "/advertising-products/bien-van-phong/bang-chuc-danh-de-ban/": ["bang-chuc-danh-de-ban-mica"],
  "/advertising-products/bien-van-phong/ky-niem-chuong/": ["ky-nie-m-chuong", "ky-nien-chuong-thuy-tinh", "qua-ta-ng-qua-luu-nie-m"],
};

// Vietnamese moved from /vi/ to the root (owner 2026-11-22): an old /vi/ path of a moved page goes straight to its final
// target (one hop), then every other /vi/ path drops the prefix. Specific lines come first: Cloudflare takes the first match.
export const redirectsFile = (content, redirects = []) => {
  const moved = legacyRedirects(content);
  // Slug lines get no /vi/ twin: an old slug never lived under /vi/ (cms-data Q3), so 1,200 history rows stay under the limit.
  const oldVi = moved.filter(([from]) => !from.startsWith("/en/")).map(([from, to]) => [`/vi${from}`, to]);
  // A page named there may have moved since: straight to where it is now.
  const now = new Map(moved);
  const oldSite = Object.entries(OLD_SITE_PATHS).flatMap(([to, slugs]) => slugs.map((slug) => [`/${slug}`, now.get(to) ?? to]));
  const lines = [...moved, ...slugRedirects(redirects, content), ...oldVi, ...oldSite, ["/vi", "/"], ["/vi/*", "/:splat"]].map(([from, to]) => `${from} ${to} 301`)
    .filter((line, index, all) => all.indexOf(line) === index); // slug lines come from both moved and slugRedirects
  // Workers static assets take at most 2,000 static redirects (cms-data Q3); keep a margin for the wildcard lines.
  if (lines.length > 1900) throw new Error(`_redirects has ${lines.length} lines, limit 1900`);
  return `${lines.join("\n")}\n`;
};
