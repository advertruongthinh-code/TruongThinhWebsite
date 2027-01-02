import type { ChangeEvent, MouseEvent } from "react";
import { setCardMedia } from "../../cms/card-model.ts";
import type { CardData, PageCopyData } from "../../cms/contract.ts";
import { listedAt, photoAt } from "../../cms/page-model.ts";
import { pageProps } from "../app/panel-hosts.ts";
import { useApp } from "../app/store.ts";
import { isPage, session, setQuote, takesQuote, useView } from "../panels/props/page.ts";
import { TextTools } from "../panels/props/TextTools.tsx";
import { useTyping } from "../panels/props/words.ts";
import { select } from "../state.js";
import { Button } from "../ui/Button.tsx";
import { closePhoto, dropPicked, ratiosOf, usePhoto, usePicked } from "./photo.ts";
import { boldOnPage, showPhoto } from "./preview.ts";
import { canvasNow } from "./store.ts";

// The group of the bar that is there only while a text is typed, or a photo, a video or the quote of the page is picked (cms-viewports R7). `apart`: the viewport of a
// panel of its own; a photo has its buttons over the viewport it was pressed in.
export function ContextGroup({ of, apart }: { of: string; apart?: string }) {
  const inHand = useApp().page === of;
  const view = useView();
  const last = usePicked();
  const typing = useTyping();
  const { apart: others } = canvasNow();
  const picked = last && (apart ? last.view === apart : !others.includes(last.view)) ? last : null;
  const cropping = usePhoto() !== null;
  if (typing?.at === of && (apart ? typing.view === apart : !others.includes(typing.view)) && typing.kind !== "plain") return <><hr /><TextTools key={typing.name} kind={typing.kind} box={typing.box} heavy={boldOnPage(typing.name)} /></>;
  if (!inHand || !view.record || !view.data || view.place?.block === undefined) return null;
  const { record, data, media, mediaById } = view;
  if (isPage(view) && data.blocks?.[Number(view.place.block)]?.type === "quote" && takesQuote(view)) {
    const off = ({ currentTarget }: ChangeEvent) => {
      select(null); // its number is another block's now
      setQuote(false);
      toPlane(currentTarget);
    };
    return <><hr /><label className="switch"><input type="checkbox" checked onChange={off} />Có trích dẫn</label></>;
  }
  const ref = picked && photoAt(data, picked.block, picked.nth);
  if (!ref) return null;
  const held = mediaById.get(ref.mediaId);
  const slot = typeof picked.block === "string" ? picked.block : null;
  const at = listedAt({ data, media }, picked.block, picked.nth);
  const change = () => {
    closePhoto();
    pageProps!.swap(picked);
  };
  const remove = ({ currentTarget }: MouseEvent) => {
    dropPicked();
    if (slot === "mediaItems") session.mutate((draft) => {
      const card = draft.data as unknown as CardData;
      setCardMedia(card, card.mediaItems!.toSpliced(picked.nth, 1));
    });
    else if (slot) session.mutate((draft) => { (draft.data as unknown as PageCopyData).slots[slot] = {}; });
    else session.setMedia(media!.toSpliced(at, 1));
    if (session.fit()) pageProps!.show("asset"); // it says what the layout misses
    toPlane(currentTarget);
  };
  return (
    <>
      <hr />
      {held && held.kind !== "video" && ratiosOf(record, data, picked.block, picked.nth)?.length && <Button kind="ghost" size="s" icon="crop" iconOnly label="Cắt ảnh" aria-pressed={cropping} onClick={() => (cropping ? closePhoto() : showPhoto(picked))} />}
      <Button kind="ghost" size="s" icon="replace" iconOnly label="Đổi media" disabled={!slot && at < 0} onClick={change} />
      <Button kind="ghost" size="s" icon="x" iconOnly label="Gỡ khỏi khung" disabled={!slot && at < 0} onClick={remove} />
    </>
  );
}
// The button that had the focus is gone: what is under its bar has it next.
const toPlane = (button: Element) => button.closest(".canvas-bar")!.parentElement!.querySelector<HTMLElement>(".canvas, .viewport-stage")!.focus({ preventScroll: true });
