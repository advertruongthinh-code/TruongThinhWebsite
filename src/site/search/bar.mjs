// Search bar markup (search-bar R1 to R5, mock approved 2026-11-22): one white block in the three places. No visible status line
// (owner 2026-11-17): results show on the grid, the outcome is announced to screen readers; notices have a row of their own above the
// input, so the typed text stays (owner 2026-12-25).
// `ghosts`: a ready search shown grey in the empty field, by group of products ("all" elsewhere). Each has results in its group
// (tests/search/keywords.test.mjs) and fits the narrowest phone field, 157px at 360px (search-bar R3).
export const COPY = {
  vi: {
    label: "Tìm sản phẩm quảng cáo",
    placeholder: "Tìm biển hiệu, hộp đèn, chữ nổi...",
    ghosts: {
      all: ["bảng hiệu quán cà phê", "chữ nổi inox", "kệ mỹ phẩm", "biển số nhà", "xe bán cà phê"],
      signage: ["hộp đèn", "chữ nổi inox", "biển vẫy quán cà phê", "mặt dựng alu"],
      "displays-booths": ["kệ mỹ phẩm", "gian hàng hội chợ", "quầy lễ tân"],
      "printing-decals": ["túi giấy", "decal dán kính", "menu quán ăn"],
      "led-displays": ["bảng LED chạy chữ", "màn hình LED", "neon quán cà phê"],
      "office-signs": ["biển số nhà", "kỷ niệm chương", "bảng tên để bàn"],
      "mobile-retail": ["xe bán cà phê", "xe bán bánh mì"],
    },
    imageHint: "Thêm chữ để lọc",
    chips: "Lọc kết quả",
    showAll: (n) => `Hiện tất cả (${n})`,
    showLess: "Thu gọn",
    rest: (n) => `Thêm ${n} loại`,
    clearText: "Xóa chữ",
    image: "Tìm bằng ảnh",
    replaceImage: "Đổi ảnh tìm",
    search: "Tìm",
    removeImage: () => "Bỏ ảnh",
    imageAlt: () => "Ảnh đang tìm",
    drop: "Thả ảnh vào đây để tìm",
    dropNote: "Một ảnh mỗi lần",
    videoOnly: "Chỉ tìm bằng ảnh",
    unsupported: "File chưa hỗ trợ",
    tooLarge: "Ảnh cần dưới 25 MB",
    unreadable: "Ảnh lỗi, thử JPG",
    slow: "Tìm ảnh chậm",
    retry: "Thử lại",
    trouble: "Lỗi tìm kiếm",
    imageTrouble: "Lỗi tìm ảnh",
    searching: "Đang tìm...",
    results: (n, text) => `${n} kết quả cho “${text}”`,
    imageResults: (n) => `${n} kết quả cho ảnh vừa chọn`,
    near: (n, text) => `Chưa có mẫu đúng với “${text}”. Đây là ${n} mẫu gần giống.`,
    empty: "Chưa thấy mẫu nào",
    notInGroup: "Nhóm này chưa có",
    searchAll: "Tìm tất cả",
    more: "Có thêm kết quả gợi ý",
  },
  en: {
    label: "Search advertising products",
    placeholder: "Search signs, lightboxes, raised letters...",
    ghosts: {
      all: ["light boxes", "steel letters", "cosmetics shelves", "house numbers", "coffee cart"],
      signage: ["light boxes", "steel letters", "projecting signs", "aluminium facade"],
      "displays-booths": ["cosmetics shelves", "exhibition booth", "reception counter"],
      "printing-decals": ["paper bags", "window decals", "restaurant menu"],
      "led-displays": ["scrolling LED sign", "LED screen", "neon cafe sign"],
      "office-signs": ["house numbers", "award plaque", "desk nameplate"],
      "mobile-retail": ["coffee cart", "banh mi cart"],
    },
    imageHint: "Add a few words",
    chips: "Filter results",
    showAll: (n) => `Show all (${n})`,
    showLess: "Show less",
    rest: (n) => `${n} more types`,
    clearText: "Clear text",
    image: "Search by image",
    replaceImage: "Change search image",
    search: "Search",
    removeImage: () => "Remove image",
    imageAlt: () => "Search image",
    drop: "Drop an image here to search",
    dropNote: "One image at a time",
    videoOnly: "Images only",
    unsupported: "File not supported",
    tooLarge: "Image over 25 MB",
    unreadable: "Bad image, try JPG",
    slow: "Image is slow",
    retry: "Try again",
    trouble: "Search error",
    imageTrouble: "Image error",
    searching: "Searching...",
    results: (n, text) => `${n} ${n === 1 ? "result" : "results"} for “${text}”`,
    imageResults: (n) => `${n} ${n === 1 ? "result" : "results"} for your image`,
    near: (n, text) => `No exact match for “${text}”. Here ${n === 1 ? "is 1 similar sample" : `are ${n} similar samples`}.`,
    empty: "No match yet",
    notInGroup: "None in this group",
    searchAll: "Search all",
    more: "More suggested results",
  },
};

const ICON = {
  chevron: '<path d="m6 15 6-6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  image: '<path d="M4 8h3.2l1.6-2.6h6.4L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
};
export const icon = (name) => `<svg class="search-bar__icon" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// Markup string, shared by the page and the Design System preview (scripts/docs/build-design-system.mjs). `place`: the preview's
// docked copy ("top" or "cta"); the page mounts it floating.
export const barMarkup = (copy, place = "") => `<div class="search-bar${place ? `" data-dock="${place}` : ""}">
  <span class="search-bar__sr" data-search-live aria-live="polite"></span>
  <div class="search-bar__shell">
    <div class="search-bar__notes"><div class="search-bar__note" data-search-note hidden></div></div>
    <div class="search-bar__chips" data-search-chips role="group" aria-label="${escape(copy.chips)}"></div>
    <form class="search-bar__row" role="search">
      <label class="search-bar__sr" for="search-bar-input">${escape(copy.label)}</label>
      <span class="search-bar__field">
        <input id="search-bar-input" type="search" autocomplete="off" enterkeyhint="search" maxlength="300" placeholder="${escape(copy.placeholder)}">
        <span class="search-bar__hint" data-search-hint aria-hidden="true"><span>${escape(copy.ghosts.all[0])}</span></span>
        <kbd class="search-bar__key" aria-hidden="true">Tab</kbd>
      </span>
      <button type="button" class="search-bar__tool search-bar__clear" data-search-clear-text aria-label="${escape(copy.clearText)}" title="${escape(copy.clearText)}">${icon("close")}</button>
      <span class="search-bar__sep" aria-hidden="true"></span>
      <span class="search-bar__media">
        <button type="button" class="search-bar__tool" data-search-image aria-label="${escape(copy.image)}" title="${escape(copy.image)}">${icon("image")}</button>
        <span class="search-bar__thumb" data-search-thumb hidden>
          <button type="button" class="search-bar__retake" data-search-replace aria-label="${escape(copy.replaceImage)}" title="${escape(copy.replaceImage)}"><img alt="${escape(copy.imageAlt())}"></button>
          <button type="button" class="search-bar__unthumb" data-search-remove aria-label="${escape(copy.removeImage())}">${icon("close")}</button>
        </span>
      </span>
      <button type="submit" class="search-bar__tool search-bar__go" aria-label="${escape(copy.search)}" title="${escape(copy.search)}">${icon("search")}</button>
    </form>
  </div>
</div>`;

export function createBar(copy) {
  const template = document.createElement("template");
  template.innerHTML = barMarkup(copy);
  const bar = template.content.firstElementChild;
  const $ = (selector) => bar.querySelector(selector);
  return {
    bar,
    form: $("form"),
    input: $("input"),
    clearText: $("[data-search-clear-text]"),
    imageButton: $("[data-search-image]"),
    thumb: $("[data-search-thumb]"),
    replaceButton: $("[data-search-replace]"),
    removeButton: $("[data-search-remove]"),
    chips: $("[data-search-chips]"),
    hint: $("[data-search-hint]"),
    note: $("[data-search-note]"),
    liveNode: $("[data-search-live]"),
  };
}
