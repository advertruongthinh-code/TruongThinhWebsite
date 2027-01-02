import { addProjectMedia, projectFrame, setProjectCrop, setProjectFrame } from "../../../cms/card-model.ts";
import type { Media, ProjectData } from "../../../cms/contract.ts";
import type { MediaRef } from "../../../cms/media-ref.ts";
import { ratioLabel } from "../../../cms/ratios.ts";
import { openCardPhoto } from "../../canvas/photo.ts";
import { Frames, Part, PhotoActions } from "./CardProps.tsx";
import { nameOfImage, onPage, Row, Tiles } from "./media-parts.tsx";
import { session, type Page } from "./page.ts";

type Card = NonNullable<ProjectData["card"]>;
const change = (fn: (card?: Card) => Card) => session.mutate(({ data }: { data: ProjectData }) => { data.card = fn(data.card); });

// Card tab of a project (cms-editor-media R7): its card on the project lists, made of media of its own page. Their alts are the page's.
export function CardTab({ page: { data, media, mediaById, problems } }: { page: Page }) {
  const { card } = data as ProjectData;
  const items = card?.media ?? [];
  const here = onPage({ data, media });
  const setList = (list: MediaRef[]) => change((draft) => ({ ...draft, media: list }));
  const used = new Set(items.map(({ mediaId }) => mediaId));
  const choices = [...here].map((id) => mediaById.get(id)).filter((record): record is Media => record !== undefined && !used.has(record.id));
  const frame = projectFrame(card);
  return (
    <>
      <Part title="Khung card" name="frame" help="Mọi media của card dùng chung một khung. Đổi khung thì mọi media về vùng cắt lớn nhất ở giữa.">
        <Frames current={frame} onChoose={(ratio) => change((draft) => setProjectFrame(draft, ratio, here, mediaById))} />
        {items.some(({ legacySrc, mediaId }) => legacySrc && !here.has(mediaId)) && <p className="note">{`Card còn ảnh cắt sẵn cho khung ${frame ? ratioLabel(frame) : "cũ"}. Đổi khung thì các ảnh đó được gỡ khỏi card.`}</p>}
      </Part>
      <Part title={`Media của card · ${items.length}`} name="card" help="Media đầu tiên là ảnh bìa. Kéo để đổi thứ tự. Mô tả ảnh sửa ở công trình." error={problems.find(({ field }) => field === "card")?.text}>
        <ol className="media-list">{items.map((item, index) => {
          const media = here.has(item.mediaId) ? mediaById.get(item.mediaId) : undefined; // a card holds media of its page only
          return <Row key={item.mediaId ?? item.src} name={nameOfImage(item, mediaById)} image={item} index={index} list={items} setList={setList} from="card">
            <div className="media-row__more">
              <PhotoActions cover={index === 0} onCover={() => setList([item, ...items.filter((other) => other !== item)])}
                onCrop={media && frame && (() => openCardPhoto(item, media, frame, (crop) => change((draft) => setProjectCrop(draft!, index, crop))))} />
            </div>
          </Row>;
        })}</ol>
      </Part>
      <Part title="Thêm từ media của công trình" name="card-media">
        {choices.length ? <Tiles records={choices} onPick={(record) => change((draft) => addProjectMedia(draft, record))} /> : <p className="note">Mọi ảnh của công trình đã có trong card.</p>}
      </Part>
    </>
  );
}
