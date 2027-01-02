// Vietnamese wording and place of a save error (cms-editor R4, R8). Pure module. `error` is one entry of the Worker's `errors` or
// `missing` list: { message, level, code? }. Returns { text, block, field, chip }: block is the block index the preview selects, field
// the page field the Thông tin tab marks (null for neither), chip names an empty VI or EN field ("EN: Mô tả", cms-editor R4) or is
// null. Anything not listed reads "Chưa hợp lệ: <message>".
import type { RecordError } from "./contract.ts";
import { CTA_NAMES, slotName } from "./site-model.ts";
import { listOf, paragraphs, plainText, typoWarnings } from "./inline-marks.ts";

const GROUP = /nhóm (\d+)(?:, mục (\d+))?/;
const BY_CODE: Record<string, (error: RecordError) => string> = {
  "layout-locked": (error) => `Layout này cần thêm ${error.missing} media.`,
  "media-min": (error) => `Cần thêm ${error.missing} media cho layout này.`,
  "media-max": (error) => `Thừa ${error.extra} media so với layout này: bớt media hoặc chọn layout lớn hơn.`,
  "layout-chain": () => "Các khối chưa khớp layout. Chọn lại layout.",
  "layout-unknown": () => "Chưa chọn layout.",
  "crop-ratio": () => "Khung cắt ảnh chưa đúng tỉ lệ của chỗ đặt.",
  "media-unknown": () => "Có media không còn trong thư viện.",
  "video-ratio": () => "Video không cắt được nên phải đúng khung sẵn: 16:9 trong trang, một trong 8 khung card trong card.",
  "media-kind": () => "Loại media này không đặt được ở đây.",
  "media-reuse": (error) => {
    const [, media, where] = /media (\S+) is already used by (.+?) \(/.exec(error.message) ?? [];
    return media ? `Ảnh ${media} đã dùng ở ${where}. Mỗi ảnh chỉ đặt ở một trang.` : "Ảnh này đã dùng ở trang khác.";
  },
  "alt-dup": (error) => {
    const [, first, second] = /media (\S+) and (\S+) share alt/.exec(error.message) ?? [];
    return `Hai media trùng mô tả ảnh${first ? `: ${first} và ${second}` : ""}.`;
  },
  "strip-photo": () => "Ảnh này không còn trong công trình. Chọn ảnh khác, hoặc dùng ảnh bìa.",
  "card-product": () => "Chưa chọn sản phẩm chính.",
  "pool-dup": (error) => `Có media đã dùng ở card ${/by card (\S+)/.exec(error.message)?.[1] ?? "khác"}.`,
  "pool-min": () => "Cụm sản phẩm này sẽ thiếu một kiểu khung (đứng, vuông, ngang hoặc rất dài). Giữ khung cũ, hoặc thêm card khác có khung đó trước.",
  "home-news-min": () => "Khối News trang chủ phải còn ít nhất 3 bài. Bật \"Hiện ở trang chủ\" cho một bài khác trước.",
  "home-news-max": () => "Khối News trang chủ đã đủ 9 bài. Bỏ một bài khác ra trước.",
  "link-target": ({ message }) => (message.startsWith("menu: ") ? `Mục lớn ${GROUP.exec(message)?.[1]}: có link trỏ tới trang không còn.` : "Một link trong chữ trỏ tới trang không có."),
  "menu-shape": ({ message }) => {
    const [, group, item] = GROUP.exec(message) ?? [];
    return item ? `Mục lớn ${group}, mục con ${item}: cần tên cả hai tiếng và một link đúng.` : `Mục lớn ${group}: cần tên cả hai tiếng và một link đúng.`;
  },
  "contact-href": ({ message }) => (/(hotline|office)\.href/.test(message) ? "Số điện thoại chỉ có chữ số, có thể bắt đầu bằng dấu +." : "Link phải bắt đầu bằng https://."),
  "card-min": () => "Card công trình cần ít nhất 2 media.",
  "card-foreign": () => "Card đang dùng media không còn trong công trình. Gỡ nó ở tab Card, hoặc thêm lại vào công trình.",
  "marks-mismatch": () => "Dấu định dạng tiếng Việt và tiếng Anh không khớp.",
  "list-mismatch": () => "Danh sách tiếng Việt và tiếng Anh không khớp.",
};
const BY_TEXT: [RegExp, string][] = [
  [/seoTitle: missing VI text/, "Tiêu đề SEO chưa có chữ tiếng Việt."],
  [/seoTitle: missing EN text/, "Tiêu đề SEO chưa có chữ tiếng Anh."],
  [/^home-projects: need/, "Dải cần đúng 5 công trình."],
  [/^home-projects\[/, "Có công trình trong dải không còn trên site."],
  [/altVi and altEn must both/, "Mô tả ảnh cần đủ hai tiếng, hoặc để trống cả hai."],
  [/logo cần tên \(alt\)/, "Chưa có tên tiếng Việt."],
  [/logo cần tên EN/, "Chưa có tên tiếng Anh."],
  [/missing VI text/, "Chưa có chữ tiếng Việt."],
  [/missing EN text/, "Chưa có chữ tiếng Anh."],
  [/paragraph counts differ/, "Số đoạn tiếng Việt và tiếng Anh khác nhau."],
  [/missing alt(Vi|En)/, "Media thiếu mô tả (alt)."],
  [/card\.media must have at least one image/, "Card công trình cần ít nhất 2 media."],
  [/khác tỷ lệ khung thẻ/, "Các media chưa cùng khung card. Chọn lại một khung ở tab Card."],
  [/card\.media\[\d+\] is missing src, altVi or altEn/, "Media của card thiếu ảnh hoặc mô tả (alt)."],
  [/\.cover: src must be/, "Chưa chọn ảnh bìa."],
  [/id hoặc slug \S+ trùng đường dẫn/, "Link này trùng link của một trang danh sách. Đặt link khác."],
  [/missing slugVi/, "Chưa có link tiếng Việt."],
  [/missing slugEn/, "Chưa có link tiếng Anh."],
  [/missing link/, "Chưa có link."],
  [/slugVi must be/, "Link tiếng Việt phải là chữ thường không dấu, nối bằng gạch ngang."],
  [/slugEn must be/, "Link tiếng Anh phải là chữ thường không dấu, nối bằng gạch ngang."],
  [/published phải là/, "Chọn một ngày đăng có thật."],
  [/group phải là/, "Chưa chọn nhóm."],
  [/sector phải là/, "Chưa chọn mảng."],
  [/type phải là/, "Loại công trình không thuộc mảng này."],
  [/contact-quick \(CTA\) must be the last block/, "Khối liên hệ phải nằm cuối."],
  [/needs at least one block/, "Chưa có khối nào."],
  [/a card needs tagIds/, "Chưa chọn tag."],
  [/non-empty mediaItems list|media requires positive integer/, "Card chưa có media."],
  [/coverMediaId must name/, "Chưa chọn ảnh bìa."],
  [/ratio must match the card/, "Các media chưa cùng khung card. Bấm lại một khung để đưa mọi media về khung đó."],
  [/requires altVi and altEn/, "Media thiếu mô tả (alt)."],
  [/mark/i, "Dấu định dạng trong chữ chưa đúng."],
];
const SLOT = /^(?:home|residential|commercial|about)(?:\.|: )([a-z0-9-]+\.[a-z0-9-]+): /;
// Shared records (cms-editor R7) and standard pages (R6): the slot, the group of the menu, the channel or the button.
const siteField = (message: string) => {
  const slot = SLOT.exec(message);
  if (slot) return `${slot[1]}${/missing (EN|altEn)/.test(message) ? ".en" : ""}`;
  if (/altVi and altEn must both|logo cần tên EN/.test(message)) return "en";
  if (/logo cần tên \(alt\)/.test(message)) return "vi";
  if (/: card(?:\.|:| công trình)/.test(message)) return "card";
  const [, card] = /^home-projects\[(\d+)\]/.exec(message) ?? [];
  if (card) return `ids.${card}`;
  const [, group] = /^menu: nhóm (\d+)/.exec(message) ?? [];
  if (group) return `groups.${Number(group) - 1}`;
  const [, channel, cta] = /^contact: (?:(\w+)\.|cta (\S+) )/.exec(message) ?? [];
  return channel ? `channels.${channel}` : cta ? `cta.${cta}` : null;
};
const FIELDS = /(?:\.|: |missing )(title|description|cover|slugVi|slugEn|published|group|sector|type|seoTitle|homeNews)\b/;
// Fields of a card that are no single text: the part of the panel to go to.
const CARD_FIELDS: [RegExp, string][] = [[/main product/, "productIds"], [/tagIds/, "tagIds"], [/ratio must match the card| missing \S+ ratio$/, "frame"], [/mediaItems|coverMediaId|share alt|media requires|requires altVi|used by card/, "mediaItems"]];

// Chip of an empty field: language from the message, place from the field path (top-level field, or block, item and field).
const PLACES: Record<string, string> = { title: "Tên", description: "Mô tả", seoTitle: "Tiêu đề SEO" };
const BLOCK_FIELDS: Record<string, string> = { text: "chữ", title: "tiêu đề", caption: "chú thích", label: "nhãn", author: "tác giả", tagline: "dòng", hrefVi: "link", hrefEn: "link", image: "ảnh" };
/** The name of a text of a block, from its path in the block (blockTexts): "Chữ", "Mục 2, nhãn", "Dòng 1". */
export function textName(path: readonly string[]) {
  const [, item, name, line] = /^(?:items\.(\d+)\.)?(\w+)(?:\.(\d+))?/.exec(path.join(".")) as RegExpExecArray;
  const words = `${item ? `mục ${Number(item) + 1}, ` : ""}${BLOCK_FIELDS[name] ?? name}${line ? ` ${Number(line) + 1}` : ""}`;
  return words[0].toUpperCase() + words.slice(1);
}
function chipOf(message: string) {
  const slot = SLOT.exec(message);
  const side = slot && /missing (?:alt)?(vi|en)\b/i.exec(message);
  if (side) return `${side[1].toUpperCase()}: ${slotName(slot[1])}`;
  const slug = /missing slug(Vi|En)\b/.exec(message);
  if (slug) return `${slug[1].toUpperCase()}: Link`;
  const alt = /missing alt(Vi|En)\b/.exec(message);
  if (alt) {
    const lang = alt[1].toUpperCase();
    if (/\.cover: missing alt/.test(message)) return `${lang}: Ảnh bìa, alt`;
    const [, block, item, line] = /blocks\[(\d+)\](?:\.items\[(\d+)\])?\.[a-zA-Z]+(?:\[(\d+)\])?: missing alt/.exec(message) ?? [];
    if (block === undefined) return `${lang}: Alt ảnh`;
    const place = [`Khối ${Number(block) + 1}`, item !== undefined && `mục ${Number(item) + 1}`].filter(Boolean).join(" ");
    return `${lang}: ${place}, alt ảnh${line !== undefined ? ` ${Number(line) + 1}` : ""}`;
  }
  const found = /(?:^|\.|: )(?:blocks\[(\d+)\]\.)?(?:items\[(\d+)\]\.)?([a-zA-Z]+)(?:\[(\d+)\])?: missing (?:(VI|EN) text|link)/.exec(message);
  const [, block, item, name, line] = found ?? [];
  const lang = found?.[5] ?? /(Vi|En)$/.exec(name ?? "")?.[1].toUpperCase();
  if (!lang) return null;
  if (block === undefined) return `${lang}: ${PLACES[name] ?? name}`;
  const place = [`Khối ${Number(block) + 1}`, item !== undefined && `mục ${Number(item) + 1}`].filter(Boolean).join(" ");
  return `${lang}: ${place}, ${BLOCK_FIELDS[name] ?? name}${line !== undefined ? ` ${Number(line) + 1}` : ""}`;
}

/** The input of a text of a block, from the message of its error: "blocks.0.items.1.title.en". Null for an alt or a photo, which has none. */
export const blockInput = (message: string) => {
  const [, path, lang] = /\.(blocks\[\d+\][\w.[\]]*): missing (VI|EN) text/.exec(message) ?? [];
  return path ? path.replace(/\[(\d+)\]/g, ".$1") + (lang === "EN" ? ".en" : "") : null;
};

export function explain(error: RecordError): { text: string; block: number | null; field: string | null; chip: string | null } {
  const message = String(error?.message ?? "");
  const block = /blocks\[(\d+)\]/.exec(message);
  const field = block ? null : siteField(message) ?? FIELDS.exec(message)?.[1] ?? CARD_FIELDS.find(([pattern]) => pattern.test(message))?.[1] ?? null;
  // An error without a code finds no entry and falls through to its text.
  const cta = /^contact: cta (\S+) (points to)?/.exec(message);
  const text = BY_CODE[error?.code as string]?.(error) ?? (cta && `${CTA_NAMES[cta[1]]}: ${cta[2] ? "kênh chưa có link nên nút sẽ hiện mờ." : "cần chữ cả hai tiếng."}`) ?? BY_TEXT.find(([pattern]) => pattern.test(message))?.[1] ?? `Chưa hợp lệ: ${message}`;
  return { text, block: block ? Number(block[1]) : null, field, chip: chipOf(message) };
}

// Why the layout cannot hold the media list (relayout error code or "stale"), for the Save block and the Media tab.
export const fitMessage = (code: string) => (code === "video-slot"
  ? "Video chỉ đặt được ở khung một media rộng hết trang. Đổi thứ tự hoặc layout để video vào khung đó."
  : "Số media chưa khớp layout. Chọn lại layout trong Thuộc tính.");

/** Advice on the line breaks of a text (cms-editor R5), which saves as it is. The end of a paragraph and the lines of a list are not such breaks. */
export const breakNotes = (text: string) => [...new Set(paragraphs(text).filter((part) => !listOf(part)).flatMap(typoWarnings).map(({ code, line }) => (code === "lone-word"
  ? `Chữ “${plainText(line)}” đứng một mình sau chỗ xuống dòng. Nên xuống dòng sớm hơn.`
  : `Dòng “${plainText(line)}” kết bằng dấu câu ngay trước chỗ xuống dòng. Nên bỏ dấu đó.`)))];
