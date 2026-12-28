import { useEffect, useRef, type CSSProperties } from "react";
import type { ITabGroup } from "dockview";
import { nameTabGroup, useDock } from "./controller.ts";
import { TAB_COLORS } from "./rules.ts";

// Outside the chip, so React calls it once: a function made on each draw would select the letters typed so far whenever the dock changes.
const selectAll = (field: HTMLInputElement | null) => field?.select();

// The chip before the tabs of a tab group (cms-layout R9): a press folds them away or brings them back. While the group gets its name, the
// chip is a field.
export function TabChip({ tabGroup }: { tabGroup: ITabGroup }) {
  const naming = useDock()!.naming === tabGroup.id;
  const button = useRef<HTMLButtonElement>(null);
  const back = useRef(false); // the keyboard ended the field: the chip takes its focus
  useEffect(() => {
    if (!naming && back.current) button.current!.focus();
    back.current = false;
  }, [naming]);
  const { label, collapsed, color = "" } = tabGroup;
  const style = (Object.hasOwn(TAB_COLORS, color) ? { "--tone": `var(--dv-tab-group-color-${color})` } : {}) as CSSProperties;

  if (!naming) {
    return (
      <button ref={button} type="button" style={style} aria-expanded={!collapsed} aria-label={`Nhóm tab ${label}, ${tabGroup.size} tab`} data-tip={collapsed ? "Mở nhóm tab" : "Thu nhóm tab"} onClick={() => tabGroup.toggle()}>{label}</button>
    );
  }
  const end = (name: string) => {
    if (name.trim()) tabGroup.setLabel(name.trim());
    nameTabGroup(null);
  };
  return (
    <input ref={selectAll} style={style} aria-label="Tên nhóm tab" defaultValue={label} maxLength={40} autoComplete="off" spellCheck={false}
      onBlur={({ target }) => { if (!back.current) end(target.value); }}
      onKeyDown={(event) => {
        const { key, currentTarget, nativeEvent } = event;
        if (nativeEvent.isComposing || (key !== "Enter" && key !== "Escape")) return;
        event.preventDefault(); // or the same Enter presses the chip that takes the focus
        back.current = true;
        end(key === "Enter" ? currentTarget.value : label);
      }} />
  );
}
