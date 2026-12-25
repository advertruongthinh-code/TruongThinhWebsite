// The price button of a sample page (advertising-inquiry R5). Zalo opens an empty chat, so the button copies which sample is meant,
// and the line under it names the sample for whoever cannot paste.
const COPY = {
  vi: { sample: (title, photo) => `Bấm nút để chép và dán vào Zalo: ${title}${photo}.`, photo: (index, total) => `, ảnh ${index}/${total}`, ask: (title, photo, url) => `Tôi muốn hỏi giá mẫu “${title}”${photo}: ${url}` },
  en: { sample: (title, photo) => `The button copies this to paste into Zalo: ${title}${photo}.`, photo: (index, total) => `, photo ${index}/${total}`, ask: (title, photo, url) => `I would like a price for “${title}”${photo}: ${url}` },
};
// The link opens the card on its cover, so the number is what points at the photo in view.
const photoOf = ({ index, total }, copy) => (total > 1 ? copy.photo(index, total) : "");

export const sampleLine = (sample) => COPY[sample.locale].sample(sample.title, photoOf(sample, COPY[sample.locale]));
export const askText = (sample) => COPY[sample.locale].ask(sample.title, photoOf(sample, COPY[sample.locale]), sample.url);

// sampleOf() -> { locale, title, url, index, total } of the media in view. Returns the function that writes the line for it.
export function bindAskPrice({ link, line, sampleOf, signal }) {
  // The link opens Zalo by itself; a browser that refuses the copy (in-app browsers) still opens it.
  link?.addEventListener("click", () => {
    navigator.clipboard?.writeText(askText(sampleOf())).catch(() => {});
  }, { signal });
  return () => { if (line) line.textContent = sampleLine(sampleOf()); };
}
