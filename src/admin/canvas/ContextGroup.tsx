import { listedAt, photoAt } from "../../cms/page-model.ts";
import { allowedRatios } from "../../cms/ratios.ts";
import { pageProps } from "../app/panel-hosts.ts";
import { useApp } from "../app/store.ts";
import { isPage, session, setQuote, takesQuote, useView } from "../panels/props/page.ts";
import { selectBlock } from "../state.js";
import { Button } from "../ui/Button.tsx";
import { closePhoto, dropPicked, usePhoto, usePicked } from "./photo.ts";
import { showPhoto } from "./preview.ts";
import { canvasNow } from "./store.ts";

// The group of the bar that is there only while a photo, a video or the quote of the page is picked (cms-viewports R7). `apart`: the viewport of a
// panel of its own; a photo has its buttons over the viewport it was pressed in.
export function ContextGroup({ of, apart }: { of: string; apart?: string }) {
  const inHand = useApp().at === of;
  const view = useView();
  const last = usePicked();
  const { apart: others } = canvasNow();
  const picked = last && (apart ? last.view === apart : !others.some(({ id }) => id === last.view)) ? last : null;
  const cropping = usePhoto() !== null;
  if (!inHand || !isPage(view) || view.block === null) return null;
  const { record, data, media, mediaById } = view;
  const block = data.blocks?.[Number(view.block)];
  if (block?.type === "quote" && takesQuote(view)) {
    const off = () => {
      selectBlock(null); // its number is another block's now
      setQuote(false);
      toCanvas();
    };
    return <><hr /><label className="switch"><input type="checkbox" checked onChange={off} />Có trích dẫn</label></>;
  }
  const ref = picked && photoAt(data, picked.block, picked.nth);
  if (!ref) return null;
  const held = mediaById.get(ref.mediaId);
  const at = listedAt(view, picked.block, picked.nth);
  const change = () => {
    closePhoto();
    pageProps!.swap(picked);
  };
  const remove = () => {
    dropPicked();
    session.setMedia(media.toSpliced(at, 1));
    if (session.fit()) pageProps!.show("media"); // it says what the layout misses
    toCanvas();
  };
  return (
    <>
      <hr />
      {held && held.kind !== "video" && allowedRatios(record.type, block, picked.nth) && <Button kind="ghost" size="s" icon="crop" iconOnly label="Cắt ảnh" aria-pressed={cropping} onClick={() => (cropping ? closePhoto() : showPhoto(picked))} />}
      <Button kind="ghost" size="s" icon="replace" iconOnly label="Đổi media" disabled={at < 0} onClick={change} />
      <Button kind="ghost" size="s" icon="x" iconOnly label="Gỡ khỏi khung" disabled={at < 0} onClick={remove} />
    </>
  );
}
// The button that had the focus is gone.
const toCanvas = () => document.querySelector<HTMLElement>(".canvas")?.focus({ preventScroll: true });
