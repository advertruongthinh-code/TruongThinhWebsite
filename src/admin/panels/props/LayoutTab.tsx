import { LAYOUTS, expandLayout } from "../../../cms/layouts.ts";
import { kindOf, layoutChoices, layoutSketch, relayout } from "../../../cms/page-model.ts";
import { Help } from "../../ui/Tooltip.tsx";
import { session, type Page } from "./page.ts";

// "4–6": the fewest and the most frames of a layout over every media count it takes, those of its sliders or all the others.
function rangeOf(id: string, slider: boolean) {
  const { min, max } = LAYOUTS[id];
  const counts = Array.from({ length: max - min + 1 }, (_, more) => layoutSketch(id, min + more, false)
    .reduce((sum, { type, frames }) => sum + ((type === "media-carousel") === slider ? frames : 0), 0));
  return [...new Set([Math.min(...counts), Math.max(...counts)])].join("–");
}
const nameOf = (id: string) => `${LAYOUTS[id].min} tới ${LAYOUTS[id].max} media${/-[ab]$/.test(id) ? `, kiểu ${id.at(-1)!.toUpperCase()}` : ""}`;

const setQuote = (on: boolean) => session.mutate((draft) => {
  const blocks = (draft.data.blocks ?? []).filter(({ type }) => type !== "quote");
  const page = { ...draft.data, blocks: on ? [...blocks, { id: "quote-1", type: "quote", text: { vi: "", en: "" } }] : blocks };
  const result = relayout(kindOf(draft.record.type), page, draft.data.layout, draft.media!);
  if (!result.error) draft.data.blocks = result.blocks;
});

// Layout tab (cms-editor R4, owner 2026-12-14): one row per layout, its page in small at the left, what it takes at the right.
export function LayoutTab({ page: { record, data, media } }: { page: Page }) {
  const withQuote = Boolean(data.blocks?.some(({ type }) => type === "quote"));
  const quotable = LAYOUTS[data.layout]?.chain.some(({ optional }) => optional) && !expandLayout(data.layout, media.length).error;
  return (
    <>
      <p className="props__line">{`Bài có ${media.length} media`}
        <Help about="các dòng layout">Mỗi dòng là một layout. Hình bên trái là bố cục từ trên xuống: ô xanh là ảnh, ô vàng là slider, vạch xám là chữ. Số cạnh mỗi loại là số media layout nhận, ít nhất tới nhiều nhất.</Help>
      </p>
      {data.layout === "legacy" && <button type="button" className="layout is-current" disabled><strong>Bố cục riêng (trang có trước CMS)</strong></button>}
      {layoutChoices(kindOf(record.type), media.length).map(({ id, open, note }) => {
        const current = id === data.layout;
        const slides = rangeOf(id, true);
        return (
          <button key={id} type="button" className={current ? "layout is-current" : "layout"} disabled={!open} aria-pressed={current} onClick={() => session.setMedia(media, id)}>
            <span className="layout__thumb" aria-hidden="true">
              {layoutSketch(id, media.length, withQuote).map(({ type, extra }, index) => <i key={index} className={`sk sk--${extra ?? type}`}>{type === "quote" && "“"}</i>)}
            </span>
            <span className="layout__facts">
              <strong>{nameOf(id)}</strong>
              <span className="layout__key">{`${rangeOf(id, false)} ảnh`}</span>
              {slides !== "0" && <span className="layout__key layout__key--slider">{`${slides} ảnh slider`}</span>}
              {note && <small className={media.length > LAYOUTS[id].max ? "is-over" : undefined}>{note}</small>}
            </span>
          </button>
        );
      })}
      {quotable && <label className="switch"><input type="checkbox" checked={withQuote} onChange={(event) => setQuote(event.target.checked)} />Có trích dẫn</label>}
    </>
  );
}
