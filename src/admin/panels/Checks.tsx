import { flushSync } from "react-dom";
import { panelHost } from "../app/panel-hosts.ts";
import { selectBlock } from "../state.js";
import { Icon } from "../ui/Icon.tsx";
import { Help } from "../ui/Tooltip.tsx";
import { inputOf, isPage, setView, useView, type Problem } from "./props/page.ts";

// Kiểm tra hiển thị panel (cms-editor R4): what the open page misses. An empty VI or EN field is one chip that names it, any other problem
// one line. reveal(id) opens a panel.
export function Checks({ reveal }: { reveal: (id: string) => void }) {
  const view = useView();
  if (!view.record) return null;
  if (!isPage(view)) return <p className="note">Loại này chưa có kiểm tra còn thiếu.</p>;
  if (!view.problems.length) return <p className="note">Đủ mục. Bài sẵn sàng để đăng.</p>;
  const jump = (problem: Problem) => {
    if (problem.block !== null) return selectBlock(problem.block);
    flushSync(() => setView({ tab: "info" })); // the input has to be there to take the focus
    reveal("props");
    panelHost("props").querySelector<HTMLElement>(`[data-field="${CSS.escape(inputOf(problem) ?? "")}"] :is(input, select, textarea)`)?.focus();
  };
  const chips = view.problems.filter(({ chip }) => chip);
  const rows = view.problems.filter(({ chip }) => !chip);
  return (
    <>
      {chips.length > 0 && (
        <div className="chips" role="group" aria-label="Trường còn trống">
          <span className="chips__label">Còn trống:</span>
          {chips.map((problem, index) => <button key={index} type="button" className={`chip chip--${problem.chip!.slice(0, 2).toLowerCase()}`} data-tip={problem.text} onClick={() => jump(problem)}>{problem.chip}</button>)}
          <Help about="các trường còn trống">Bấm một mục để tới đúng ô đó. Tím là thiếu tiếng Anh, vàng là thiếu tiếng Việt.</Help>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="problems">
          {rows.map((problem, index) => (
            <li key={index}>
              <button type="button" className="problem" onClick={() => jump(problem)}>
                <Icon name="triangle-alert" />
                <span>{problem.level === "shape" && <b>Lỗi: </b>}{problem.block !== null && `Khối ${problem.block + 1}: `}{problem.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
