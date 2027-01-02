import { useEffect, useId, useReducer, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { MarksKind } from "../../../cms/inline-marks.ts";
import { isIndented, isTied, linkOf, listAt, looksOf, setLink, toggleIndent, toggleList, toggleLook, toggleTied, type Look, type Selected } from "../../../cms/mark-tools.ts";
import { breakNotes } from "../../../cms/errors-vi.ts";
import { boldOnPage } from "../../canvas/preview.ts";
import { toast } from "../../app/store.ts";
import { Button } from "../../ui/Button.tsx";
import type { IconName } from "../../ui/icons.ts";
import { place } from "../../ui/place.ts";
import { LinkField, useLinks } from "./SiteProps.tsx";
import { holdTyping, KIND_NAMES, lookKey, marksOf, read, useTyping, write, type Box } from "./words.ts";

const LOOKS: [Look, string, IconName, string?][] = [["b", "Đậm", "bold", "Ctrl+B"], ["i", "Nghiêng", "italic", "Ctrl+I"], ["u", "Gạch chân", "underline", "Ctrl+U"], ["sup", "Chỉ số trên", "superscript"]];
const LISTS: ["ul" | "ol", string, IconName][] = [["ul", "Danh sách chấm", "list"], ["ol", "Danh sách số", "list-ordered"]];

/** The buttons of a text (cms-editor R5): those that its kind takes. `box`: where they work now; without one they wait for a press in a text. `about`: the name of that text. */
export function TextTools({ kind, box, about, heavy = false }: { kind: MarksKind | null; box: Box | null; about?: string | null; heavy?: boolean }) {
  const [, look] = useReducer((turn: number) => turn + 1, 0);
  const [linking, setLinking] = useState<Selected | null>(null);
  const link = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!box) return;
    const gone = new AbortController();
    for (const name of ["selectionchange", "input"]) box.ownerDocument.addEventListener(name, look, { signal: gone.signal });
    return () => gone.abort();
  }, [box]);
  const marks = marksOf(kind);
  const now = box && read(box);
  const on = now ? looksOf(now) : [];
  const press = (next: (now: Selected) => Selected | null) => ({
    "aria-disabled": !box || undefined,
    onClick({ currentTarget }: { currentTarget: HTMLElement }) {
      const done = box && next(read(box));
      if (!done) return void (box && toast("Nút này chưa dùng được ở chỗ đang chọn. Chọn chữ khác, hoặc đóng dấu đang mở."));
      const byKey = currentTarget.ownerDocument.activeElement === currentTarget;
      write(box, done);
      if (byKey) currentTarget.focus(); // the next button is an arrow away
    },
  });
  const rows = marks.includes("rows");
  const list = now && listAt(now, rows);
  const tool = { kind: "ghost", size: "s", iconOnly: true } as const;
  return (
    <div className="text-tools" role="toolbar" aria-label="Công cụ chữ" aria-description={about ? `Cho ô ${about}` : undefined} {...{ focusgroup: "toolbar wrap" }} onMouseDown={(event) => (event.target as Element).closest(".text-tools__link") || event.preventDefault()}>
      {LOOKS.filter(([mark]) => marks.includes(mark) && !(mark === "b" && heavy)).map(([mark, label, icon, keys]) => (
        <Button key={mark} {...tool} icon={icon} label={label} keys={keys} aria-pressed={on.includes(mark)} {...press((words) => toggleLook(words, mark))} />
      ))}
      {marks.includes("a") && <Button ref={link} {...tool} icon="link" label="Link" aria-haspopup="dialog" aria-expanded={linking !== null} aria-disabled={!box || undefined} onClick={() => box && setLinking(read(box))} />}
      {(rows || marks.includes("list")) && LISTS.map(([tag, label, icon]) => <Button key={tag} {...tool} icon={icon} label={label} aria-pressed={list === tag} {...press((words) => toggleList(words, tag, rows))} />)}
      {rows && <Button {...tool} icon="indent" label="Thụt đầu dòng" aria-pressed={now !== null && isIndented(now)} {...press(toggleIndent)} {...(list && { "aria-disabled": true })} />}
      <Button {...tool} icon="space" label="Không tách dòng" aria-pressed={now !== null && isTied(now)} {...press(toggleTied)} />
      {linking && <LinkBox at={link.current!} words={linking} onLink={(target) => { const next = setLink(linking, target); if (next) write(box!, next); }} onClose={() => setLinking(null)} />}
    </div>
  );
}

function LinkBox({ at, words, onLink, onClose }: { at: HTMLElement; words: Selected; onLink: (link: string) => void; onClose: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  const title = useId();
  const old = linkOf(words);
  const [link, setLinkTo] = useState(old);
  const choices = useLinks();
  useEffect(() => {
    holdTyping(true);
    const box = node.current!;
    box.showPopover();
    place(box, at.getBoundingClientRect(), "below");
    box.querySelector("select")!.focus();
    return () => holdTyping(false);
  }, []);
  const go = (target: string) => {
    onLink(target); // first: the words on a page end when the focus is nowhere
    node.current!.hidePopover();
  };
  return (
    <div ref={node} className="text-tools__link" {...{ focusgroup: "none" }} popover="auto" role="dialog" aria-labelledby={title} onToggle={({ newState }) => newState === "closed" && onClose()}>
      <h3 id={title}>Link của chữ đang chọn</h3>
      <LinkField link={link} choices={choices} onInput={setLinkTo} />
      <div className="dialog__actions">
        {old && <Button label="Bỏ link" onClick={() => go("")} />}
        <Button kind="primary" label="Gắn link" disabled={!link || link === "https://"} onClick={() => go(link)} />
      </div>
    </div>
  );
}

/** The inputs of one text, VI and EN, under their kind and their buttons, which work on the one that was used last; while the text is being
    typed on a page, on that. */
export function TextPair({ kind, name, children }: { kind: MarksKind | null; name: string; children: ReactNode }) {
  const [input, setInput] = useState<Box | null>(null);
  const typing = useTyping();
  const onPage = typing?.name === name ? typing.box : null;
  const used = input?.isConnected ? input as HTMLInputElement : null;
  const pair = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState<string[]>([]);
  // A card's description is lines on purpose: a break in it says nothing about the one before.
  const check = () => setNotes(kind === "card" ? [] : [...pair.current?.querySelectorAll<HTMLInputElement>(".field > :is(textarea, input)") ?? []].flatMap(({ value }) => breakNotes(value)));
  useEffect(() => { if (!onPage) check(); }, [onPage]); // also when typing on the page ends
  const inField = ({ target }: { target: EventTarget }) => (target as Element).matches(".field :is(textarea, input[type=text])") && !(target as Element).closest(".text-tools");
  const onKeyDown = (event: KeyboardEvent) => {
    if (inField(event) && event.altKey && event.key === "F10") { // the way from EN, as Shift+Tab goes by VI, which the buttons would take over
      event.preventDefault();
      return pair.current!.querySelector<HTMLElement>(".text-tools button")!.focus();
    }
    if (!inField(event) || !lookKey(event.nativeEvent, event.target as HTMLElement, kind)) return;
    event.preventDefault();
    event.stopPropagation(); // Ctrl+B is a key of the layout everywhere else
  };
  return (
    <div ref={pair} onFocus={(event) => inField(event) && setInput(event.target as HTMLElement)} onBlur={(event) => inField(event) && check()} onKeyDown={onKeyDown}>
      <div className="text-kind"><span>{KIND_NAMES[kind ?? "hero"]}</span><TextTools kind={kind} box={onPage ?? used} about={onPage ? null : used?.labels![0]?.textContent} heavy={boldOnPage(name)} /></div>
      {children}
      <div role="status">{notes.map((note) => <p key={note} className="note">{note}</p>)}</div>
    </div>
  );
}
