// What the CMS calls one record of a kind in a sentence (cms-editor R2, one name per meaning). Pure module.
const NOUNS: Record<string, string> = {
  news: "bài", project: "công trình", "advertising-card": "card", menu: "menu", contact: "thông tin liên hệ", "page-copy": "trang", "home-projects": "dải công trình", "hero-slide": "ảnh hero", "client-logo": "logo",
};
export const isNamed = (type: string) => type in NOUNS;
/** `at`: a type, or a recordKey. */
export const nounOf = (at: string) => NOUNS[at.split(":")[0]] ?? "mục";
/** The same at the start of a sentence. */
export const NounOf = (at: string) => nounOf(at).replace(/^./u, (first) => first.toUpperCase());
