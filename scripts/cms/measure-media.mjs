#!/usr/bin/env node
// How near the photos of the CMS library are to a few sentences, to set the threshold of its search by meaning (cms-editor-media R9). It
// prints the keys of the index and no names: the log of a run is public.
import { embedRest, queryText } from "../../src/search/embed-input.mjs";
import { unit } from "../../src/search/index-format.mjs";
import { decodeMedia, MEDIA_INDEX } from "../../src/search/media-index.mjs";
import { cosine } from "../../src/search/score.mjs";

const SENTENCES = [
  "tiệm bánh bảng hiệu vàng", "quán cà phê", "biển hiệu phòng khám", "chữ nổi inox", "hộp đèn", "xe đẩy bán hàng", "standee", "gian hàng hội chợ", "kỷ niệm chương", "menu quán ăn",
  "phòng khách gỗ sồi", "phòng ngủ", "bếp chữ L màu trắng", "tủ quần áo", "kệ tivi", "phòng tắm", "cầu thang", "quầy lễ tân khách sạn", "văn phòng làm việc", "cửa hàng thời trang",
  "người đang lắp đặt", "bản vẽ kỹ thuật", "cây xanh trong nhà", "ánh sáng ban đêm", "tone màu tối", "tiem banh", "phong ngu", "wooden kitchen", "neon sign",
  "con mèo", "xe máy", "bãi biển", "xqzw vbnk", // nothing of these is there
];
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, CMS_MEDIA_ORIGIN: origin } = process.env;
const response = await fetch(`${origin}/${MEDIA_INDEX}`);
if (!response.ok) throw new Error(`index: HTTP ${response.status}`);
const items = decodeMedia(await response.arrayBuffer());
const vectors = await embedRest({ token, account }, SENTENCES.map(queryText));
SENTENCES.forEach((sentence, i) => {
  const query = unit(vectors[i]);
  const best = items.map(({ key, q, s }) => [cosine(query, q, s), key]).sort(([a], [b]) => b - a).slice(0, 40);
  console.log(`${sentence}\n  ${best.map(([score, key]) => `${key}:${score.toFixed(3)}`).join(" ")}`);
});
