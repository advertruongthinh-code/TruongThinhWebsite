import { flushSync } from "react-dom";
import { panelHost } from "../app/panel-hosts.ts";
import type { Peek } from "../dock/EdgePeek.tsx";
import { selectBlock } from "../state.js";
import { Icon } from "../ui/Icon.tsx";
import { Help } from "../ui/Tooltip.tsx";
import { inputOf, isPage, setView, useView, type Problem } from "./props/page.ts";

type Reveal = (id: string) => void;
function jump(problem: Problem, reveal: Reveal) {
  if (problem.block !== null) return selectBlock(problem.block);
  flushSync(() => setView({ tab: "info" })); // the input has to be there to take the focus
  reveal("props");
  panelHost("props").querySelector<HTMLElement>(`[data-field="${CSS.escape(inputOf(problem) ?? "")}"] :is(input, select, textarea)`)?.focus();
}
const lineOf = ({ block, text }: Problem) => (block !== null ? `Khối ${block + 1}: ` : "") + text;
const noneOf = (view: ReturnType<typeof useView>) => (isPage(view) ? "Đủ mục. Bài sẵn sàng để đăng." : "Loại này chưa có kiểm tra còn thiếu.");

/** The same list for the card of its strip icon (cms-layout R5): the empty fields, then the other problems. */
export function useCheckRows(reveal: Reveal): Peek {
  const view = useView();
  const problems = isPage(view) ? view.problems.toSorted((a, b) => Number(!a.chip) - Number(!b.chip)) : [];
  return {
    rows: problems.map((problem) => ({ text: problem.chip ? `Còn trống ${problem.chip}` : (problem.level === "shape" ? "Lỗi: " : "") + lineOf(problem), run: () => jump(problem, reveal) })),
    empty: view.record ? noneOf(view) : "Chưa mở bài nào.",
  };
}

// Kiểm tra hiển thị panel (cms-editor R4): what the open page misses. An empty VI or EN field is one chip that names it, any other problem
// one line. reveal(id) opens a panel.
export function Checks({ reveal }: { reveal: Reveal }) {
  const view = useView();
  if (!view.record) return null;
  if (!isPage(view) || !view.problems.length) return <p className="note">{noneOf(view)}</p>;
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
