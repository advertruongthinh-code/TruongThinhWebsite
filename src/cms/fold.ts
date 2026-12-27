/** Text as the searches of the CMS compare it: lowercase, without diacritics, d for đ. */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
