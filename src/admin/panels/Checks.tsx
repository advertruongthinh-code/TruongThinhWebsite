import { placeOf, type Place } from "../../cms/place.ts";
import { Icon } from "../ui/Icon.tsx";
import { Help } from "../ui/Tooltip.tsx";
import { inputOf, nounOf, useView, type Problem, type View } from "./props/page.ts";

export function placeIn({ record }: View, problem: Problem): Place {
  const field = inputOf(problem);
  return { ...(field && placeOf(record!.type, field)), ...(problem.block !== null && { block: problem.block }) };
}
export const lineOf = ({ block, text }: Problem) => (block !== null ? `Khối ${block + 1}: ` : "") + text;
const noneOf = (view: ReturnType<typeof useView>) => (nounOf(view) ? `Đủ mục. ${nounOf(view)} sẵn sàng để đăng.` : "Loại này chưa có kiểm tra còn thiếu.");

// Kiểm tra hiển thị panel (cms-editor R4): what the open page misses. An empty VI or EN field is one chip that names it, any other problem
// one line. `go` takes the user to the input of a place.
export function Checks({ go }: { go: (place: Place) => void }) {
  const view = useView();
  if (!view.record) return null;
  if (!nounOf(view) || !view.problems.length) return <p className="note">{noneOf(view)}</p>;
  const chips = view.problems.filter(({ chip }) => chip);
  const rows = view.problems.filter(({ chip }) => !chip);
  return (
    <>
      {chips.length > 0 && (
        <div className="chips" role="group" aria-label="Trường còn trống">
          <span className="chips__label">Còn trống:</span>
          {chips.map((problem, index) => <button key={index} type="button" className={`chip chip--${problem.chip!.slice(0, 2).toLowerCase()}`} data-tip={problem.text} onClick={() => go(placeIn(view, problem))}>{problem.chip}</button>)}
          <Help about="các trường còn trống">Bấm một mục để tới đúng ô đó. Tím là thiếu tiếng Anh, vàng là thiếu tiếng Việt.</Help>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="problems">
          {rows.map((problem, index) => (
            <li key={index}>
              <button type="button" className="problem" onClick={() => go(placeIn(view, problem))}>
                <Icon name="triangle-alert" />
                <span>{problem.level === "shape" && <b>Lỗi: </b>}{lineOf(problem)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
