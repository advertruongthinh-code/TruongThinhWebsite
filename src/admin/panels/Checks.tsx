import { flushSync } from "react-dom";
import { panelHost } from "../app/panel-hosts.ts";
import { selectBlock, state } from "../state.js";
import { Icon } from "../ui/Icon.tsx";
import { Help } from "../ui/Tooltip.tsx";
import { inputOf, nounOf, setView, useView, type Problem } from "./props/page.ts";

type Reveal = (id: string) => void;
function jump(problem: Problem, reveal: Reveal) {
  if (problem.block !== null) {
    reveal("props");
    return selectBlock(problem.block);
  }
  // The input has to be there to take the focus.
  if (state.open?.type === "page-copy") flushSync(() => selectBlock(problem.field?.replace(/\.en$/, "") ?? null));
  flushSync(() => setView({ tab: problem.field === "card" ? "card" : "info" }));
  reveal("props");
  panelHost("props").querySelector<HTMLElement>(`[data-field="${CSS.escape(inputOf(problem) ?? "")}"] :is(input, select, textarea, button)`)?.focus();
}
const lineOf = ({ block, text }: Problem) => (block !== null ? `Khối ${block + 1}: ` : "") + text;
const noneOf = (view: ReturnType<typeof useView>) => (nounOf(view) ? `Đủ mục. ${nounOf(view)} sẵn sàng để đăng.` : "Loại này chưa có kiểm tra còn thiếu.");

// Kiểm tra hiển thị panel (cms-editor R4): what the open page misses. An empty VI or EN field is one chip that names it, any other problem
// one line. reveal(id) opens a panel.
export function Checks({ reveal }: { reveal: Reveal }) {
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
          {chips.map((problem, index) => <button key={index} type="button" className={`chip chip--${problem.chip!.slice(0, 2).toLowerCase()}`} data-tip={problem.text} onClick={() => jump(problem, reveal)}>{problem.chip}</button>)}
          <Help about="các trường còn trống">Bấm một mục để tới đúng ô đó. Tím là thiếu tiếng Anh, vàng là thiếu tiếng Việt.</Help>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="problems">
          {rows.map((problem, index) => (
            <li key={index}>
              <button type="button" className="problem" onClick={() => jump(problem, reveal)}>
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
